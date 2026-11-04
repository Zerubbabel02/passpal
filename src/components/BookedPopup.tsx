"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { clockText, JOIN_BEFORE_MS, lengthText, modeText, priceText, ROOM_AFTER_MS, roomTimes, sessionEnd, whenText } from "@/lib/sessions";

type Row = { id: string; student_id: string; tutor_id: string; starts_at: string; minutes: number | null; mode: string | null; place: string | null; amount: number | null };

// "Session booked": shown once to each person when a session is agreed (migration 030). The tutor sees it straight
// after accepting; the other person the next time they open the app or the chat. It says when the call can be joined.
export default function BookedPopup({ userId }: { userId: string }) {
  const sb = createClient();
  const path = usePathname();
  const [b, setB] = useState<Row | null>(null);
  const [name, setName] = useState("");
  const [roomsOn, setRoomsOn] = useState(true);

  async function check() {
    const { data } = await sb.from("bookings").select("id,student_id,tutor_id,starts_at,minutes,mode,place,amount").eq("status", "accepted").not("starts_at", "is", null)
      .or(`and(student_id.eq.${userId},student_seen_booked_at.is.null),and(tutor_id.eq.${userId},tutor_seen_booked_at.is.null)`).order("starts_at").limit(5);
    const next = ((data ?? []) as Row[]).find((x) => sessionEnd(x) + ROOM_AFTER_MS > Date.now());
    if (!next) return;
    const { data: p } = await sb.from("public_profiles").select("display_name,full_name").eq("id", next.tutor_id === userId ? next.student_id : next.tutor_id).maybeSingle();
    setName(p?.display_name || (p?.full_name || "").trim().split(" ")[0] || "");
    setB(next);
  }

  useEffect(() => {
    check();
    fetch("/api/sessions/room").then((r) => r.json()).then((j) => setRoomsOn(!!j.on)).catch(() => {});
    // The chat page asks for a check when it sees a session become agreed.
    const ask = () => check();
    const back = () => { if (document.visibilityState === "visible") check(); };
    window.addEventListener("pp-booked", ask);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("pp-booked", ask); document.removeEventListener("visibilitychange", back); };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function close() {
    if (!b) return;
    const id = b.id;
    setB(null);
    await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "seen_booked", bookingId: id }) }).catch(() => null);
    check();
  }

  const asTutor = b?.tutor_id === userId;
  const times = b ? roomTimes(b) : null;
  return (
    <BottomSheet open={!!b} onClose={close}>
      {b && times && <>
        <div className="flex items-center gap-2"><Icon name="calendar" size={22} /><p className="h2">Session booked</p></div>
        <p className="sm mu b7" style={{ marginTop: 4 }}>{name ? `With ${name}` : ""}</p>
        <div className="card flat" style={{ marginTop: 12, padding: 12, borderColor: "var(--p)", background: "var(--pt)" }}>
          <p className="sm b8">{whenText(b.starts_at)} · {lengthText(b.minutes ?? 60)}</p>
          <p className="sm mu b7">{modeText(b.mode)}{b.place ? ` · ${b.place}` : ""} · {priceText(b.amount)}</p>
        </div>
        {b.mode === "online" ? (roomsOn ? <>
          <p className="h3" style={{ fontSize: 16, marginTop: 14 }}>You can join from {clockText(times.joinFrom)}. The call closes at {clockText(times.closesAt)}.</p>
          <p className="sm mu b7" style={{ marginTop: 6, lineHeight: 1.45 }}>The call can only be joined from {JOIN_BEFORE_MS / 60000} minutes before the start, and it closes {ROOM_AFTER_MS / 60000} minutes after the session ends. The Join button appears in your chat. Calls start with the camera off.</p>
        </> : <p className="sm mu b7" style={{ marginTop: 14, lineHeight: 1.45 }}>{asTutor ? "Add a Google Meet link in the chat so your student can join." : "Your tutor will add a Google Meet link in the chat for you to join."}</p>)
          : <>
            {!b.place && <p className="sm mu b7" style={{ marginTop: 14 }}>Agree where to meet in the chat.</p>}
            <p className="sm b7" style={{ marginTop: b.place ? 14 : 8, lineHeight: 1.45 }}><Icon name="shield" size={15} style={{ display: "inline-block", verticalAlign: -3, marginRight: 5 }} />Meet in a public place on campus, and tell a friend where you&apos;re going.</p>
          </>}
        <div className="flex gap-2" style={{ marginTop: 18 }}>
          {path !== `/tutors/sessions/${b.id}` && <Link href={`/tutors/sessions/${b.id}`} className="btn sec" onClick={close}>Open the chat</Link>}
          <button className="btn" onClick={close}>Got it</button>
        </div>
      </>}
    </BottomSheet>
  );
}
