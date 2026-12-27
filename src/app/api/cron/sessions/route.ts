import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { broadcast, pushTo } from "@/lib/push";
import { emailOn, sendEmail } from "@/lib/email";
import { roomLog, roomsOn } from "@/lib/daily";
import { premiumJobs } from "@/lib/premiumJobs";
import { raiseAlert } from "@/lib/alerts";
import { ASK_AFTER_MS, CHAT_AFTER_DONE_MS, NO_ANSWER_MS, lengthText, ROOM_AFTER_MS, sessionEnd, whenText } from "@/lib/sessions";

export const maxDuration = 60;

// Runs every 5 minutes, called by the database's own clock (pg_cron, migration 025), because the free Vercel plan
// only allows daily jobs. Each step is safe to run twice: notifications are remembered in notify_sent.
// It expires old requests, sends session reminders, closes finished chats, emails unread chats, saves who joined
// an online room, deletes chats 90 days after they lock, and looks after Premium passes.
export async function POST(request: Request) {
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "No server key" }, { status: 503 });
  const { data: tok } = await db.from("cron_token").select("token").limit(1).maybeSingle();
  if (!tok?.token || request.headers.get("x-tick") !== tok.token) return NextResponse.json({ error: "Not allowed" }, { status: 401 });

  // ?only=premium runs just the Premium part (the payment test script uses it, so it never touches tutoring).
  if (new URL(request.url).searchParams.get("only") === "premium") return NextResponse.json({ premium: await premiumJobs(db) });

  const now = new Date(), iso = now.toISOString();
  const count = { expired: 0, reminded: 0, closed: 0, asked: 0, unanswered: 0, emailed: 0, rooms: 0 };
  const once = async (user: string, key: string) => {
    const { data } = await db.from("notify_sent").select("user_id").eq("user_id", user).eq("key", key).maybeSingle();
    if (data) return false;
    await db.from("notify_sent").upsert({ user_id: user, key, sent_at: iso });
    return true;
  };

  // No agreement within 3 days: the request expires and its chat locks.
  const { data: late } = await db.from("bookings").select("id,student_id").eq("status", "requested").lt("expires_at", iso).limit(50);
  for (const b of late ?? []) {
    await db.from("bookings").update({ status: "expired", chat_locked_at: iso }).eq("id", b.id).eq("status", "requested");
    await db.from("booking_offers").update({ status: "closed" }).eq("booking_id", b.id).eq("status", "open");
    await db.from("booking_messages").insert({ booking_id: b.id, kind: "system", body: "This request expired because no session was agreed within 3 days." });
    await broadcast(`booking:${b.id}`, "changed");
    await pushTo([b.student_id], { kind: "session", url: `/tutors/sessions/${b.id}`, tag: `chat-${b.id}`, title: "Your session request expired", body: "No session was agreed within 3 days. You can ask again or try another tutor." }, { ttl: 86400 }).catch(() => 0);
    count.expired++;
  }

  // Reminders 1 hour and 10 minutes before. The key has the start time in it, so a changed time reminds again.
  const soon = new Date(now.getTime() + 60 * 60000).toISOString();
  const { data: coming } = await db.from("bookings").select("id,student_id,tutor_id,starts_at,minutes,mode").eq("status", "accepted").gt("starts_at", iso).lte("starts_at", soon).limit(100);
  for (const b of coming ?? []) {
    const left = Date.parse(b.starts_at) - now.getTime();
    const which = left <= 10 * 60000 ? "10" : left > 15 * 60000 ? "60" : null;
    if (!which) continue;
    for (const u of [b.student_id, b.tutor_id]) {
      if (!await once(u, `remind${which}:${b.id}:${b.starts_at}`)) continue;
      await pushTo([u], { kind: "session", url: `/tutors/sessions/${b.id}`, tag: `remind-${b.id}`, title: which === "10" ? "Your session starts in 10 minutes" : "Your session starts in an hour",
        body: `${whenText(b.starts_at)} · ${lengthText(b.minutes ?? 60)}${b.mode === "online" ? ". Join from the chat." : ""}` }, { ttl: 1800, urgency: "high" }).catch(() => 0);
      count.reminded++;
    }
  }

  // 48 hours after Done with no answer counts as done, and the chat locks. An open problem keeps it open for the admin.
  const { data: ended } = await db.from("bookings").select("id,confirmed_at").eq("status", "completed").is("chat_locked_at", null).not("done_at", "is", null).lt("done_at", new Date(now.getTime() - CHAT_AFTER_DONE_MS).toISOString()).limit(100);
  for (const b of ended ?? []) {
    const { count: open } = await db.from("booking_reports").select("id", { count: "exact", head: true }).eq("booking_id", b.id).eq("kind", "problem").eq("status", "open");
    if (open) continue;
    await db.from("bookings").update({ chat_locked_at: iso, confirmed_at: b.confirmed_at ?? iso }).eq("id", b.id);
    await broadcast(`booking:${b.id}`, "changed");
    count.closed++;
  }

  // "Did your session happen?": both people are asked 2 hours after the end, or 3 days after "we moved it". With no answer
  // from anyone in 48 hours it goes on the admin's Needs you page, so no session stays open for ever.
  // (Nothing happens here until SQL 035 has run.)
  const { data: over } = await db.from("bookings").select("id,student_id,tutor_id,starts_at,minutes,ask_from,courses(code)").eq("status", "accepted").is("asked_at", null)
    .lt("starts_at", new Date(now.getTime() - ASK_AFTER_MS).toISOString()).gt("starts_at", new Date(now.getTime() - 30 * 86400000).toISOString())
    .or(`ask_from.is.null,ask_from.lt.${iso}`).order("starts_at").limit(50);
  for (const b of over ?? []) {
    if (sessionEnd(b) + ASK_AFTER_MS > now.getTime()) continue;
    const { data: mine } = await db.from("bookings").update({ asked_at: iso }).eq("id", b.id).is("asked_at", null).select("id");
    if (!mine?.length) continue;
    const code = (Array.isArray(b.courses) ? b.courses[0] : b.courses as { code: string } | null)?.code;
    await pushTo([b.student_id, b.tutor_id], { kind: "session", url: `/tutors/sessions/${b.id}`, tag: `ask-${b.id}`, title: "Did your session happen?", body: `${code ? `${code} · ` : ""}${whenText(b.starts_at)}. Tap to answer.` }, { ttl: 86400 }).catch(() => 0);
    count.asked++;
  }
  const { data: silent } = await db.from("bookings").select("id,starts_at,asked_at,courses(code)").eq("status", "accepted").not("asked_at", "is", null)
    .lt("asked_at", new Date(now.getTime() - NO_ANSWER_MS).toISOString()).limit(50);
  for (const b of silent ?? []) {
    const { count: open } = await db.from("booking_reports").select("id", { count: "exact", head: true }).eq("booking_id", b.id).eq("kind", "problem").eq("status", "open");
    if (open) continue; // already on the admin's list as a problem
    const code = (Array.isArray(b.courses) ? b.courses[0] : b.courses as { code: string } | null)?.code;
    if (await raiseAlert(db, { key: `session:${b.id}:${b.asked_at}`, kind: "session", title: "Did this session happen?", body: `${code ? `${code} · ` : ""}${whenText(b.starts_at)}. Neither person has answered in 48 hours, so it's yours to decide.`, booking_id: b.id }).catch((e) => { console.error((e as Error).message); return false; })) count.unanswered++;
  }

  // A message still unread after 15 minutes gets one email, at most every 6 hours per chat.
  if (emailOn()) {
    const { data: unread } = await db.rpc("chats_to_email");
    for (const u of (unread ?? []) as { booking_id: string; to_user: string; email: string; from_name: string }[]) {
      await db.from("notify_sent").upsert({ user_id: u.to_user, key: `chatmail:${u.booking_id}`, sent_at: iso });
      if (await sendEmail(u.email, `${u.from_name} sent you a message on PassPal`, `${u.from_name} is waiting for your reply about a tutoring session.\n\nOpen the chat: https://passpal.ng/tutors/sessions/${u.booking_id}\n\nYou can only reply inside PassPal.`)) count.emailed++;
    }
  }

  // Once a room has closed, save who joined it and for how long.
  if (roomsOn()) {
    const { data: rooms } = await db.from("bookings").select("id,room_name,starts_at,minutes").not("room_name", "is", null).is("room_log", null).limit(10);
    for (const b of rooms ?? []) {
      if (sessionEnd(b) + ROOM_AFTER_MS > now.getTime()) continue;
      const log = await roomLog(b.room_name!).catch(() => null);
      if (log) { await db.from("bookings").update({ room_log: log }).eq("id", b.id); count.rooms++; }
    }
  }

  // Chats are deleted 90 days after they lock. The booking and any rating stay.
  const { data: old } = await db.from("bookings").select("id").lt("chat_locked_at", new Date(now.getTime() - 90 * 86400000).toISOString()).limit(200);
  if (old?.length) await db.from("booking_messages").delete().in("booking_id", old.map((b) => b.id));

  // Premium: reminders before a pass ends, and slow payments checked again (lib/premiumJobs.ts). Kept from stopping
  // the tutoring jobs above if it fails.
  const premium = await premiumJobs(db).catch((e) => { console.error("premium jobs failed:", (e as Error).message); return null; });

  return NextResponse.json({ ...count, premium });
}
