"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHead } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import ReceiptSheet from "@/components/ReceiptSheet";
import { PASSES, PASS_IDS, PLAN_LINES, canBuy, graceEnds, isPassId, naira, paidWith, premiumDate, premiumTime, backText, renewFrom, type PassId } from "@/lib/premium";

export type Paid = { reference: string; pass: string; amount: number; channel: string | null; paid_at: string; premium_until: string | null };

type Check = "checking" | "paid" | "pending" | "unfinished" | "failed" | "review" | "refunded" | "error";
const SAY: Record<Check, [string, string]> = {
  checking: ["Checking your payment", "This takes a few seconds. Please stay on this page."],
  paid: ["Payment received", ""],
  pending: ["Your payment isn't confirmed yet", "Bank transfers can take a few minutes. Premium switches on by itself when it arrives, even if you close PassPal."],
  unfinished: ["You didn't finish paying", "Premium isn't on. If you did send a transfer, give it a few minutes and check again."],
  failed: ["That payment didn't go through", "Premium isn't on. You can try again below."],
  review: ["We need to look at this payment", "What Paystack received doesn't match the pass, so Premium isn't on yet. Email hello@passpal.ng and we'll sort it out."],
  refunded: ["Your money is on its way back", ""],
  error: ["We couldn't check that payment", ""],
};

const post = (body: object) => fetch("/api/premium", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);

const DAY = 86_400_000;
const passName = (x: string) => (isPassId(x) ? PASSES[x].name : "Premium");
const FEW = 3; // receipts shown before "Show more"
const FREE_ALWAYS = ["Both libraries", "Reader", "Study timer", "Streaks", "Study buddies", "Leaderboards", "Tutors"];

