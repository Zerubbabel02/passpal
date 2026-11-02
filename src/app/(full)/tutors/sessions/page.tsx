"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { BottomSheet, PageHead } from "@/components/Sheet";
import { Avatar, Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { timeAgo } from "@/lib/library";
import { ContactButtons } from "@/components/Contacts";
import { hasContact, loadContacts, type Contacts } from "@/lib/contacts";

type B = { id: string; student_id: string; tutor_id: string; message: string | null; amount: number | null; status: string; created_at: string; courses: { code: string } | { code: string }[] | null };
type Pf = { id: string; display_name: string | null; full_name: string | null; avatar_url: string | null };
const ST: Record<string, [string, string]> = {
  requested: ["Requested", "y"], accepted: ["Accepted", "g"], declined: ["Declined", "r"], completed: ["Completed", "s"], cancelled: ["Cancelled", ""],
};

// My sessions: tutors accept or decline; students can cancel. Status only, no money moves yet.
// Once a tutor accepts, both people see each other's contact buttons (WhatsApp, call...) here.
export default function Sessions() {
  const sb = createClient();
  const [me, setMe] = useState("");
  const [bs, setBs] = useState<B[] | null>(null);
  const [pf, setPf] = useState<Record<string, Pf>>({});
  const [ct, setCt] = useState<Record<string, Contacts>>({});
  const [mine, setMine] = useState<Contacts | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState<{ id: string; status: "accepted" | "declined" | "cancelled"; name: string } | null>(null);

  async function load() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    setMe(user.id);
    loadContacts(sb, user.id).then(setMine).catch(() => {});
    const { data } = await sb.from("bookings").select("id,student_id,tutor_id,message,amount,status,created_at,courses(code)").order("created_at", { ascending: false });
    const list = (data ?? []) as B[];
    setBs(list);
    const ids = Array.from(new Set(list.flatMap((b) => [b.student_id, b.tutor_id])));
    if (ids.length) {
      const { data: ps } = await sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids);
      setPf(Object.fromEntries(((ps ?? []) as Pf[]).map((p) => [p.id, p])));
      loadOthers(list, user.id);
    }
  }
  // Contact details of the other person in accepted or finished sessions (the database only returns those).
  async function loadOthers(list: B[], uid: string) {
    const ids = Array.from(new Set(list.filter((b) => b.status === "accepted" || b.status === "completed").map((b) => (b.tutor_id === uid ? b.student_id : b.tutor_id))));
    if (!ids.length) return;
    const { data } = await sb.from("profile_contacts").select("user_id,whatsapp,phone,telegram,instagram,other_url").in("user_id", ids); // only people whose session with you is accepted
    setCt((m) => ({ ...m, ...Object.fromEntries(((data ?? []) as (Contacts & { user_id: string })[]).map(({ user_id, ...c }) => [user_id, c])) }));
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function upd(id: string, status: string) {
    setErr("");
    const before = bs;
    const next = bs?.map((b) => (b.id === id ? { ...b, status } : b)) ?? null;
    setBs(next);
    const { error } = await sb.from("bookings").update({ status }).eq("id", id);
    if (error) { setBs(before); setErr("Couldn't change that session. Check your connection and try again."); return; }
    if (status === "accepted" && next) loadOthers(next, me);
    if (status === "accepted" || status === "declined") fetch("/api/sessions/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: id }) }).catch(() => {});
  }
  const nm = (id: string) => pf[id]?.display_name || (pf[id]?.full_name || "").split(" ")[0] || "A student";

  return (
    <main className="pgf flex flex-col gap-3">
      <PageHead title="My sessions" back="/tutors" />
      {mine === null && !!bs?.length && (
        <Link href="/me/edit#contacts" className="card flat flex items-center gap-3" style={{ padding: 14, borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 12%, var(--card))" }}>
          <Icon name="wa" size={22} style={{ color: "#1DA851" }} />
          <span className="xs b8" style={{ flex: 1, lineHeight: 1.45 }}>Add your WhatsApp number so the other person can reach you once a session is accepted.</span>
          <Icon name="chev" size={16} sw={3} className="fa" />
        </Link>
      )}
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      {bs === null && <div className="shim" style={{ height: 120, borderRadius: 22 }} />}
      {bs?.length === 0 && (
        <div className="flex flex-col items-center text-center" style={{ marginTop: 40 }}>
          <Kiki mood="sleep" size={130} />
          <p className="mu" style={{ marginTop: 8 }}>No sessions yet. Request one from the Tutors tab.</p>
        </div>
      )}
      {bs?.map((b) => {
        const asTutor = b.tutor_id === me;
        const other = asTutor ? b.student_id : b.tutor_id;
        const code = (Array.isArray(b.courses) ? b.courses[0] : b.courses)?.code;
        const [label, tc] = ST[b.status] ?? [b.status, ""];
        return (
          <div key={b.id} className="card" style={{ padding: 14 }}>
            <div className="flex items-center gap-3">
              <Avatar url={pf[other]?.avatar_url} name={nm(other)} size={40} bg={asTutor ? "var(--sky)" : "var(--grape)"} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="h3" style={{ fontSize: 16 }}>{asTutor ? `${nm(other)} wants a session` : `Session with ${nm(other)}`}</p>
                <p className="xs mu b8">{code ?? "General"}{b.amount ? ` · ₦${b.amount.toLocaleString()}/hr` : ""} · {timeAgo(b.created_at)}</p>
              </div>
              <span className={`tag ${tc}`}>{label}</span>
            </div>
            {b.message && <p className="sm" style={{ margin: "10px 0 0", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>{b.message}</p>}
            <div className="flex gap-2" style={{ marginTop: 12 }}>
              {asTutor && b.status === "requested" && <>
                <button className="btn sec sm2" onClick={() => setAsk({ id: b.id, status: "declined", name: nm(other) })}>Decline</button>
                <button className="btn sm2" onClick={() => setAsk({ id: b.id, status: "accepted", name: nm(other) })}>Accept</button></>}
              {!asTutor && b.status === "requested" && <button className="btn sec sm2" onClick={() => setAsk({ id: b.id, status: "cancelled", name: nm(other) })}>Cancel request</button>}
              {b.status === "accepted" && <button className="btn sec sm2" onClick={() => upd(b.id, "completed")}>Mark as done</button>}
            </div>
            {(b.status === "accepted" || b.status === "completed") && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "2px solid var(--cb)" }}>
                {hasContact(ct[other])
                  ? <ContactButtons c={ct[other]} waText={asTutor ? "Hi! I'm your PassPal tutor, messaging about your session request." : "Hi! I'm messaging from PassPal about our tutoring session."} />
                  : <p className="xs mu b7">{nm(other)} hasn&apos;t added contact details yet.</p>}
                {b.status === "accepted" && <p className="xs mu" style={{ marginTop: 8 }}>Agree the time and fee together. Payments aren&apos;t handled in PassPal yet.</p>}
              </div>
            )}
            {b.status === "requested" && (
              <p className="xs mu" style={{ marginTop: 8 }}><Icon name="lock" size={12} sw={2.6} style={{ display: "inline-block", verticalAlign: -1 }} /> {asTutor
                ? `Accept to see ${nm(other)}'s WhatsApp and contacts. They'll see yours too.`
                : `${nm(other)} sees your contact details only if they accept.`}</p>
            )}
          </div>
        );
      })}
      {/* Are you sure? Accepting shares contact details; declining and cancelling can't be undone. */}
      <BottomSheet open={!!ask} onClose={() => setAsk(null)}>
        {ask && <>
          <p className="h2">{ask.status === "accepted" ? `Accept ${ask.name}'s request?` : ask.status === "declined" ? `Decline ${ask.name}'s request?` : "Cancel your request?"}</p>
          <p className="sm mu b7" style={{ margin: "8px 0 18px", lineHeight: 1.45 }}>{ask.status === "accepted"
            ? `You'll both see each other's WhatsApp and contact details, so you can agree a time and fee.`
            : ask.status === "declined" ? `${ask.name} will see that you declined. You can't undo this.` : `${ask.name} won't see it any more. You can send a new request later.`}</p>
          <div className="flex gap-2">
            <button className="btn sec" onClick={() => setAsk(null)}>{ask.status === "cancelled" ? "Keep it" : "Not now"}</button>
            <button className={`btn${ask.status === "accepted" ? "" : " tail"}`} onClick={() => { const a = ask; setAsk(null); upd(a.id, a.status); }}>
              {ask.status === "accepted" ? "Yes, accept" : ask.status === "declined" ? "Yes, decline" : "Yes, cancel"}</button>
          </div>
        </>}
      </BottomSheet>
    </main>
  );
}
