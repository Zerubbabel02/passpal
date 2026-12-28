"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { BottomSheet } from "@/components/Sheet";
import { PASSES, isPassId, naira, paidWith, premiumDate, premiumTime } from "@/lib/premium";
import type { Money, MoneyRow } from "@/app/api/admin/money/route";

const SHOW: [string, string][] = [["all", "All"], ["paid", "Paid"], ["review", "Needs a look"], ["refunded", "Refunded"], ["open", "Not finished"]];
const state = (p: MoneyRow): [string, string] => p.status === "paid" ? ["Paid", "g"] : p.status === "refunded" ? [p.refund === "processed" ? "Refunded" : p.refund === "failed" || p.refund === "needs-attention" ? "Refund stuck" : "Refund on its way", "y"]
  : p.status === "review" ? ["Needs a look", "r"] : [p.status === "failed" ? "Failed" : "Not finished", ""];
const passName = (id: string) => (isPassId(id) ? PASSES[id].name : id);
type Why = "mistake" | "fault";

// Money: what came in, who paid, whether they've used anything since, and refunds. The server does the checking.
export default function MoneyTab() {
  const [d, setD] = useState<Money | null>(null);
  const [show, setShow] = useState("all");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [pay, setPay] = useState<MoneyRow | null>(null);
  const [why, setWhy] = useState<Why | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const latest = useRef(0);

  const load = useCallback(async (from = 0) => {
    const mine = ++latest.current;
    setLoading(true); setErr("");
    const r = await fetch(`/api/admin/money?show=${show}&from=${from}&q=${encodeURIComponent(q.trim())}`).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (mine !== latest.current) return;
    setLoading(false);
    if (!r?.ok || !j) { setErr(j?.error || "Couldn't load the payments. Check your connection."); return; }
    setD((old) => (from && old ? { ...j, rows: [...old.rows, ...j.rows.filter((x: MoneyRow) => !old.rows.some((o) => o.id === x.id))] } : j));
  }, [show, q]);
  useEffect(() => { const t = setTimeout(() => load(), q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  const open = (p: MoneyRow | null) => { setPay(p); setWhy(null); setDone(""); setErr(""); };
  async function refund() {
    if (!pay || !why) return;
    setBusy(true); setErr("");
    const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "refund", id: pay.id, why }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(j?.error || "No answer came back. Check this payment again before you retry."); return; }
    setDone(j.fee ? `${naira(j.back)} is on its way to ${pay.name}. Paystack keeps its ${naira(j.fee)} fee.` : `${naira(j.back)} is on its way to ${pay.name}.`);
    load();
  }

  const t = d?.totals;
  return (
    <>
      {d?.mode === "test" && <p className="xs b8 card flat" style={{ padding: "10px 12px" }}>Test mode: this is pretend money.</p>}
      <div className="card mny" aria-busy={!t}>
        {([["Today", t?.today], ["This month", t?.month], ["Altogether", t?.total]] as const).map(([l, n]) => <p key={l}><span className="xs mu b8">{l}</span><b className="f">{n === undefined ? "..." : naira(n)}</b></p>)}
      </div>
      <p className="xs mu b7" style={{ marginTop: -8 }}>What students paid, before Paystack&apos;s fees. Refunded money isn&apos;t counted{t?.refunded ? ` (${naira(t.refunded)} of passes refunded)` : ""}.</p>
      <div className="relative">
        <Icon name="search" size={18} sw={2.8} className="mu" style={{ position: "absolute", left: 14, top: 16 }} />
        <input className="inp" style={{ paddingLeft: 42 }} type="search" placeholder="Name, email or receipt" aria-label="Search payments" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="flex gap-2 flex-wrap">
        {SHOW.map(([k, l]) => <button key={k} className={`chip${show === k ? " on" : ""}`} onClick={() => setShow(k)}>{l}{k === "review" && t?.to_review ? ` (${t.to_review})` : ""}</button>)}
      </div>
      {err && !pay && <p className="sm b8" role="alert" style={{ color: "var(--tail)" }}>{err}</p>}
      {!d && loading && <p className="sm mu b7">Loading...</p>}
      {d && !d.rows.length && !loading && <p className="sm mu b7">{q ? "No payment matches that." : "Nothing here yet."}</p>}
      {d && d.rows.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "hidden", opacity: loading ? 0.6 : 1 }}>
          {d.rows.map((p) => {
            const [s, c] = state(p);
            return (
              <button key={p.id} className="mny-r" onClick={() => open(p)}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="h3" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                  <span className="xs mu b7" style={{ display: "block" }}>{passName(p.pass)} · {premiumDate(p.at)}</span>
                  {p.used && <span className="xs mu b7" style={{ display: "block" }}>Used since paying: {p.used}</span>}
                </span>
                <span style={{ textAlign: "right", flex: "none" }}><b className="f" style={{ display: "block", fontSize: 17 }}>{naira(p.amount)}</b><span className={`tag ${c}`} style={{ marginTop: 4 }}>{s}</span></span>
              </button>
            );
          })}
        </div>
      )}
      {d?.more && <button className="btn sec" disabled={loading} onClick={() => load(d.rows.length)}>{loading ? "Loading..." : "Show more"}</button>}

      <BottomSheet open={!!pay} onClose={busy ? undefined : () => open(null)}>
        {pay && <>
          <div className="flex items-center justify-between gap-3">
            <p className="h2">{done ? "Refund sent" : why ? "Are you sure?" : pay.name}</p>
            <button className="fa" style={{ width: 44, height: 44, display: "grid", placeItems: "center", margin: "-6px -8px -6px 0" }} aria-label="Close" disabled={busy} onClick={() => open(null)}><Icon name="close" size={20} sw={3} /></button>
          </div>
          {done ? <>
            <p className="sm b7" style={{ margin: "10px 0 14px", lineHeight: 1.5 }}>{done} It usually takes 3 to 10 working days. That pass is switched off, and they&apos;ve been told in the app.</p>
            <button className="btn" onClick={() => open(null)}>Done</button>
          </> : why ? <>
            <p className="sm b7" style={{ margin: "10px 0 0", lineHeight: 1.5 }}>{why === "fault" ? <>{pay.name} gets back the full <b>{naira(pay.amount)}</b>. PassPal loses Paystack&apos;s fee.</> : <>{pay.name} gets back {naira(pay.amount)} <b>minus Paystack&apos;s fee</b>.</>} This pass is switched off at once. You can&apos;t undo it.</p>
            {why === "mistake" && pay.used !== "Nothing" && <p className="sm b8" style={{ color: "var(--tail)", marginTop: 10, lineHeight: 1.45 }}>{pay.used && pay.used !== "Not sure" ? `They've used ${pay.used} since paying, so your refund policy says no.` : "PassPal can't tell if they've used it. Check before you refund."}</p>}
            {err && <p className="sm b8" role="alert" style={{ color: "var(--tail)", marginTop: 10 }}>{err}</p>}
            <div className="flex gap-2" style={{ marginTop: 14 }}>
              <button className="btn sec" disabled={busy} onClick={() => { setWhy(null); setErr(""); }}>Go back</button>
              <button className="btn tail" disabled={busy} onClick={refund}>{busy ? "Sending..." : "Yes, refund"}</button>
            </div>
          </> : <>
            <div className="nd-t" style={{ padding: "6px 0 0" }}>
              <p><span>Pass</span><b>{passName(pay.pass)}, {naira(pay.amount)}</b></p>
              {pay.got !== null && <p><span>Arrived</span><b>{!pay.currency || pay.currency === "NGN" ? naira(pay.got) : `${pay.got / 100} ${pay.currency}`}</b></p>}
              <p><span>Status</span><b>{state(pay)[0]}</b></p>
              <p><span>{pay.status === "pending" || pay.status === "failed" ? "Started" : "Paid"}</span><b>{premiumTime(pay.at)}</b></p>
              {pay.channel && <p><span>How</span><b>{paidWith(pay.channel)}</b></p>}
              {pay.status === "paid" && pay.until && <p><span>Premium until</span><b>{premiumDate(pay.until)}</b></p>}
              {pay.used && <p><span>Used since paying</span><b style={{ textAlign: "right" }}>{pay.used}</b></p>}
              {pay.note && <p><span>Note</span><b className="xs" style={{ textAlign: "right" }}>{pay.note}</b></p>}
              {pay.email && <p><span>Email</span><a className="b8 xs" style={{ color: "var(--p)", overflowWrap: "anywhere", textAlign: "right" }} href={`mailto:${pay.email}?subject=${encodeURIComponent("Your PassPal payment")}`}>{pay.email}</a></p>}
              <p><span>Reference</span><b className="xs" style={{ userSelect: "all", overflowWrap: "anywhere", textAlign: "right" }}>{pay.reference}</b></p>
            </div>
            {pay.status === "paid" && <>
              <p className="h3" style={{ marginTop: 14 }}>Refund it</p>
              <button className="btn sec" style={{ marginTop: 8 }} onClick={() => setWhy("mistake")}>They bought it by mistake</button>
              <p className="xs mu b7" style={{ margin: "5px 0 10px" }}>They get it back minus Paystack&apos;s fee.</p>
              <button className="btn sec" onClick={() => setWhy("fault")}>It wasn&apos;t their fault</button>
              <p className="xs mu b7" style={{ marginTop: 5 }}>Charged twice, or Premium never came on. They get all of it back.</p>
            </>}
          </>}
        </>}
      </BottomSheet>
    </>
  );
}
