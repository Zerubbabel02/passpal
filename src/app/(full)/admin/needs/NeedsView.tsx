"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { PageHead } from "@/components/Sheet";
import { timeAgo } from "@/lib/library";
import { naira } from "@/lib/premium";
import { whenText } from "@/lib/sessions";
import type { Need } from "@/lib/needs";

const LOOK: Record<Need["kind"], [icon: string, colour: string, button: string]> = {
  dispute: ["flag", "var(--tail)", "Open it"], refund_failed: ["clock", "var(--tail)", "Look at it"], payment: ["lock", "var(--gold)", "Look at it"],
  problem: ["calendar", "var(--gold)", "Read it"], session: ["calendar", "var(--gold)", ""], report: ["flag", "var(--gold)", "Read it"],
  tutors: ["user", "var(--sky)", "Review"], reps: ["shield", "var(--sky)", "Review"], schools: ["grad", "var(--sky)", "Review"],
  bounced: ["check", "var(--p)", "See it"], refund: ["check", "var(--p)", "See it"],
};
const NEWS = ["bounced", "refund"];
const PAYSTACK = "https://dashboard.paystack.com/#/";

export default function NeedsView({ list, now }: { list: Need[]; now: number }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [router]);

  async function act(body: Record<string, unknown>) {
    setBusy(true); setErr("");
    const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) { setErr(j?.error || "That didn't work. Check your connection and try again."); return; }
    setOpen(null);
    router.refresh();
  }
  const due = (n: Need) => { if (!n.due) return null; const h = Math.round((Date.parse(n.due) - now) / 3600000); return h < 0 ? "The time to answer has passed" : h < 24 ? "Answer today" : `Answer by ${whenText(n.due)}`; };

  const one = list.find((n) => n.id === open);
  if (one?.pay) {
    const p = one.pay, got = p.got === null ? null : p.currency && p.currency !== "NGN" ? `${(p.got / 100).toLocaleString()} ${p.currency}` : naira(p.got);
    const back = p.status === "refunded" ? (p.refund === "processed" ? "Sent back" : "On its way back") : p.refund === "starting" ? "Not sent yet" : null;
    return (
      <main className="pgf slim flex flex-col gap-3">
        <PageHead title="" right={<button className="ib" style={{ width: 44, height: 44 }} aria-label="Back to the list" onClick={() => { setOpen(null); setErr(""); }}><Icon name="close" size={20} sw={3} /></button>} />
        <h1 className="h1" style={{ fontSize: 26 }}>{one.title}</h1>
        {due(one) && <p className="sm b9" style={{ color: "var(--tail)" }}>{due(one)}</p>}
        <p className="sm b7" style={{ lineHeight: 1.45 }}>{one.body}</p>
        <div className="card nd-t">
          <p><span>Student</span><b>{p.name}</b></p>
          {got && <p><span>Arrived</span><b>{got}</b></p>}
          <p><span>Pass price</span><b>{naira(p.price)}</b></p>
          {p.used && <p><span>Used since paying</span><b>{p.used}</b></p>}
          {back && <p><span>Refund</span><b>{back}</b></p>}
          <p><span>Paystack reference</span><b className="xs" style={{ userSelect: "all", overflowWrap: "anywhere", textAlign: "right" }}>{p.reference}</b></p>
        </div>
        {err && <p className="sm b8" style={{ color: "var(--tail)" }}>{err}</p>}
        {one.kind === "refund_failed" && p.refund === "starting" && <button className="btn" disabled={busy} onClick={() => act({ kind: "refund_again", id: p.id })}>{busy ? "Trying..." : "Try the refund again"}</button>}
        {!NEWS.includes(one.kind) && <a className={`btn${one.kind === "refund_failed" && p.refund === "starting" ? " sec" : ""}`} href={PAYSTACK + (one.kind === "dispute" ? "disputes" : "transactions")} target="_blank" rel="noreferrer">{one.kind === "dispute" ? "Answer it on Paystack" : "Open Paystack"}</a>}
        {p.email && <a className="btn sec" href={`mailto:${p.email}?subject=${encodeURIComponent("Your PassPal payment")}`}>Email the student</a>}
        <button className="btn sec" disabled={busy} onClick={() => act({ kind: "alert", id: one.alert })}>{NEWS.includes(one.kind) ? "Got it" : "I've dealt with it"}</button>
      </main>
    );
  }

  const todo = list.filter((n) => !NEWS.includes(n.kind)), news = list.filter((n) => NEWS.includes(n.kind));
  const card = (n: Need, first: boolean) => {
    const [ic, col, btn] = LOOK[n.kind];
    return (
      <div key={n.id} className="card nd" style={{ ["--c" as string]: col, borderColor: first || n.kind === "dispute" ? col : undefined }}>
        <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: col, color: col === "var(--gold)" ? "var(--ink-on-gold)" : "var(--onc)" }}><Icon name={ic} size={19} sw={2.6} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="h3" style={{ fontSize: 16 }}>{n.title}</p>
          {due(n) && <p className="xs b9" style={{ color: "var(--tail)", marginTop: 3 }}>{due(n)}</p>}
          <p className="sm mu b7" style={{ marginTop: 3, lineHeight: 1.4, overflowWrap: "anywhere" }}>{n.body}</p>
          {!["tutors", "reps", "schools"].includes(n.kind) && <p className="xs mu b7" style={{ marginTop: 3 }}>{timeAgo(n.at)}</p>}
          <div className="flex gap-2 flex-wrap" style={{ marginTop: 10 }}>
            {n.kind === "session" ? <>
              <button className="btn sm2" style={{ width: "auto" }} disabled={busy} onClick={() => act({ kind: "session", id: n.bookingId, decision: "approve" })}>It happened</button>
              <button className="btn sec sm2" style={{ width: "auto" }} disabled={busy} onClick={() => act({ kind: "session", id: n.bookingId, decision: "reject" })}>It didn&apos;t</button>
            </> : n.href ? <Link href={n.href} className="btn sm2" style={{ width: "auto" }}>{btn}</Link>
              : <button className={`btn sm2${NEWS.includes(n.kind) ? " sec" : ""}`} style={{ width: "auto" }} onClick={() => { setErr(""); setOpen(n.id); scrollTo(0, 0); }}>{btn}</button>}
          </div>
        </div>
      </div>
    );
  };
  return (
    <main className="pgf slim flex flex-col gap-3">
      <PageHead title="Needs you" back="/me/settings/study" right={<Link href="/admin" className="chip" style={{ height: 40 }}>Admin</Link>} />
      {err && <p className="sm b8" style={{ color: "var(--tail)" }}>{err}</p>}
      {todo.length > 0 ? <><p className="sm mu b7" style={{ marginTop: -4 }}>Most urgent first</p>{todo.map((n, i) => card(n, i === 0))}</> : (
        <div className="flex flex-col items-center text-center" style={{ padding: "40px 0 20px" }}>
          <Kiki mood="celebrate" size={150} />
          <p className="h2" style={{ marginTop: 12 }}>Nothing needs you</p>
          <p className="mu b7" style={{ marginTop: 6 }}>You&apos;ll get a notification when something does.</p>
        </div>
      )}
      {news.length > 0 && <><p className="h3" style={{ marginTop: 10 }}>Already sorted out</p><p className="xs mu b7" style={{ marginTop: -6 }}>Just so you know. Nothing to do.</p>{news.map((n) => card(n, false))}</>}
    </main>
  );
}
