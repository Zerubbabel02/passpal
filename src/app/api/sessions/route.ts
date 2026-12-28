import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { broadcast, pushTo } from "@/lib/push";
import { firstName } from "@/lib/me";
import { overlaps } from "@/lib/rules";
import { ASK_AGAIN_MS, BOOKING_COLS, FOLLOW, clockText, sessionEnd, sessionOver, chatOpen, lengthText, MAX_MESSAGES_PER_MINUTE, MAX_OPEN_REQUESTS, maskContacts, maxPrice, meetLink, modeText, priceText, RATE_WINDOW_MS, REQUEST_LENGTHS, requestPrice, whenText, type Booking, type Offer } from "@/lib/sessions";

type Row = Booking & { first_reply_at: string | null; student_read_at: string | null; tutor_read_at: string | null };
const OK = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Everything that changes a tutor session goes through here, so students can't write to these tables themselves:
// the rules below decide who may do what, and every message is masked before it is saved.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("Sessions aren't switched on yet.", 503);
  const a = await request.json().catch(() => ({}));
  const action = String(a.action || "");

  const { data: myProfile } = await supabase.from("profiles").select("display_name,full_name,email").eq("id", user.id).maybeSingle();
  const myName = firstName(myProfile ?? { display_name: null, full_name: null });
  const blockedBetween = async (x: string, y: string) => {
    const { data } = await db.from("user_blocks").select("blocker").or(`and(blocker.eq.${x},blocked.eq.${y}),and(blocker.eq.${y},blocked.eq.${x})`).limit(1);
    return !!data?.length;
  };

  // Who of these two already has an agreed session at that time? The database refuses it too (035), for two taps at once.
  const busyThen = async (startsAt: string, minutes: number, ids: string[], notId = "") => {
    const from = new Date(Date.parse(startsAt) - 9 * 3600000).toISOString(), to = new Date(Date.parse(startsAt) + minutes * 60000).toISOString();
    const { data } = await db.from("bookings").select("id,student_id,tutor_id,starts_at,minutes").eq("status", "accepted").gt("starts_at", from).lt("starts_at", to)
      .or(ids.map((x) => `student_id.eq.${x},tutor_id.eq.${x}`).join(","));
    const hit = (data ?? []).find((x) => x.id !== notId && overlaps(x, { starts_at: startsAt, minutes }));
    if (!hit) return null;
    return { mine: [hit.student_id, hit.tutor_id].includes(user.id), text: `${whenText(hit.starts_at)} to ${clockText(sessionEnd(hit)).toLowerCase()}` };
  };

  if (action === "request") {
    const tutorId = String(a.tutorId || "");
    const body = maskContacts(text(a.message, 2000));
    if (!body.text) return fail("Tell the tutor what you need help with.");
    if (tutorId === user.id) return fail("That's your own tutor profile.");
    const { data: tutor } = await db.from("tutors").select("id,hourly_rate,verification_status,left_at,teach_mode").eq("id", tutorId).maybeSingle();
    if (!tutor || tutor.left_at || tutor.verification_status === "rejected") return fail("This tutor is no longer listed.", 404);
    if (await blockedBetween(user.id, tutorId)) return fail("You can't send this tutor a request.", 403);
    const { data: open } = await db.from("bookings").select("id,tutor_id").eq("student_id", user.id).eq("status", "requested");
    const same = (open ?? []).find((o) => o.tutor_id === tutorId);
    if (same) return OK({ bookingId: same.id, existing: true });
    if ((open ?? []).length >= MAX_OPEN_REQUESTS) return fail(`You have ${MAX_OPEN_REQUESTS} open requests. Wait for an answer or cancel one first.`, 429);
    const preferred = typeof a.preferredAt === "string" && !Number.isNaN(Date.parse(a.preferredAt)) ? new Date(a.preferredAt).toISOString() : null;
    // Only a way the tutor teaches; the length (from the new request screen) prices the session from their rate.
    const mode = tutor.teach_mode === "online" ? "online" : tutor.teach_mode === "both" && a.mode === "online" ? "online" : "in_person";
    const minutes = Math.round(Number(a.minutes)) || 0;
    if (minutes && !REQUEST_LENGTHS.includes(minutes)) return fail("Pick how long the session lasts.");
    if (minutes && (!preferred || Date.parse(preferred) < Date.now())) return fail("Pick a day and time that hasn't passed yet.");
    const busy = minutes && preferred ? await busyThen(preferred, minutes, [user.id, tutorId]) : null;
    if (busy) return fail(busy.mine ? `You already have a session then (${busy.text}). Pick another time.` : "This tutor is already booked at that time. Pick another time.", 409);
    const courseId = typeof a.courseId === "string" && a.courseId ? a.courseId : null;
    const now = new Date().toISOString();
    const { data: made, error } = await db.from("bookings").insert({ student_id: user.id, tutor_id: tutorId, course_id: courseId, amount: minutes ? requestPrice(tutor.hourly_rate, minutes) : tutor.hourly_rate ?? null,
      status: "requested", message: body.text, mode, preferred_at: preferred, minutes: minutes || null, expires_at: new Date(Date.now() + 3 * 86400000).toISOString(), last_message_at: now, student_read_at: now }).select("id,courses(code)").single();
    if (error || !made) return fail("Couldn't send your request. Try again.", 502);
    await db.from("booking_messages").insert({ booking_id: made.id, sender_id: user.id, body: body.text, masked: body.masked });
    const course = (Array.isArray(made.courses) ? made.courses[0] : made.courses) as { code: string } | null | undefined;
    await pushTo([tutorId], { kind: "session", url: `/tutors/sessions/${made.id}`, tag: `chat-${made.id}`, title: `${myName} wants a session`,
      body: `${course?.code ?? "General"} · ${modeText(mode)}${minutes && preferred ? ` · ${whenText(preferred)} · ${lengthText(minutes)}` : ""}. Open the chat to reply.` }, { ttl: 86400 }).catch(() => 0);
    return OK({ bookingId: made.id });
  }

  const bookingId = String(a.bookingId || "");
  const { data: raw } = await supabase.from("bookings").select(`${BOOKING_COLS},first_reply_at,student_read_at,tutor_read_at`).eq("id", bookingId).maybeSingle();
  const b = raw as unknown as Row | null;
  if (!b) return fail("That session wasn't found.", 404);
  const isTutor = b.tutor_id === user.id, isStudent = b.student_id === user.id;
  const other = isTutor ? b.student_id : b.tutor_id;
  const stamp = () => new Date().toISOString();
  const refuse = (msg = "That can't be done on this session any more.") => fail(msg, 409);

  // Saves a message or a line from PassPal, and tells an open chat on the other phone to refresh.
  const say = async (row: { kind?: string; body?: string | null; masked?: boolean; offer_id?: string; handout_id?: string; set_id?: string; system?: boolean }) => {
    const { system, ...rest } = row;
    const { error } = await db.from("booking_messages").insert({ booking_id: b.id, sender_id: system ? null : user.id, kind: system ? "system" : "text", ...rest });
    if (error) return false;
    const patch: Record<string, unknown> = { last_message_at: stamp(), [isTutor ? "tutor_read_at" : "student_read_at"]: stamp() };
    if (isTutor && !system && !b.first_reply_at) patch.first_reply_at = stamp();
    await db.from("bookings").update(patch).eq("id", b.id);
    return true;
  };
  const changed = () => broadcast(`booking:${b.id}`, "changed");
  const ping = (title: string, body: string) => pushTo([other], { kind: "session", url: `/tutors/sessions/${b.id}`, tag: `chat-${b.id}`, title, body }, { ttl: 86400 }).catch(() => 0);
  const clashText = (c: { mine: boolean; text: string }, them: string) => (c.mine ? `You already have a session then (${c.text}). Pick another time.` : `${them} already has another session then. Pick another time.`);
  const isClash = (e: { message: string } | null) => !!e && /SESSION_CLASH/.test(e.message);
  // A new time was agreed, so "Did your session happen?" starts again. (Fine if SQL 035 hasn't run yet.)
  const askAfresh = () => db.from("bookings").update({ ask_from: null, asked_at: null, student_answer: null, tutor_answer: null }).eq("id", b.id);
  const closeOffers = () => db.from("booking_offers").update({ status: "closed" }).eq("booking_id", b.id).eq("status", "open");

  switch (action) {
    case "read": {
      await db.from("bookings").update({ [isTutor ? "tutor_read_at" : "student_read_at"]: stamp() }).eq("id", b.id);
      return OK();
    }

    case "send": {
      const body = maskContacts(text(a.body, 2000));
      if (!body.text) return fail("Type a message first.");
      if (!chatOpen(b)) return refuse("This chat has closed.");
      if (await blockedBetween(user.id, other)) return refuse("You can't message each other in this chat.");
      const { count } = await db.from("booking_messages").select("id", { count: "exact", head: true }).eq("sender_id", user.id).gt("created_at", new Date(Date.now() - 60000).toISOString());
      if ((count ?? 0) >= MAX_MESSAGES_PER_MINUTE) return fail("That's a lot of messages at once. Wait a minute and try again.", 429);
      if (!await say({ body: body.text, masked: body.masked })) return fail("Couldn't send that. Try again.", 502);
      await changed();
      // Someone looking at the chat right now has just had it refreshed, so don't buzz their phone as well.
      const theirRead = isTutor ? b.student_read_at : b.tutor_read_at;
      if (!theirRead || Date.now() - Date.parse(theirRead) > 60000) await ping(myName, body.text.slice(0, 120));
      return OK({ masked: body.masked });
    }

    case "offer": {
      if (!isTutor) return fail("Only the tutor sends offers.", 403);
      if (!chatOpen(b) || !["requested", "accepted"].includes(b.status)) return refuse();
      const startsAt = Date.parse(String(a.startsAt || ""));
      const minutes = Math.round(Number(a.minutes)), amount = Math.round(Number(a.amount) || 0);
      const mode = a.mode === "online" ? "online" : "in_person";
      const place = maskContacts(text(a.place, 120)).text || null;
      if (Number.isNaN(startsAt) || startsAt < Date.now()) return fail("Pick a date and time that hasn't passed yet.");
      if (!(minutes >= 15 && minutes <= 480)) return fail("A session lasts between 15 minutes and 8 hours.");
      if (amount < 0 || amount > 1000000) return fail("Check the price.");
      const most = maxPrice(b, minutes);
      if (amount > most) return fail(`The most you can charge for ${lengthText(minutes)} is ${priceText(most)}. To charge more, raise your rate on your tutor listing.`);
      if (mode === "in_person" && !place) return fail("Say where you'll meet.");
      const busy = await busyThen(new Date(startsAt).toISOString(), minutes, [user.id], b.id);
      if (busy) return fail(clashText(busy, "Your student"), 409);
      await db.from("booking_offers").update({ status: "replaced" }).eq("booking_id", b.id).eq("status", "open");
      const { data: offer, error } = await db.from("booking_offers").insert({ booking_id: b.id, starts_at: new Date(startsAt).toISOString(), minutes, mode, place: mode === "online" ? null : place, amount }).select("id").single();
      if (error || !offer) return fail("Couldn't send the offer. Try again.", 502);
      await say({ kind: "offer", offer_id: offer.id });
      await changed();
      await ping(`${myName} sent you an offer`, `${whenText(new Date(startsAt).toISOString())} · ${lengthText(minutes)} · ${priceText(amount)}`);
      return OK();
    }

    case "accept_offer":
    case "decline_offer": {
      if (!isStudent) return fail("Only the student answers an offer.", 403);
      const { data: of } = await db.from("booking_offers").select("*").eq("id", String(a.offerId || "")).eq("booking_id", b.id).maybeSingle();
      const offer = of as Offer | null;
      if (!offer || offer.status !== "open" || !chatOpen(b)) return refuse("That offer is no longer open.");
      if (action === "decline_offer") {
        await db.from("booking_offers").update({ status: "declined" }).eq("id", offer.id);
        await say({ system: true, body: `${myName} declined the offer.` });
        await changed();
        await ping(`${myName} declined your offer`, "You can talk it over in the chat and send a new one.");
        return OK();
      }
      if (Date.parse(offer.starts_at) < Date.now()) return refuse("That time has passed. Ask for a new offer.");
      const busy = await busyThen(offer.starts_at, offer.minutes, [b.student_id, b.tutor_id], b.id);
      if (busy) return refuse(clashText(busy, "Your tutor"));
      const { error: taken } = await db.from("bookings").update({ status: "accepted", agreed_at: stamp(), starts_at: offer.starts_at, minutes: offer.minutes, mode: offer.mode, place: offer.place, amount: offer.amount, expires_at: null }).eq("id", b.id);
      if (taken) return isClash(taken) ? refuse("One of you was just booked for another session then. Ask for a different time.") : fail("Couldn't book it. Try again.", 502);
      await db.from("booking_offers").update({ status: "accepted" }).eq("id", offer.id);
      await askAfresh();
      await say({ system: true, body: `Session agreed: ${whenText(offer.starts_at)}, ${lengthText(offer.minutes)}, ${modeText(offer.mode).toLowerCase()}.` });
      await changed();
      await ping(`${myName} accepted your offer`, `${whenText(offer.starts_at)} · ${lengthText(offer.minutes)}`);
      return OK();
    }

    // The tutor books the request as the student asked: time, length, way and price, with no offer in between.
    case "accept": {
      if (!isTutor || b.status !== "requested" || !chatOpen(b)) return refuse();
      if (!b.preferred_at || !b.minutes) return refuse("This request has no time set. Send an offer instead.");
      if (Date.parse(b.preferred_at) < Date.now()) return refuse("That time has passed. Suggest a change instead.");
      const place = b.mode === "in_person" ? maskContacts(text(a.place, 120)).text || null : null;
      const busy = await busyThen(b.preferred_at, b.minutes, [b.student_id, b.tutor_id], b.id);
      if (busy) return refuse(clashText(busy, "Your student"));
      const { data: done, error: taken } = await db.from("bookings").update({ status: "accepted", agreed_at: stamp(), starts_at: b.preferred_at, place, expires_at: null, ...(b.first_reply_at ? {} : { first_reply_at: stamp() }) })
        .eq("id", b.id).eq("status", "requested").select("id");
      if (isClash(taken)) return refuse("One of you was just booked for another session then. Suggest a different time.");
      if (!done?.length) return refuse();
      await closeOffers();
      await say({ system: true, body: `Session agreed: ${whenText(b.preferred_at)}, ${lengthText(b.minutes)}, ${modeText(b.mode).toLowerCase()}.` });
      await changed();
      await ping(`${myName} accepted your request`, `${whenText(b.preferred_at)} · ${lengthText(b.minutes)}`);
      return OK();
    }

    // Closing the "Session booked" pop-up, so each person sees it once.
    case "seen_booked": {
      await db.from("bookings").update({ [isTutor ? "tutor_seen_booked_at" : "student_seen_booked_at"]: stamp() }).eq("id", b.id);
      return OK();
    }

    case "decline": {
      if (!isTutor || b.status !== "requested") return refuse();
      await db.from("bookings").update({ status: "declined", chat_locked_at: stamp(), ...(b.first_reply_at ? {} : { first_reply_at: stamp() }) }).eq("id", b.id);
      await closeOffers();
      await say({ system: true, body: `${myName} declined this request.` });
      await changed();
      await ping(`${myName} declined your request`, "You can ask another tutor from the Tutors tab.");
      return OK();
    }

    case "cancel": {
      if (!(b.status === "requested" && isStudent) && b.status !== "accepted") return refuse();
      await db.from("bookings").update({ status: "cancelled", cancelled_by: user.id, chat_locked_at: stamp() }).eq("id", b.id);
      await closeOffers();
      await say({ system: true, body: `${myName} cancelled ${b.status === "accepted" ? "the session" : "this request"}.` });
      await changed();
      await ping(`${myName} cancelled`, b.status === "accepted" ? "The session is off." : "The request was cancelled.");
      return OK();
    }

    case "done": {
      if (!isTutor || b.status !== "accepted") return refuse();
      if (b.starts_at && Date.parse(b.starts_at) > Date.now()) return refuse("You can mark it done once the session has started.");
      await db.from("bookings").update({ status: "completed", done_at: stamp() }).eq("id", b.id);
      await say({ system: true, body: `${myName} marked the session as done.` });
      await changed();
      await ping("Did the session happen?", `${myName} marked it as done. Tell PassPal how it went.`);
      return OK();
    }

    case "confirm": {
      if (!isStudent || b.confirmed_at || !["accepted", "completed"].includes(b.status)) return refuse();
      if (b.starts_at && Date.parse(b.starts_at) > Date.now()) return refuse("You can confirm it once the session has started.");
      await db.from("bookings").update({ status: "completed", done_at: b.done_at ?? stamp(), confirmed_at: stamp() }).eq("id", b.id);
      await say({ system: true, body: `${myName} confirmed the session happened.` });
      await changed();
      return OK();
    }

    // The agreed time is over: "Not yet, we moved it" or "There was a problem" (lib/sessions.ts FOLLOW). "Yes" is
    // done (tutor) or confirm (student) above.
    case "followup": {
      const answer = a.answer === "moved" ? "moved" : a.answer === "problem" ? "problem" : null;
      const why = String(a.why || ""), choice = answer && FOLLOW[answer][isTutor ? "tutor" : "student"].find(([id]) => id === why);
      if (!answer || !choice) return fail("Pick what happened.");
      const over = sessionOver(b), doneNotSure = b.status === "completed" && !b.confirmed_at;
      if (!over && !(doneNotSure && answer === "problem")) return refuse();
      const other500 = maskContacts(text(a.text, 500)).text;
      if (why === "other" && other500.length < 3) return fail("Type what happened first.");
      const note = async (patch: Record<string, unknown>) => { await db.from("bookings").update({ [isTutor ? "tutor_answer" : "student_answer"]: answer, ...patch }).eq("id", b.id); };
      const later = { ask_from: new Date(Date.now() + ASK_AGAIN_MS).toISOString(), asked_at: null };
      // Said in the chat, so both can sort out a new time there. "I couldn't make it" isn't a complaint about anyone.
      const inChat = async (body: string) => {
        if (!await say({ system: true, body })) return fail("Couldn't send that. Try again.", 502);
        await note(later);
        await changed();
        await ping(`About your session with ${myName}`, body);
        return OK();
      };
      if (answer === "moved") {
        if (why === "off") {
          await db.from("bookings").update({ status: "cancelled", cancelled_by: user.id, chat_locked_at: stamp() }).eq("id", b.id);
          await closeOffers();
          await say({ system: true, body: `${myName} said the session isn't needed any more, so it's cancelled.` });
          await note({});
          await changed();
          await ping(`${myName} cancelled`, "They don't need the session any more.");
          return OK();
        }
        if (why === "agreed") {
          const at = Date.parse(String(a.when || ""));
          if (Number.isNaN(at) || at < Date.now()) return fail("Pick a date and time that hasn't passed yet.");
          return inChat(`${myName} says you moved the session to ${whenText(new Date(at).toISOString())}. ${isTutor ? "" : "Tutor: send an offer with that time to book it."}`.trim());
        }
        return inChat(why === "other" ? `${myName} says the session was moved: ${other500}` : `${myName} says the session was moved. Pick a new time here when you're ready.`);
      }
      if (why === "self") return inChat(`${myName} couldn't make it. Pick a new time here if you still want the session.`);
      const { data: open } = await db.from("booking_reports").select("id").eq("booking_id", b.id).eq("reporter_id", user.id).eq("kind", "problem").eq("status", "open").limit(1);
      if (open?.length) return refuse("You've already told us. PassPal's team will reply within 2 days.");
      const reason = `${isTutor ? "Tutor" : "Student"}: ${why === "other" ? other500 : why === "no_show" ? `the ${isTutor ? "student" : "tutor"} didn't come` : choice[1].replace(/^./, (x) => x.toLowerCase())}`;
      const { error } = await db.from("booking_reports").insert({ booking_id: b.id, reporter_id: user.id, against_id: other, kind: "problem", reason });
      if (error) return fail("Couldn't send that. Try again.", 502);
      await note({});
      const { data: admins } = await db.from("admins").select("user_id");
      await pushTo((admins ?? []).map((x) => x.user_id as string), { kind: "admin", url: "/admin/needs", tag: `report-${b.id}`, title: "A problem with a session", body: reason.slice(0, 120) }, { ttl: 86400 }).catch(() => 0);
      return OK();
    }

    case "rate": {
      if (!isStudent || !b.confirmed_at) return refuse();
      if (Date.now() - Date.parse(b.confirmed_at) > RATE_WINDOW_MS) return refuse("Ratings close 7 days after a session.");
      const stars = Math.round(Number(a.stars));
      if (!(stars >= 1 && stars <= 5)) return fail("Pick from 1 to 5 stars.");
      const comment = maskContacts(text(a.comment, 400)).text || null;
      const { error } = await db.from("tutor_ratings").insert({ booking_id: b.id, tutor_id: b.tutor_id, student_id: user.id, stars, comment });
      if (error) return refuse("You've already rated this session.");
      await db.from("bookings").update({ chat_locked_at: stamp() }).eq("id", b.id);
      await changed();
      return OK();
    }

    case "report": {
      const reason = text(a.reason, 1000);
      if (reason.length < 3) return fail("Say briefly what happened.");
      const { error } = await db.from("booking_reports").insert({ booking_id: b.id, reporter_id: user.id, against_id: other, kind: action, reason });
      if (error) return fail("Couldn't send that. Try again.", 502);
      const { data: admins } = await db.from("admins").select("user_id");
      await pushTo((admins ?? []).map((x) => x.user_id as string), { kind: "admin", url: "/admin/needs", tag: `report-${b.id}`, title: "A chat was reported", body: reason.slice(0, 120) }, { ttl: 86400 }).catch(() => 0);
      return OK();
    }

    case "block":
    case "unblock": {
      if (action === "block") await db.from("user_blocks").upsert({ blocker: user.id, blocked: other });
      else await db.from("user_blocks").delete().eq("blocker", user.id).eq("blocked", other);
      await changed();
      return OK();
    }

    case "meet": {
      if (!isTutor || b.status !== "accepted" || b.mode !== "online") return refuse();
      const raw = text(a.url, 200);
      const url = raw ? meetLink(raw) : null;
      if (raw && !url) return fail("Paste a Google Meet link, like meet.google.com/abc-defg-hij.");
      await db.from("bookings").update({ meet_url: url }).eq("id", b.id);
      await say({ system: true, body: url ? `${myName} added a Google Meet link. It's at the top of this chat.` : `${myName} removed the Google Meet link.` });
      await changed();
      if (url) await ping(`${myName} added a Google Meet link`, "Open the chat to join.");
      return OK();
    }

    case "share": {
      if (!chatOpen(b)) return refuse("This chat has closed.");
      const handoutId = typeof a.handoutId === "string" ? a.handoutId : "", setId = typeof a.setId === "string" ? a.setId : "";
      let title = "", ids: string[] = [];
      if (setId) {
        const { data: s } = await supabase.from("handout_sets").select("title,user_id").eq("id", setId).maybeSingle();
        if (!s || s.user_id !== user.id) return fail("You can only share items from your own library.", 403);
        const { data: parts } = await supabase.from("handouts").select("id").eq("set_id", setId).eq("user_id", user.id);
        title = s.title; ids = (parts ?? []).map((p) => p.id as string);
      } else {
        const { data: h } = await supabase.from("handouts").select("id,title,user_id").eq("id", handoutId).maybeSingle();
        if (!h || h.user_id !== user.id) return fail("You can only share items from your own library.", 403);
        title = h.title; ids = [h.id];
      }
      if (!ids.length) return fail("That has nothing to share yet.");
      const { data: have } = await db.from("handout_shares").select("handout_id").in("handout_id", ids).eq("to_user", other);
      const rows = ids.filter((id) => !(have ?? []).some((x) => x.handout_id === id)).map((handout_id) => ({ handout_id, from_user: user.id, to_user: other }));
      if (rows.length) {
        const { error } = await db.from("handout_shares").insert(rows);
        if (error) return fail("Couldn't share it. Try again.", 502);
      }
      await say({ kind: "share", body: title, ...(setId ? { set_id: setId } : { handout_id: ids[0] }) });
      await changed();
      await ping(`${myName} shared something in your chat`, title);
      return OK();
    }
  }
  return fail("Unknown action.");
}