// The Go Premium page: where Premium stands, the three passes, Pay (Paystack's own page opens), what each plan gets,
// and receipts. While Premium is on, the passes only come back on its last day (canBuy; the server checks it too). Coming back from Paystack (?reference=...) it asks our server how the payment went; the address
// keeps the reference until it's paid, so refreshing the page checks again.
export default function PremiumView({ now, name, until: startUntil, paid, test }: { now: number; name: string; until: string | null; paid: Paid[]; test: boolean }) {
  const router = useRouter();
  const [until, setUntil] = useState(startUntil);
  const [pick, setPick] = useState<PassId>("month");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [state, setState] = useState<Check | null>(null);
  const [why, setWhy] = useState("");
  const [open, setOpen] = useState<string | null>(null); // the receipt being looked at
  const [all, setAll] = useState(false);
  const ref = useRef("");
  const run = useRef(0);

  async function check() {
    const me = ++run.current;
    setState("checking"); setWhy("");
    let last: Check = "pending";
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise((ok) => setTimeout(ok, 2500));
      const r = await post({ action: "verify", reference: ref.current });
      if (me !== run.current) return;
      if (r?.error) { setWhy(r.error); setState("error"); return; }
      if (r?.status === "unknown") { setWhy("We couldn't find that payment on your account."); setState("error"); return; }
      if (r?.status === "paid") {
        if (r.until) setUntil(r.until);
        setState("paid");
        history.replaceState(null, "", "/me/premium");
        router.refresh();
        return;
      }
      if (r?.status === "refunded") { setWhy(backText(r.price, r.got)); history.replaceState(null, "", "/me/premium"); }
      last = r?.status ?? "pending";
      if (last !== "pending") break;
    }
    setState(last);
  }

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    ref.current = q.get("reference") || q.get("trxref") || "";
    if (ref.current) check();
    // Phone back from Paystack can bring this page back frozen on "Opening Paystack...".
    const shown = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", shown);
    return () => { run.current++; window.removeEventListener("pageshow", shown); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function pay() {
    setBusy(true); setErr("");
    const r = await post({ action: "checkout", pass: pick });
    if (r?.url) { location.href = r.url; return; } // Paystack's page; it sends the student back here
    setErr(r?.error || "Couldn't reach PassPal. Check your connection and try again.");
    setBusy(false);
  }

  const good = state === "paid", bad = state === "failed" || state === "review" || state === "error" || state === "unfinished";
  const buying = canBuy(until, now);
  const left = until ? Math.max(1, Math.ceil((Date.parse(until) - now) / DAY)) : 0;
  const grace = !!until && Date.parse(until) <= now, today = !!until && premiumDate(until) === premiumDate(new Date(now).toISOString());
  const ends = new Date(Math.max(now, until ? Date.parse(until) : 0) + PASSES[pick].days * DAY).toISOString();
  const seen = paid.find((x) => x.reference === open);
  return (
    <main className="pgf pm" style={{ paddingBottom: 30 }}>
      <PageHead title="PassPal Premium" back="/me" right={test ? <span className="tag s">Test mode</span> : undefined} />

      {state && (
        <div className="card flex items-center gap-3" role="status" style={{ padding: 14, marginBottom: 16, borderColor: good ? "var(--p)" : bad ? "var(--tail)" : "var(--gold)" }}>
          <Icon name={good ? "check" : bad ? "close" : "clock"} size={24} sw={3} style={{ color: good ? "var(--p)" : bad ? "var(--tail)" : "var(--gold-t)", flex: "none" }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="h3">{SAY[state][0]}</p>
            <p className="sm mu b8">{good ? `Premium until ${until ? premiumDate(until) : "your new end date"}.` : why || SAY[state][1]}</p>
            {(state === "pending" || state === "unfinished" || state === "error") && (
              <button className="btn sec sm2" style={{ width: "auto", padding: "0 16px", marginTop: 10 }} onClick={check}>Check again</button>
            )}
          </div>
          {good && paid.some((x) => x.reference === ref.current) && (
            <button className="btn sm2" style={{ width: "auto", padding: "0 14px", flex: "none" }} onClick={() => setOpen(ref.current)}>See receipt</button>
          )}
        </div>
      )}

      <div className="pm-grid">
        <div className="pm-col">
          {until ? (
            <section className="pm-top gold">
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="pm-kick"><Icon name="star" size={15} sw={3} />Premium</p>
                <p className="pm-big">{grace ? "Time to renew" : today ? "Ends today" : `${left} ${left === 1 ? "day" : "days"} left`}</p>
                <p className="b8 pm-name">{name}</p>
                <p className="sm b8" style={{ lineHeight: 1.4 }}>{grace ? `Your pass ended on ${premiumDate(until)}. Premium stays on until ${premiumTime(graceEnds(until))}.` : `Until ${premiumDate(until)}`}</p>
              </div>
              <Kiki mood="celebrate" cap size={132} />
            </section>
          ) : (
            <section className="pm-top">
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="pm-kick"><Icon name="star" size={15} sw={3} />Go Premium</p>
                <p className="pm-big">Study more with <span>Premium</span></p>
                <p className="sm b8" style={{ opacity: .85, lineHeight: 1.45 }}>More Kiki, quizzes of up to 100 questions, and big handouts read whole.</p>
              </div>
              <Kiki mood="happy" cap size={132} />
            </section>
          )}

          {buying ? (
            <section>
              <h2 className="h3">{until ? "Renew your pass" : "Pick a pass"}</h2>
              <div className="pm-passes" role="radiogroup" aria-label="Passes">
                {PASS_IDS.map((id) => {
                  const x = PASSES[id], on = id === pick;
                  return (
                    <button key={id} role="radio" aria-checked={on} onClick={() => setPick(id)} className={`card pm-pass${on ? " on" : ""}`}>
                      {id === "semester" && <span className="pm-best">Best value</span>}
                      <span className="pm-dot">{on && <Icon name="check" size={12} sw={3.6} />}</span>
                      <span className="b8 sm">{x.name.replace(" pass", "")}</span>
                      <span className="f pm-price">{naira(x.kobo)}</span>
                      <span className="b8 xs">{x.days} days</span>
                      <span className="xs mu b8">{naira(Math.round(x.kobo / x.days / 100) * 100)} a day</span>
                    </button>
                  );
                })}
              </div>
              <p className="sm b8" style={{ margin: "14px 0 10px", textAlign: "center" }}>{PASSES[pick].name}: Premium until {premiumDate(ends)}</p>
              {err && <p className="sm b8" role="alert" style={{ color: "var(--tail)", marginBottom: 8 }}>{err}</p>}
              <button className="btn" onClick={pay} disabled={busy || state === "checking"}>{busy ? "Opening Paystack..." : <><Icon name="lock" size={18} sw={2.8} />Pay {naira(PASSES[pick].kobo)}</>}</button>
              <p className="xs mu b8" style={{ marginTop: 10, lineHeight: 1.5, textAlign: "center" }}>
                Card, bank transfer or USSD on Paystack&apos;s secure page. Send the exact amount: anything else goes back to you, minus Paystack&apos;s fee, and Premium stays off. You pay once and nothing renews by itself. <a href="/refunds" style={{ color: "var(--p)" }}>Refund policy</a>
              </p>
            </section>
          ) : until && (
            <section className="card flat flex items-center gap-3" style={{ padding: 14 }}>
              <Icon name="calendar" size={24} sw={2.4} style={{ color: "var(--p)", flex: "none" }} />
              <div style={{ minWidth: 0 }}>
                <p className="b8">You can renew on {premiumDate(renewFrom(until))}</p>
                <p className="sm mu b7" style={{ lineHeight: 1.4 }}>That&apos;s the day your pass ends. Premium then stays on for 48 more hours, so you have time.</p>
              </div>
            </section>
          )}

          {paid.length > 0 && (
            <section>
              <h2 className="h3">Your receipts</h2>
              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                {(all ? paid : paid.slice(0, FEW)).map((x, i) => (
                  <button key={x.reference} className="lrow" onClick={() => setOpen(x.reference)} style={{ borderTop: i ? "2px solid var(--cb)" : undefined }}>
                    <span className={`pm-chit ${x.pass}`}><Icon name="check" size={18} sw={3.2} /></span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="b8" style={{ display: "block" }}>{passName(x.pass)}</span>
                      <span className="xs mu b8">{premiumDate(x.paid_at)} · {paidWith(x.channel)}</span>
                    </span>
                    <span className="b8">{naira(x.amount)}</span>
                    <Icon name="chev" size={18} sw={3} style={{ color: "var(--faint)", flex: "none" }} />
                  </button>
                ))}
                {paid.length > FEW && (
                  <button className="b8 sm pm-more" aria-expanded={all} onClick={() => setAll(!all)}>
                    {all ? "Show less" : `Show ${paid.length - FEW} more`}<Icon name={all ? "chevu" : "chevd"} size={16} sw={3} />
                  </button>
                )}
              </div>
              <p className="xs mu b8" style={{ marginTop: 8 }}>Tap a receipt to see, share or download it.</p>
            </section>
          )}
        </div>

        <div className="pm-col">
          <section>
            <h2 className="h3">Free and Premium side by side</h2>
            <div className="card pm-table" role="table">
              <div className="pm-row head" role="row">
                <span role="columnheader" /><span role="columnheader" className="mu">Free</span>
                <span role="columnheader" className="prem">Premium</span>
              </div>
              {PLAN_LINES.map(([what, free, prem, x]) => (
                <div key={what} className="pm-row" role="row">
                  <span role="cell" className="b8">{what}</span><span role="cell" className="mu b7">{free}</span>
                  <span role="cell" className="prem b8"><span>{prem}</span>{x && <i>{x}</i>}</span>
                </div>
              ))}
            </div>
            <p className="xs mu b8" style={{ marginTop: 8, lineHeight: 1.5 }}>Days reset at midnight and weeks on Monday, Nigerian time.</p>
          </section>
          <section>
            <h2 className="h3">Free for everyone, always</h2>
            <div className="flex flex-wrap gap-2">{FREE_ALWAYS.map((x) => <span key={x} className="tag g" style={{ height: 28, fontSize: 12.5 }}><Icon name="check" size={13} sw={3.4} />{x}</span>)}</div>
            <p className="xs mu b8" style={{ marginTop: 10, lineHeight: 1.5 }}>When a pass ends, Premium stays on for 48 more hours. Then you go back to Free, and your chats, library, XP and streaks all stay.</p>
          </section>
        </div>
      </div>

      <ReceiptSheet onClose={() => setOpen(null)} receipt={seen ? { reference: seen.reference, pass: seen.pass, passName: passName(seen.pass), days: isPassId(seen.pass) ? PASSES[seen.pass].days : 0, amount: naira(seen.amount), name,
        paid: premiumDate(seen.paid_at), how: paidWith(seen.channel), until: seen.premium_until ? premiumDate(seen.premium_until) : "", test } : null} />
    </main>
  );
}
