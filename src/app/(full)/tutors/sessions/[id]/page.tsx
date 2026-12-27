"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BottomSheet, PageHead } from "@/components/Sheet";
import { Avatar } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { channel, liveAuth } from "@/lib/live";
import { FollowCard, FollowSheets, type FollowSheet } from "@/components/SessionFollowUp";
import { overlaps } from "@/lib/rules";
import { clockText, sessionEnd, sessionOver, BOOKING_COLS, chatOpen, hasRequestedTime, JOIN_BEFORE_MS, lengthText, maxPrice, modeText, priceText, RATE_WINDOW_MS, roomWindowOpen, STATUS, whenText, type Booking, type ChatMessage, type Offer } from "@/lib/sessions";

type Pf = { display_name: string | null; full_name: string | null; avatar_url: string | null };
type Lib = { id: string; title: string; isSet: boolean };
type Ask = "accept" | "decline" | "cancel" | "done" | "block" | null;

const localNow = (plusHours = 24) => {
  const d = new Date(Date.now() + plusHours * 3600000);
  d.setMinutes(0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const toLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

// One tutor session: the chat, offer cards, the agreed details, joining online, then Done, confirm and rate.
// Everything changes through /api/sessions; this page only reads, and refreshes when the other person does something.
export default function SessionChat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const [me, setMe] = useState("");
  const [b, setB] = useState<Booking | null>(null);
  const [missing, setMissing] = useState(false);
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [offers, setOffers] = useState<Record<string, Offer>>({});
  const [pf, setPf] = useState<Pf | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [blockedByMe, setBlockedByMe] = useState(false);
  const [rated, setRated] = useState(false);
  const [roomsOn, setRoomsOn] = useState(false);
  const [room, setRoom] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [sheet, setSheet] = useState<"" | "offer" | "share" | "meet" | "more" | "report" | "rate">("");
  const [follow, setFollow] = useState<FollowSheet>("");
  const [told, setTold] = useState(false); // I already said there was a problem
  const [askFrom, setAskFrom] = useState<string | null>(null); // we said it was moved: ask again from then
  const [clash, setClash] = useState(""); // the tutor is already booked at the asked time
  const [lib, setLib] = useState<Lib[] | null>(null);
  const [o, setO] = useState({ when: localNow(), minutes: 60, mode: "in_person", place: "", amount: 0 });
  const [meet, setMeet] = useState("");
  const [place, setPlace] = useState("");
  const [reason, setReason] = useState("");
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef(0);
  const wasAccepted = useRef(false);

  async function load() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    setMe(user.id);
    const { data: raw } = await sb.from("bookings").select(`${BOOKING_COLS},courses(code)`).eq("id", id).maybeSingle();
    const bk = raw as unknown as Booking | null;
    if (!bk) { setMissing(true); return; }
    setB(bk);
    // Just agreed (or opened for the first time since): the "Session booked" pop-up checks whether to show.
    if (bk.status === "accepted" && !wasAccepted.current) window.dispatchEvent(new Event("pp-booked"));
    wasAccepted.current = bk.status === "accepted";
    const [{ data: ms }, { data: os }, { data: other }, { data: blocks }, { data: rate }] = await Promise.all([
      sb.from("booking_messages").select("*").eq("booking_id", id).order("created_at"),
      sb.from("booking_offers").select("*").eq("booking_id", id),
      sb.from("public_profiles").select("display_name,full_name,avatar_url").eq("id", bk.tutor_id === user.id ? bk.student_id : bk.tutor_id).maybeSingle(),
      sb.from("user_blocks").select("blocked").eq("blocker", user.id).eq("blocked", bk.tutor_id === user.id ? bk.student_id : bk.tutor_id),
      sb.from("tutor_ratings").select("id").eq("booking_id", id).maybeSingle(),
    ]);
    setMsgs((ms ?? []) as ChatMessage[]);
    setOffers(Object.fromEntries(((os ?? []) as Offer[]).map((x) => [x.id, x])));
    setPf(other as Pf | null);
    setBlockedByMe(!!blocks?.length);
    setRated(!!rate);
    api({ action: "read" }, true);
    const isTutor = bk.tutor_id === user.id;
    if (bk.status === "accepted" || bk.status === "completed") {
      const { data: f } = await sb.from("bookings").select("ask_from,student_answer,tutor_answer").eq("id", id).maybeSingle();
      setTold((isTutor ? f?.tutor_answer : f?.student_answer) === "problem");
      setAskFrom(f?.ask_from ?? null);
    }
    // Tell the tutor before they tap Accept that they're already booked then.
    if (isTutor && hasRequestedTime(bk)) {
      const { data: agreed } = await sb.from("bookings").select("student_id,tutor_id,starts_at,minutes").eq("status", "accepted").not("starts_at", "is", null).neq("id", id).limit(200);
      const hit = (agreed ?? []).find((x) => overlaps(x, { starts_at: bk.preferred_at, minutes: bk.minutes }));
      if (!hit) { setClash(""); return; }
      const { data: w } = await sb.from("public_profiles").select("display_name,full_name").eq("id", hit.tutor_id === user.id ? hit.student_id : hit.tutor_id).maybeSingle();
      setClash(`You have a session with ${w?.display_name || (w?.full_name || "").split(" ")[0] || "someone"} on ${whenText(hit.starts_at)} to ${clockText(sessionEnd(hit)).toLowerCase()}.`);
    }
  }

  async function api(body: Record<string, unknown>, quiet = false) {
    if (!quiet) { setBusy(true); setErr(""); }
    const r = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id, ...body }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!quiet) setBusy(false);
    if (!r?.ok) { if (!quiet) setErr(j.error || "That didn't go through. Check your connection and try again."); return null; }
    return j as { ok: boolean; masked?: boolean };
  }
  async function doit(body: Record<string, unknown>) {
    const j = await api(body);
    if (j) { setSheet(""); setAsk(null); await load(); }
    return j;
  }

  useEffect(() => {
    load();
    fetch("/api/sessions/room").then((r) => r.json()).then((j) => setRoomsOn(!!j.on)).catch(() => {});
    let live: ReturnType<typeof channel> | null = null;
    liveAuth(sb).then(() => {
      const old = sb.getChannels().find((c) => c.topic === `realtime:booking:${id}`);
      if (old) sb.removeChannel(old);
      live = channel(sb, `booking:${id}`);
      live.on("broadcast", { event: "changed" }, () => load()).subscribe();
    });
    // A weak network can miss a live update, so check now and then as well.
    const poll = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20000);
    const back = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(poll); document.removeEventListener("visibilitychange", back); if (live) sb.removeChannel(live); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (msgs.length !== seen.current) { seen.current = msgs.length; end.current?.scrollIntoView({ block: "end" }); }
  }, [msgs.length]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    const j = await api({ action: "send", body });
    if (j) { setText(""); setNote(j.masked ? "Numbers and links stay hidden here, so PassPal can protect you both." : ""); await load(); }
  }

  async function openShare() {
    setSheet("share");
    if (lib) return;
    const [{ data: hs }, { data: sets }] = await Promise.all([
      sb.from("handouts").select("id,title,set_id").eq("user_id", me).order("created_at", { ascending: false }).limit(100),
      sb.from("handout_sets").select("id,title").eq("user_id", me).order("created_at", { ascending: false }).limit(50),
    ]);
    setLib([...((sets ?? []) as { id: string; title: string }[]).map((s) => ({ id: s.id, title: s.title, isSet: true })),
      ...((hs ?? []) as { id: string; title: string; set_id: string | null }[]).filter((h) => !h.set_id).map((h) => ({ id: h.id, title: h.title, isSet: false }))]);
  }
  async function join() {
    setBusy(true); setErr("");
    const r = await fetch("/api/sessions/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(j.error || "Couldn't open the room. Try again."); return; }
    setRoom(j.url);
  }

  if (missing) return <main className="pgf"><PageHead title="Session" back="/tutors/sessions" /><p className="mu text-center" style={{ marginTop: 60 }}>This session wasn&apos;t found.</p></main>;
  if (!b) return <main className="pgf"><div className="shim" style={{ height: 300, borderRadius: 22 }} /></main>;

  const asTutor = b.tutor_id === me;
  const full = (pf?.full_name || "").trim().split(" ");
  const name = pf?.display_name || full[0] || (asTutor ? "Your student" : "Your tutor");
  const code = (Array.isArray(b.courses) ? b.courses[0] : b.courses)?.code ?? "General";
  const [label, tc] = STATUS[b.status] ?? [b.status, ""];
  const open = chatOpen(b);
  const canWrite = open && !blockedByMe;
  const started = !b.starts_at || Date.parse(b.starts_at) <= Date.now();
  const over = sessionOver(b) && !(askFrom && Date.parse(askFrom) > Date.now());
  const said = <div className="card flat" style={{ marginTop: 12, padding: 12, borderColor: "var(--p)" }}><p className="sm b8">Thanks for telling us.</p><p className="xs mu b7" style={{ marginTop: 3 }}>PassPal&apos;s team will look at this within a day. The session stays open until then.</p></div>;
  const yes = () => doit({ action: asTutor ? "done" : "confirm" }).then((j) => { if (j && !asTutor) setSheet("rate"); });
  const online = b.status === "accepted" && b.mode === "online" && !!b.starts_at;
  const canRate = !asTutor && !!b.confirmed_at && !rated && Date.now() - Date.parse(b.confirmed_at) < RATE_WINDOW_MS;

  return (
    <main className="pgf flex flex-col" style={{ minHeight: "100dvh", paddingBottom: 0 }}>
      <PageHead title="" back="/tutors/sessions" right={<button className="ib" style={{ width: 40, height: 40 }} aria-label="More" onClick={() => setSheet("more")}><Icon name="dots" size={20} /></button>} />
      <div className="flex items-center gap-3" style={{ marginTop: -44, marginLeft: 50, marginRight: 50, minHeight: 40 }}>
        <Avatar url={pf?.avatar_url} name={name} size={38} bg={asTutor ? "var(--sky)" : "var(--grape)"} />
        <div style={{ minWidth: 0 }}>
          <Link href={asTutor ? "#" : `/tutors/${b.tutor_id}`} className="h3" style={{ fontSize: 16, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</Link>
          <div className="flex items-center flex-wrap" style={{ gap: "1px 6px" }}><span className="xs mu b8">{code}{b.mode ? ` · ${modeText(b.mode)}` : ""}</span><span className={`tag ${tc}`} style={{ height: 18 }}>{label}</span></div>
        </div>
      </div>

      {/* What was agreed, and what to do next. */}
      {over && (told ? said : <FollowCard b={b} name={name} code={code} busy={busy} onYes={yes} onSheet={(s) => { setErr(""); setFollow(s); }} />)}
      {b.status === "accepted" && !over && (
        <div className="card flat flex flex-col gap-2" style={{ marginTop: 12, padding: 12, borderColor: "var(--p)", background: "var(--pt)" }}>
          {b.starts_at
            ? <p className="sm b8"><Icon name="calendar" size={15} style={{ display: "inline-block", verticalAlign: -2, marginRight: 5 }} />{whenText(b.starts_at)} · {lengthText(b.minutes ?? 60)} · {priceText(b.amount)}{b.place ? ` · ${b.place}` : ""}</p>
            : <p className="sm b8">Accepted. {asTutor ? "Send an offer to set the date, time and price." : "Agree the date and time in this chat."}</p>}
          {online && roomsOn && roomWindowOpen(b) && <button className="btn sm2" disabled={busy} onClick={join}><Icon name="call" size={16} />Join the call</button>}
          {online && roomsOn && !roomWindowOpen(b) && Date.parse(b.starts_at!) > Date.now() && <p className="xs mu b7">The Join button appears {JOIN_BEFORE_MS / 60000} minutes before the start. Calls start with the camera off to save data.</p>}
          {online && !roomsOn && !b.meet_url && <p className="xs mu b7">{asTutor ? "Add a Google Meet link so your student can join." : "Your tutor will add a Google Meet link here for you to join."}</p>}
          {online && b.meet_url && <a className="btn sec sm2" href={b.meet_url} target="_blank" rel="noreferrer">Open Google Meet</a>}
          {online && asTutor && <button className="chip" style={{ alignSelf: "flex-start" }} onClick={() => { setMeet(b.meet_url ?? ""); setSheet("meet"); }}>{b.meet_url ? "Change the Google Meet link" : "Add a Google Meet link"}</button>}
          {b.mode === "in_person" && <p className="xs mu b7"><Icon name="shield" size={13} style={{ display: "inline-block", verticalAlign: -2, marginRight: 4 }} />Meet in a public place on campus, and tell a friend where you&apos;re going.</p>}
          {!!b.amount && <p className="xs mu b7">Payment coming soon.</p>}
          <div className="flex gap-2 flex-wrap">
            {asTutor && started && <button className="btn sm2" style={{ flex: 1 }} disabled={busy} onClick={() => setAsk("done")}>Mark as done</button>}
            {!asTutor && started && <button className="btn sm2" style={{ flex: 1 }} disabled={busy} onClick={yes}>It happened</button>}
            <button className="btn sec sm2" style={{ flex: 1 }} disabled={busy} onClick={() => setAsk("cancel")}>Cancel session</button>
          </div>
        </div>
      )}
      {b.status === "requested" && (hasRequestedTime(b) ? (
        <div className="card flat flex flex-col gap-2" style={{ marginTop: 12, padding: 12, borderColor: "var(--p)" }}>
          <p className="xs mu b8">{asTutor ? `${name} asked for` : "You asked for"}</p>
          <p className="sm b8"><Icon name="calendar" size={15} style={{ display: "inline-block", verticalAlign: -2, marginRight: 5 }} />{whenText(b.preferred_at!)} · {lengthText(b.minutes!)}</p>
          <p className="sm mu b7">{modeText(b.mode)} · {priceText(b.amount)}</p>
          {!!b.amount && <p className="xs mu b7">Payment coming soon.</p>}
          {Date.parse(b.preferred_at!) < Date.now()
            ? <p className="xs b8" style={{ color: "var(--tail)" }}>That time has passed. {asTutor ? "Suggest a new time." : "Your tutor can suggest a new time."}</p>
            : <p className="xs mu b7">{asTutor ? "Accept to book it as it is, or suggest a different time, length or price." : `Waiting for ${name} to accept, or to suggest a change.`}{b.expires_at ? ` No answer by ${whenText(b.expires_at)} and this request expires.` : ""}</p>}
          {asTutor && clash && Date.parse(b.preferred_at!) >= Date.now() && (
            <div className="card flat" role="alert" style={{ padding: "9px 12px", borderColor: "var(--tail)", background: "color-mix(in srgb, var(--tail) 9%, var(--card))" }}>
              <p className="sm b9">You&apos;re already booked then</p><p className="xs b7" style={{ marginTop: 2 }}>{clash}</p>
            </div>
          )}
          {asTutor ? <>
            {!clash && Date.parse(b.preferred_at!) >= Date.now() && <button className="btn sm2" disabled={busy} onClick={() => { setPlace(""); setErr(""); setAsk("accept"); }}>Accept</button>}
            <div className="flex gap-2">
              <button className="btn sec sm2" style={{ flex: 1.5, whiteSpace: "nowrap" }} disabled={busy} onClick={() => { setO({ when: Date.parse(b.preferred_at!) > Date.now() ? toLocal(b.preferred_at!) : localNow(), minutes: b.minutes!, mode: b.mode === "online" ? "online" : "in_person", place: "", amount: b.amount ?? 0 }); setSheet("offer"); }}>{clash ? "Suggest another time" : "Suggest a change"}</button>
              <button className="btn sec sm2" style={{ flex: 1 }} disabled={busy} onClick={() => setAsk("decline")}>Decline</button>
            </div>
          </> : <button className="btn sec sm2" disabled={busy} onClick={() => setAsk("cancel")}>Cancel request</button>}
        </div>
      ) : (
        <div className="card flat flex flex-col gap-2" style={{ marginTop: 12, padding: 12 }}>
          <p className="xs mu b7">{b.preferred_at ? `Asked for ${whenText(b.preferred_at)}. ` : ""}{asTutor ? "Talk it over, then send an offer with the date, time and price." : "Talk it over. The tutor sends an offer when you've agreed."}{b.expires_at ? ` No agreement by ${whenText(b.expires_at)} and this request expires.` : ""}</p>
          {asTutor
            ? <button className="btn sec sm2" disabled={busy} onClick={() => setAsk("decline")}>Decline request</button>
            : <button className="btn sec sm2" disabled={busy} onClick={() => setAsk("cancel")}>Cancel request</button>}
        </div>
      ))}
      {!asTutor && b.status === "completed" && !b.confirmed_at && (told ? said :
        <div className="card flat flex flex-col gap-2" style={{ marginTop: 12, padding: 12, borderColor: "var(--gold)" }}>
          <p className="h3" style={{ fontSize: 15.5 }}>Did the session happen?</p>
          <p className="xs mu b7">No answer in 48 hours counts as yes.</p>
          <div className="flex gap-2">
            <button className="btn sec sm2" style={{ flex: 1 }} disabled={busy} onClick={() => { setErr(""); setFollow("problem"); }}>There was a problem</button>
            <button className="btn sm2" style={{ flex: 1 }} disabled={busy} onClick={yes}>Yes, it happened</button>
          </div>
        </div>
      )}
      {canRate && <button className="btn gold" style={{ marginTop: 12 }} onClick={() => setSheet("rate")}><Icon name="star" size={18} />Rate this session</button>}

      {/* The chat. */}
      <div className="flex flex-col gap-2" style={{ flex: 1, marginTop: 14, paddingBottom: 12 }}>
        {msgs.map((m) => {
          if (m.kind === "system") return <p key={m.id} className="xs mu b7 text-center" style={{ padding: "2px 16px" }}>{m.body}</p>;
          const mine = m.sender_id === me;
          if (m.kind === "offer") {
            const f = m.offer_id ? offers[m.offer_id] : null;
            if (!f) return null;
            return (
              <div key={m.id} className="card" style={{ padding: 12, borderColor: f.status === "open" ? "var(--p)" : "var(--cb)", alignSelf: mine ? "flex-end" : "flex-start", maxWidth: 340, width: "90%" }}>
                <div className="flex items-center justify-between gap-2"><p className="h3" style={{ fontSize: 15.5 }}>Session offer</p>
                  {f.status !== "open" && <span className="tag">{f.status === "accepted" ? "Accepted" : f.status === "declined" ? "Declined" : "No longer open"}</span>}</div>
                <p className="sm b8" style={{ marginTop: 4 }}>{whenText(f.starts_at)} · {lengthText(f.minutes)}</p>
                <p className="sm mu b7">{modeText(f.mode)}{f.place ? ` · ${f.place}` : ""} · {priceText(f.amount)}</p>
                {f.status === "open" && (() => {
                  // What the tutor changed from the request, and any discount, so the student sees it before accepting.
                  const asked = hasRequestedTime(b), usual = maxPrice(b, f.minutes);
                  const notes = [
                    asked && Date.parse(b.preferred_at!) !== Date.parse(f.starts_at) && `Time changed: ${asTutor ? "they" : "you"} asked for ${whenText(b.preferred_at!)}`,
                    asked && b.minutes !== f.minutes && `Length changed: ${asTutor ? "they" : "you"} asked for ${lengthText(b.minutes!)}`,
                    asked && b.mode !== f.mode && `Changed to ${modeText(f.mode).toLowerCase()}: ${asTutor ? "they" : "you"} asked for ${modeText(b.mode).toLowerCase()}`,
                    f.amount < usual && `Discount: the usual price is ${priceText(usual)}`,
                  ].filter(Boolean) as string[];
                  return notes.map((t) => <p key={t} className="xs b8" style={{ marginTop: 2, color: t.startsWith("Discount") ? "var(--p)" : "var(--gold-t)" }}>{t}</p>);
                })()}
                {!!f.amount && <p className="xs mu b7" style={{ marginTop: 2 }}>Payment coming soon.</p>}
                {!asTutor && f.status === "open" && open && (
                  <div className="flex gap-2" style={{ marginTop: 10 }}>
                    <button className="btn sec sm2" style={{ flex: 1 }} disabled={busy} onClick={() => doit({ action: "decline_offer", offerId: f.id })}>Decline</button>
                    <button className="btn sm2" style={{ flex: 1 }} disabled={busy} onClick={() => doit({ action: "accept_offer", offerId: f.id })}>Accept</button>
                  </div>
                )}
              </div>
            );
          }
          if (m.kind === "share") {
            const href = m.set_id ? `/library/set/${m.set_id}` : m.handout_id ? `/library/item/${m.handout_id}?k=h` : null;
            const inner = <><Icon name="book" size={18} /><span className="sm b8" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.body}</span></>;
            return href
              ? <Link key={m.id} href={href} className="card flat flex items-center gap-2" style={{ padding: "10px 12px", alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%" }}>{inner}</Link>
              : <div key={m.id} className="card flat flex items-center gap-2" style={{ padding: "10px 12px", alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", opacity: .6 }}>{inner}</div>;
          }
          return (
            <div key={m.id} className="sm" style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", padding: "8px 12px", borderRadius: 16, lineHeight: 1.4, whiteSpace: "pre-wrap", overflowWrap: "anywhere",
              background: mine ? "var(--pt)" : "var(--card)", border: `2px solid ${mine ? "transparent" : "var(--cb)"}` }}>
              {m.body}
              <span className="fa b7" style={{ display: "block", fontSize: 10.5, marginTop: 2, textAlign: mine ? "right" : "left" }}>{new Date(m.created_at).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })}</span>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      {err && <p className="xs b8" style={{ color: "var(--tail)", marginBottom: 6 }}>{err}</p>}
      {/* Writing, or why you can't. */}
      <div style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "8px 0 calc(env(safe-area-inset-bottom,0px) + 10px)" }}>
        {note && <p className="xs mu b7" style={{ marginBottom: 6 }}>{note}</p>}
        {canWrite ? <>
          <div className="flex gap-2 noscroll" style={{ overflowX: "auto", marginBottom: 8 }}>
            {asTutor && ["requested", "accepted"].includes(b.status) && !hasRequestedTime(b) && <button className="chip on" onClick={() => { setO({ when: localNow(), minutes: 60, mode: b.mode === "online" ? "online" : "in_person", place: "", amount: b.amount ?? 0 }); setSheet("offer"); }}><Icon name="calendar" size={15} />Send an offer</button>}
            <button className="chip" onClick={openShare}><Icon name="book" size={15} />Share from My library</button>
          </div>
          <div className="flex gap-2 items-end">
            <textarea className="inp" rows={Math.min(4, text.split("\n").length)} style={{ flex: 1, resize: "none", lineHeight: 1.35, minHeight: 48, height: "auto", paddingTop: 11, paddingBottom: 11 }} placeholder="Write a message" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="ib" style={{ width: 48, height: 48, flex: "none", background: "var(--p)", color: "var(--onp)", borderColor: "var(--p)" }} disabled={busy || !text.trim()} aria-label="Send" onClick={send}><Icon name="send" size={20} /></button>
          </div>
        </> : (
          <p className="xs mu b7 text-center" style={{ padding: "6px 12px" }}>
            {blockedByMe ? <>You blocked {name}. <button className="b9" style={{ color: "var(--p)" }} onClick={() => doit({ action: "unblock" })}>Unblock</button></> : "This chat has closed. You can still read it for 90 days, then it's deleted."}
            {!asTutor && !blockedByMe && <> <Link href={`/tutors/${b.tutor_id}?request=1`} className="b9" style={{ color: "var(--p)" }}>Book again</Link></>}
          </p>
        )}
      </div>

      {/* The online room fills the screen. */}
      {room && (
        <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "#000", display: "flex", flexDirection: "column" }}>
          <div className="flex items-center justify-between" style={{ padding: "calc(env(safe-area-inset-top,0px) + 8px) 12px 8px", color: "#fff" }}>
            <span className="sm b8">Session with {name}</span>
            <button className="chip" onClick={() => setRoom(null)}>Leave</button>
          </div>
          <iframe src={room} title="Session call" allow="camera; microphone; autoplay; fullscreen; display-capture" style={{ flex: 1, border: 0, width: "100%" }} />
        </div>
      )}

      <BottomSheet open={!!ask} onClose={() => setAsk(null)}>
        {ask && <>
          <p className="h2">{ask === "accept" ? "Book this session?" : ask === "decline" ? `Decline ${name}'s request?` : ask === "cancel" ? (b.status === "accepted" ? "Cancel this session?" : "Cancel your request?") : ask === "done" ? "Mark this session as done?" : `Block ${name}?`}</p>
          <p className="sm mu b7" style={{ margin: "8px 0 18px", lineHeight: 1.45 }}>{ask === "accept" ? `${whenText(b.preferred_at!)}, ${lengthText(b.minutes ?? 60)}, ${modeText(b.mode).toLowerCase()}, ${priceText(b.amount)}. ${name} will see it's booked.`
            : ask === "decline" ? `${name} will see that you declined, and the chat closes. You can't undo this.`
            : ask === "cancel" ? `${name} will see it, and the chat closes. You can't undo this.${asTutor && b.status === "accepted" ? " Cancelling a session you agreed lowers your completed rate." : ""}`
            : ask === "done" ? `${name} will be asked if the session happened. The chat stays open for 48 hours.`
            : `You won't be able to message each other in this chat, and ${name} can't send you new requests.`}</p>
          {ask === "accept" && b.mode === "in_person" && <label style={{ display: "block", marginTop: -8, marginBottom: 16 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Where will you meet? (optional, you can agree it in the chat)</p>
            <input className="inp" maxLength={120} placeholder="e.g. Faculty of Science library" value={place} onChange={(e) => setPlace(e.target.value)} /></label>}
          {ask === "accept" && err && <p className="xs b8" style={{ color: "var(--tail)", marginBottom: 10 }}>{err}</p>}
          <div className="flex gap-2">
            <button className="btn sec" onClick={() => setAsk(null)}>Not now</button>
            <button className={`btn${ask === "done" || ask === "accept" ? "" : " tail"}`} disabled={busy} onClick={() => doit({ action: ask, ...(ask === "accept" ? { place } : {}) })}>{ask === "accept" ? "Yes, book it" : ask === "decline" ? "Yes, decline" : ask === "cancel" ? "Yes, cancel" : ask === "done" ? "Yes, it's done" : "Yes, block"}</button>
          </div>
        </>}
      </BottomSheet>

      <BottomSheet open={sheet === "more"} onClose={() => setSheet("")}>
        <p className="h2">{name}</p>
        <div className="flex flex-col gap-2" style={{ marginTop: 14 }}>
          <button className="btn sec" onClick={() => { setReason(""); setSheet("report"); }}><Icon name="flag" size={18} />Report this chat</button>
          {blockedByMe
            ? <button className="btn sec" onClick={() => doit({ action: "unblock" })}>Unblock {name}</button>
            : <button className="btn sec" style={{ color: "var(--tail)" }} onClick={() => { setSheet(""); setAsk("block"); }}>Block {name}</button>}
        </div>
      </BottomSheet>

      <FollowSheets sheet={follow} asTutor={asTutor} name={name} busy={busy} err={err} onClose={() => setFollow("")}
        onOffer={() => { setFollow(""); setO({ when: localNow(), minutes: b.minutes ?? 60, mode: b.mode === "online" ? "online" : "in_person", place: b.place ?? "", amount: b.amount ?? 0 }); setSheet("offer"); }}
        onSend={async (body) => { const j = await doit({ action: "followup", ...body }); if (j) { setFollow(""); setNote(body.answer === "problem" && body.why !== "self" ? "Thanks. PassPal's team will look at this within a day." : body.why === "off" ? "" : "Thanks. We'll ask again in 3 days."); } }} />

      <BottomSheet open={sheet === "report"} onClose={() => setSheet("")}>
        <p className="h2">Report this chat</p>
        <p className="sm mu b7" style={{ margin: "8px 0 12px", lineHeight: 1.45 }}>PassPal&apos;s team replies within a day. Staff read a chat only after a report like this one.</p>
        <textarea className="inp" style={{ minHeight: 100 }} maxLength={1000} placeholder="Tell us what happened." value={reason} onChange={(e) => setReason(e.target.value)} />
        {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
        <button className="btn" style={{ marginTop: 12 }} disabled={busy || reason.trim().length < 3} onClick={async () => { const j = await doit({ action: sheet, reason }); if (j) setNote("Thanks. PassPal's team will look at this within a day."); }}>Send</button>
      </BottomSheet>

      <BottomSheet open={sheet === "rate"} onClose={() => setSheet("")}>
        <p className="h2">How was the session?</p>
        <div className="flex gap-2 justify-center" style={{ margin: "14px 0" }}>
          {[1, 2, 3, 4, 5].map((s) => <button key={s} aria-label={`${s} star${s === 1 ? "" : "s"}`} onClick={() => setStars(s)} style={{ color: s <= stars ? "var(--gold)" : "var(--cb)" }}><Icon name="star" size={36} style={{ fill: s <= stars ? "currentColor" : "none" }} /></button>)}
        </div>
        <textarea className="inp" style={{ minHeight: 80 }} maxLength={400} placeholder="Anything to add? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
        <p className="xs mu b7" style={{ marginTop: 6 }}>Rating closes this chat. You can rate for 7 days.</p>
        {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
        <button className="btn" style={{ marginTop: 12 }} disabled={busy || !stars} onClick={() => doit({ action: "rate", stars, comment })}>Send rating</button>
      </BottomSheet>

      <BottomSheet open={sheet === "offer"} onClose={() => setSheet("")}>
        <p className="h2">{hasRequestedTime(b) ? "Suggest a change" : b.status === "accepted" ? "Set the new time" : "Send an offer"}</p>
        <div className="flex flex-col gap-3" style={{ marginTop: 14 }}>
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Date and time</p><input className="inp" type="datetime-local" value={o.when} onChange={(e) => setO({ ...o, when: e.target.value })} /></label>
          <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Length</p>
            <div className="flex gap-2 flex-wrap">{[30, 60, 90, 120, 180].map((m) => <button key={m} className={`chip${o.minutes === m ? " on" : ""}`} onClick={() => setO({ ...o, minutes: m, amount: maxPrice(b, m) })}>{lengthText(m)}</button>)}</div></div>
          <div><p className="xs mu b8" style={{ marginBottom: 6 }}>How</p>
            <div className="flex gap-2">{["in_person", "online"].map((m) => <button key={m} className={`chip${o.mode === m ? " on" : ""}`} onClick={() => setO({ ...o, mode: m })}>{modeText(m)}</button>)}</div></div>
          {o.mode === "in_person" && <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Where</p><input className="inp" maxLength={120} placeholder="e.g. Faculty of Science library" value={o.place} onChange={(e) => setO({ ...o, place: e.target.value })} /></label>}
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Price (₦, 0 for free)</p><input className="inp" inputMode="numeric" value={o.amount || ""} placeholder="0" onChange={(e) => setO({ ...o, amount: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            <p className="xs b7" style={{ marginTop: 6, color: o.amount > maxPrice(b, o.minutes) ? "var(--tail)" : "var(--muted)" }}>
              {o.amount > maxPrice(b, o.minutes) ? `The most for ${lengthText(o.minutes)} is ${priceText(maxPrice(b, o.minutes))}. To charge more, raise your rate on your tutor listing.` : `The most for ${lengthText(o.minutes)} is ${priceText(maxPrice(b, o.minutes))}. Lower it to give a discount.`}</p></label>
          <p className="xs mu b7">Payment coming soon. The student accepts or declines this offer, and a new offer replaces it.</p>
          {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" disabled={busy || o.amount > maxPrice(b, o.minutes)} onClick={() => doit({ action: "offer", startsAt: o.when ? new Date(o.when).toISOString() : "", minutes: o.minutes, mode: o.mode, place: o.place, amount: o.amount })}>Send offer</button>
        </div>
      </BottomSheet>

      <BottomSheet open={sheet === "meet"} onClose={() => setSheet("")}>
        <p className="h2">Google Meet link</p>
        <p className="sm mu b7" style={{ margin: "8px 0 12px", lineHeight: 1.45 }}>The backup way to meet. Only meet.google.com links work here, and {name} sees a button to open it.</p>
        <input className="inp" autoCapitalize="none" placeholder="meet.google.com/abc-defg-hij" value={meet} onChange={(e) => setMeet(e.target.value)} />
        {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
        <button className="btn" style={{ marginTop: 12 }} disabled={busy} onClick={() => doit({ action: "meet", url: meet })}>{meet.trim() ? "Save link" : "Remove link"}</button>
      </BottomSheet>

      <BottomSheet open={sheet === "share"} onClose={() => setSheet("")}>
        <p className="h2">Share from My library</p>
        <p className="xs mu b7" style={{ margin: "4px 0 12px" }}>{name} can open it until you stop sharing it from My library.</p>
        {lib === null && <div className="shim" style={{ height: 80, borderRadius: 14 }} />}
        {lib?.length === 0 && <p className="sm mu b7">Your library is empty.</p>}
        <div className="flex flex-col gap-2" style={{ maxHeight: "50vh", overflowY: "auto" }}>
          {lib?.map((l) => (
            <button key={l.id} className="card flat flex items-center gap-2" style={{ padding: "10px 12px", textAlign: "left" }} disabled={busy} onClick={() => doit({ action: "share", ...(l.isSet ? { setId: l.id } : { handoutId: l.id }) })}>
              <Icon name="book" size={18} /><span className="sm b8" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.title}</span>{l.isSet && <span className="tag">Set</span>}
            </button>
          ))}
        </div>
        {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
      </BottomSheet>
    </main>
  );
}
