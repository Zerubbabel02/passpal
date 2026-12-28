"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { BottomSheet, PageHead } from "@/components/Sheet";
import MoneyTab from "./MoneyTab";
import { SchoolSheet } from "@/components/SchoolFields";
import { KIND } from "@/lib/schools";
import { timeAgo } from "@/lib/library";
import { levelLabel } from "@/lib/levels";

type Person = { id: string; full_name: string | null; display_name: string | null; email: string | null; school: string | null; department: string | null; level: string | null };
type Rel<T> = T | T[] | null;
export type AdminData = {
  apps: { id: string; user_id: string; role: string; level: string; session: string; note: string | null; proofs: string[]; created_at: string; schools: Rel<{ short: string; name: string }>; departments: Rel<{ name: string }> }[];
  roles: { id: string; user_id: string; role: string; level: string; session: string; ends_at: string; schools: Rel<{ short: string }>; departments: Rel<{ name: string }> }[];
  hidden: { id: string; title: string; level: string | null; hidden_reason: string | null; hidden_at: string | null; hidden_by: string | null; schools: Rel<{ short: string }>; departments: Rel<{ name: string }> }[];
  schools: { id: string; name: string; short: string; kind: string; state: string | null; requested_by: string | null; created_at: string }[];
  depts: { id: string; name: string; requested_by: string | null; created_at: string; schools: Rel<{ short: string }> }[];
  tutors: { id: string; bio: string | null; hourly_rate: number | null; subjects: string | null; verification_status: string | null; created_at: string }[];
  reports: { id: string; booking_id: string | null; reporter_id: string; against_id: string | null; kind: string; reason: string; created_at: string }[];
  comments: { id: string; tutor_id: string; student_id: string; stars: number; comment: string; created_at: string }[];
  chat: { id: string; booking_id: string; sender_id: string | null; kind: string; body: string | null; created_at: string }[];
  people: Person[];
  proofUrls: Record<string, string>;
};
const one = <T,>(x: Rel<T>) => (Array.isArray(x) ? x[0] : x) ?? null;
type Tab = "reps" | "hidden" | "schools" | "depts" | "tutors" | "reports" | "money";

// The admin screen. Every decision goes through /api/admin (or the moderation route), then the page reloads.
export default function AdminView({ data, waiting }: { data: AdminData; waiting: number }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("reps");
  useEffect(() => { // "Needs you" opens the right tab
    const t = new URLSearchParams(location.search).get("tab");
    if (["reps", "hidden", "schools", "depts", "tutors", "reports", "money"].includes(t ?? "")) setTab(t as Tab);
  }, []);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [reject, setReject] = useState<{ kind: string; id: string } | null>(null);
  const [reason, setReason] = useState("");
  const [merge, setMerge] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, { name?: string; short?: string }>>({});
  const who = (id: string | null) => {
    const p = data.people.find((x) => x.id === id);
    return p ? `${p.full_name || p.display_name || "Student"}${p.email ? ` (${p.email})` : ""}` : "Someone";
  };

  async function act(body: Record<string, unknown>, url = "/api/admin") {
    setBusy(String(body.id)); setMsg("");
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "That didn't work. Try again."); return false; }
    router.refresh();
    return true;
  }

  const tabs: [Tab, string, number][] = [["money", "Money", 0], ["reps", "Class reps", data.apps.length], ["hidden", "Hidden", data.hidden.length], ["schools", "Schools", data.schools.length],
    ["depts", "Departments", data.depts.length], ["tutors", "Tutors", data.tutors.length], ["reports", "Reports", data.reports.length]];
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Admin" back="/me/settings/study" right={<Link href="/admin/needs" className="chip" style={{ height: 40 }}>Needs you{waiting ? ` (${waiting})` : ""}</Link>} />
      <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", paddingBottom: 2 }}>
        {tabs.map(([t, l, n]) => <button key={t} className={`chip${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{l}{n ? ` (${n})` : ""}</button>)}
      </div>
      {msg && <p className="sm b8" style={{ color: "var(--tail)" }}>{msg}</p>}

      {tab === "money" && <MoneyTab />}

      {tab === "reps" && <>
        <p className="h3">Waiting for a decision</p>
        {!data.apps.length && <p className="sm mu b7">No applications waiting.</p>}
        {data.apps.map((a) => (
          <div key={a.id} className="card flex flex-col gap-2" style={{ padding: 14 }}>
            <div className="flex gap-2 flex-wrap"><span className="tag g">{a.role === "rep" ? "Class rep" : "Assistant rep"}</span><span className="tag">{a.session}</span></div>
            <p className="sm b9">{who(a.user_id)}</p>
            <p className="xs b8">{one(a.schools)?.short} · {one(a.departments)?.name} · {levelLabel(a.level)}</p>
            {a.note && <p className="xs mu b7" style={{ whiteSpace: "pre-wrap" }}>&ldquo;{a.note}&rdquo;</p>}
            <div className="flex gap-2 flex-wrap">
              {a.proofs.map((p, i) => data.proofUrls[p] && (
                <a key={p} href={data.proofUrls[p]} target="_blank" rel="noreferrer" className="chip"><Icon name={p.endsWith(".pdf") ? "book" : "image"} size={15} />Proof {i + 1}</a>
              ))}
            </div>
            <p className="xs mu b7">Sent {timeAgo(a.created_at)}</p>
            <div className="flex gap-2">
              <button className="btn sec sm2" disabled={!!busy} onClick={() => { setReject({ kind: "rep", id: a.id }); setReason(""); }}>Reject</button>
              <button className="btn sm2" disabled={!!busy} onClick={() => act({ kind: "rep", id: a.id, decision: "approve" })}>{busy === a.id ? "..." : "Approve"}</button>
            </div>
          </div>
        ))}
        <p className="h3" style={{ marginTop: 8 }}>Class reps now</p>
        {!data.roles.length && <p className="sm mu b7">None yet.</p>}
        {data.roles.map((r) => (
          <div key={r.id} className="card flat flex items-center gap-3" style={{ padding: "10px 12px" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="sm b8">{who(r.user_id)}</p>
              <p className="xs mu b7">{r.role === "rep" ? "Class rep" : "Assistant"} · {one(r.schools)?.short} · {one(r.departments)?.name} · {levelLabel(r.level)} · until {new Date(r.ends_at).toLocaleDateString("en-NG", { month: "short", year: "numeric" })}</p>
            </div>
            <button className="chip" disabled={!!busy} onClick={() => act({ kind: "end_role", id: r.id })}>End</button>
          </div>
        ))}
      </>}

      {tab === "hidden" && <>
        {!data.hidden.length && <p className="sm mu b7">Nothing is hidden.</p>}
        {data.hidden.map((h) => (
          <div key={h.id} className="card flex flex-col gap-2" style={{ padding: 14 }}>
            <a href={`/library/item/${h.id}?k=p`} className="sm b9" style={{ color: "var(--p)" }}>{h.title}</a>
            <p className="xs b8">{one(h.schools)?.short} · {one(h.departments)?.name} · {levelLabel(h.level ?? "")}</p>
            <p className="xs mu b7">Hidden by {who(h.hidden_by)}{h.hidden_at ? `, ${timeAgo(h.hidden_at)}` : ""}{h.hidden_reason ? `: "${h.hidden_reason}"` : ""}</p>
            <div className="flex gap-2">
              <button className="btn sec sm2" disabled={!!busy} onClick={() => act({ id: h.id, action: "remove", reason: h.hidden_reason || "Taken down" }, "/api/school-library/moderate")}>Remove for good</button>
              <button className="btn sm2" disabled={!!busy} onClick={() => act({ id: h.id, action: "restore" }, "/api/school-library/moderate")}>Restore</button>
            </div>
          </div>
        ))}
      </>}

      {tab === "schools" && <>
        <p className="xs mu b7">Students asked for these. They can already use them; approving adds them to everyone&apos;s list. Fix the name or short name first if needed, or merge a request into a school that&apos;s already on the list.</p>
        {!data.schools.length && <p className="sm mu b7">No requests.</p>}
        {data.schools.map((s) => {
          const e = edits[s.id] ?? {};
          return (
            <div key={s.id} className="card flex flex-col gap-2" style={{ padding: 14 }}>
              <input className="inp" value={e.name ?? s.name} onChange={(x) => setEdits({ ...edits, [s.id]: { ...e, name: x.target.value } })} aria-label="Full name" />
              <div className="flex gap-2 items-center">
                <input className="inp" style={{ width: 140 }} value={e.short ?? s.short} onChange={(x) => setEdits({ ...edits, [s.id]: { ...e, short: x.target.value } })} aria-label="Short name" />
                <span className="xs mu b7">{KIND[s.kind] || "School"}{s.state ? ` · ${s.state}` : ""}</span>
              </div>
              <p className="xs mu b7">Asked by {who(s.requested_by)}, {timeAgo(s.created_at)}</p>
              <div className="flex gap-2 flex-wrap">
                <button className="chip" disabled={!!busy} onClick={() => { setReject({ kind: "school", id: s.id }); setReason("Not a real school"); }}>Reject</button>
                <button className="chip" disabled={!!busy} onClick={() => setMerge(s.id)}>Merge into...</button>
                <button className="chip on" disabled={!!busy} onClick={() => act({ kind: "school", id: s.id, decision: "approve", name: e.name ?? s.name, short: e.short ?? s.short })}>Approve</button>
              </div>
            </div>
          );
        })}
      </>}

      {tab === "depts" && <>
        {!data.depts.length && <p className="sm mu b7">No requests.</p>}
        {data.depts.map((d) => {
          const e = edits[d.id] ?? {};
          return (
            <div key={d.id} className="card flex flex-col gap-2" style={{ padding: 14 }}>
              <input className="inp" value={e.name ?? d.name} onChange={(x) => setEdits({ ...edits, [d.id]: { name: x.target.value } })} aria-label="Department name" />
              <p className="xs mu b7">At {one(d.schools)?.short ?? "?"} · asked by {who(d.requested_by)}, {timeAgo(d.created_at)}</p>
              <div className="flex gap-2">
                <button className="chip" disabled={!!busy} onClick={() => act({ kind: "department", id: d.id, decision: "reject" })}>Reject</button>
                <button className="chip on" disabled={!!busy} onClick={() => act({ kind: "department", id: d.id, decision: "approve", name: e.name ?? d.name })}>Approve</button>
              </div>
            </div>
          );
        })}
      </>}

      {tab === "tutors" && <>
        {!data.tutors.length && <p className="sm mu b7">No tutors waiting.</p>}
        {data.tutors.map((t) => (
          <div key={t.id} className="card flex flex-col gap-2" style={{ padding: 14 }}>
            <a href={`/tutors/${t.id}`} className="sm b9" style={{ color: "var(--p)" }}>{who(t.id)}</a>
            <p className="xs b8">{t.subjects || "No subjects listed"} · {t.hourly_rate ? `₦${t.hourly_rate.toLocaleString()}/hr` : "Free"} · {t.verification_status}</p>
            {t.bio && <p className="xs mu b7" style={{ whiteSpace: "pre-wrap" }}>{t.bio}</p>}
            <div className="flex gap-2">
              <button className="chip" disabled={!!busy} onClick={() => act({ kind: "tutor", id: t.id, decision: "reject" })}>Reject</button>
              <button className="chip on" disabled={!!busy} onClick={() => act({ kind: "tutor", id: t.id, decision: "approve" })}>Verify</button>
            </div>
          </div>
        ))}
      </>}

      {tab === "reports" && <>
        <p className="xs mu b7">Reply within 2 days. You see a chat only because someone reported it.</p>
        {!data.reports.length && <p className="sm mu b7">No reports waiting.</p>}
        {data.reports.map((r) => (
          <div key={r.id} className="card flex flex-col gap-2" style={{ padding: 14 }}>
            <div className="flex gap-2 flex-wrap"><span className={`tag ${r.kind === "problem" ? "r" : "y"}`}>{r.kind === "problem" ? "Session problem" : "Chat report"}</span><span className="tag">{timeAgo(r.created_at)}</span></div>
            <p className="xs b8">From {who(r.reporter_id)}, about {who(r.against_id)}</p>
            <p className="sm" style={{ whiteSpace: "pre-wrap" }}>{r.reason}</p>
            <details><summary className="xs b8" style={{ color: "var(--p)", cursor: "pointer" }}>Read the chat</summary>
              <div className="flex flex-col gap-1" style={{ marginTop: 8, maxHeight: 320, overflowY: "auto" }}>
                {data.chat.filter((m) => m.booking_id === r.booking_id).map((m) => <p key={m.id} className="xs" style={{ overflowWrap: "anywhere" }}><b>{m.sender_id ? who(m.sender_id).split(" (")[0] : "PassPal"}:</b> {m.kind === "offer" ? "(sent an offer)" : m.body}</p>)}
              </div></details>
            <div className="flex gap-2 flex-wrap">
              <button className="chip" disabled={!!busy} onClick={() => act({ kind: "report", id: r.id, decision: "dismiss" })}>{r.kind === "problem" ? "It happened, no fault" : "Close, no fault"}</button>
              {r.kind === "problem" && <button className="chip" disabled={!!busy} onClick={() => act({ kind: "report", id: r.id, decision: "not_held" })}>It didn&apos;t happen, no fault</button>}
              {r.kind === "problem" && <button className="chip on" disabled={!!busy} onClick={() => act({ kind: "report", id: r.id, decision: "tutor_fault" })}>Close, tutor at fault</button>}
            </div>
          </div>
        ))}
        <p className="h3" style={{ marginTop: 8 }}>Recent rating comments</p>
        <p className="xs mu b7">Remove abusive comments only. The stars stay.</p>
        {!data.comments.length && <p className="sm mu b7">None yet.</p>}
        {data.comments.map((c) => (
          <div key={c.id} className="card flat flex items-center gap-3" style={{ padding: "10px 12px" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="xs b8">{"★".repeat(c.stars)} · {who(c.student_id).split(" (")[0]} on {who(c.tutor_id).split(" (")[0]}</p>
              <p className="xs mu b7" style={{ overflowWrap: "anywhere" }}>{c.comment}</p>
            </div>
            <button className="chip" disabled={!!busy} onClick={() => act({ kind: "comment", id: c.id })}>Remove</button>
          </div>
        ))}
      </>}

      <BottomSheet open={!!reject} onClose={() => setReject(null)}>
        <p className="h2">{reject?.kind === "rep" ? "Reject this application?" : "Reject this request?"}</p>
        {reject?.kind === "rep" ? <>
          <p className="sm mu b7" style={{ margin: "8px 0 12px" }}>They&apos;ll see your reason, so say what would help them apply again.</p>
          <textarea className="inp" style={{ minHeight: 90 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The ID card photo is too blurry to read." />
        </> : <p className="sm mu b7" style={{ margin: "8px 0 12px" }}>Students who picked it keep it until they change school.</p>}
        <div className="flex gap-2" style={{ marginTop: 14 }}>
          <button className="btn sec" onClick={() => setReject(null)}>Cancel</button>
          <button className="btn tail" disabled={reason.trim().length < 3 || !!busy}
            onClick={async () => { if (reject && await act({ kind: reject.kind, id: reject.id, decision: "reject", reason })) setReject(null); }}>Reject</button>
        </div>
      </BottomSheet>
      <SchoolSheet open={!!merge} onClose={() => setMerge(null)}
        onPick={async (s) => { const from = merge; setMerge(null); if (from && s.id !== from) await act({ kind: "school", id: from, decision: "merge", mergeInto: s.id }); }} />
    </main>
  );
}
