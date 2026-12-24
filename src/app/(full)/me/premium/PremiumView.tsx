"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHead } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { PASSES, PASS_IDS, PLAN_LINES, isPassId, naira, premiumDate, type PassId } from "@/lib/premium";

export type Paid = { reference: string; pass: string; amount: number; channel: string | null; paid_at: string; premium_until: string | null };
const CHANNEL: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD", bank: "Bank" };

type Check = "checking" | "paid" | "pending" | "unfinished" | "failed" | "review" | "error";
const SAY: Record<Check, [string, string]> = {
  checking: ["Checking your payment", "This takes a few seconds. Please stay on this page."],
  paid: ["Payment received", ""],
  pending: ["Your payment isn't confirmed yet", "Bank transfers can take a few minutes. Premium switches on by itself when it arrives, even if you close PassPal."],
  unfinished: ["You didn't finish paying", "Premium isn't on. If you did send a transfer, give it a few minutes and check again."],
  failed: ["That payment didn't go through", "Premium isn't on. You can try again below."],
  review: ["We need to look at this payment", "What Paystack received doesn't match the pass, so Premium isn't on yet. Email hello@passpal.ng and we'll sort it out."],
  error: ["We couldn't check that payment", ""],
};

const post = (body: object) => fetch("/api/premium", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);

// The Go Premium page: where Premium stands, the three passes, Pay (Paystack's own page opens), what each plan gets,
// and receipts. Coming back from Paystack (?reference=...) it asks our server how the payment went; the address
// keeps the reference until it's paid, so refreshing the page checks again.
export default function PremiumView({ until: startUntil, paid, test }: { until: string | null; paid: Paid[]; test: boolean }) {
  const router = useRouter();
  const [until, setUntil] = useState(startUntil);
  const [pick, setPick] = useState<PassId>("month");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [state, setState] = useState<Check | null>(null);
  const [why, setWhy] = useState("");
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
  return (
    <main className="pgf flex flex-col gap-4" style={{ paddingBottom: 30 }}>
      <PageHead title="PassPal Premium" back="/me" />

      {test && (
        <div className="card flat sm" style={{ padding: "10px 14px", background: "color-mix(in srgb, var(--sky) 12%, var(--card))" }}>
          <b>Test mode.</b> Only testers see this page, and no real money moves.
        </div>
      )}

      {state && (
        <div className="card flex items-center gap-3" role="status" style={{ padding: 14, borderColor: good ? "var(--p)" : bad ? "var(--tail)" : "var(--gold)" }}>
          <Icon name={good ? "check" : bad ? "close" : "clock"} size={24} sw={3} style={{ color: good ? "var(--p)" : bad ? "var(--tail)" : "var(--gold-d)", flex: "none" }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="h3">{SAY[state][0]}</p>
            <p className="sm mu b8">{good ? `Premium until ${until ? premiumDate(until) : "your new end date"}.` : why || SAY[state][1]}</p>
            {(state === "pending" || state === "unfinished" || state === "error") && (
              <button className="btn sec sm2" style={{ width: "auto", padding: "0 16px", marginTop: 10 }} onClick={check}>Check again</button>
            )}
          </div>
        </div>
      )}

      <div className="card flex items-center gap-3" style={{ padding: 14, background: until ? "color-mix(in srgb, var(--gold) 22%, var(--card))" : undefined }}>
        <Kiki mood={until ? "celebrate" : "happy"} size={72} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="h3">{until ? `Premium until ${premiumDate(until)}` : "You're on Free"}</p>
          <p className="sm mu b8">{until ? "Buy again any time: the new days go on top." : "Go Premium for more Kiki, bigger quizzes and big handouts."}</p>
        </div>
      </div>

      <div>
        <p className="h3" style={{ marginBottom: 10 }}>{until ? "Add more days" : "Pick a pass"}</p>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Passes">
          {PASS_IDS.map((id) => {
            const x = PASSES[id], on = id === pick;
            return (
              <button key={id} role="radio" aria-checked={on} onClick={() => setPick(id)} className="card flex items-center gap-3"
                style={{ padding: "12px 14px", textAlign: "left", borderColor: on ? "var(--p)" : undefined, background: on ? "var(--pt)" : undefined }}>
                <span className="av" style={{ width: 24, height: 24, flex: "none", border: `3px solid ${on ? "var(--p)" : "var(--cb)"}`, background: on ? "var(--p)" : "transparent", color: "var(--onp)" }}>
                  {on && <Icon name="check" size={13} sw={3.2} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="b8" style={{ display: "block" }}>{x.name}</span>
                  <span className="xs mu b8">{x.note}</span>
                </span>
                <span className="f" style={{ fontSize: 20, fontWeight: 700 }}>{naira(x.kobo)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        {err && <p className="sm b8" role="alert" style={{ color: "var(--tail)", marginBottom: 8 }}>{err}</p>}
        <button className="btn" onClick={pay} disabled={busy || state === "checking"}>{busy ? "Opening Paystack..." : `Pay ${naira(PASSES[pick].kobo)}`}</button>
        <p className="xs mu b8" style={{ marginTop: 12, lineHeight: 1.5 }}>
          Pay by card, bank transfer or USSD on Paystack&apos;s secure page. PassPal never sees your card. You pay once: nothing renews by itself.
          When it ends you go back to Free, and your chats, library, XP and streaks all stay.
        </p>
      </div>

      <div>
        <p className="h3" style={{ marginBottom: 10 }}>What you get</p>
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="grid xs mu b8" style={{ gridTemplateColumns: COLS, gap: 8, padding: "10px 14px", background: "var(--track)" }}>
            <span /><span>Free</span><span style={{ color: "var(--p)" }}>Premium</span>
          </div>
          {PLAN_LINES.map(([what, free, prem]) => (
            <div key={what} className="grid sm" style={{ gridTemplateColumns: COLS, gap: 8, padding: "10px 14px", borderTop: "2px solid var(--cb)" }}>
              <span className="b8">{what}</span><span className="mu">{free}</span><span className="b8">{prem}</span>
            </div>
          ))}
        </div>
        <p className="xs mu b8" style={{ marginTop: 8, lineHeight: 1.5 }}>Always free: both libraries, the Reader, the study timer, streaks, study buddies, leaderboards and tutors. Days reset at midnight and weeks on Monday, Nigerian time.</p>
      </div>

      {paid.length > 0 && (
        <div>
          <p className="h3" style={{ marginBottom: 10 }}>Your receipts</p>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            {paid.map((x, i) => (
              <div key={x.reference} className="flex items-center gap-3" style={{ padding: "12px 14px", borderTop: i ? "2px solid var(--cb)" : undefined }}>
                <Icon name="check" size={18} sw={2.8} style={{ color: "var(--p)", flex: "none" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="b8">{isPassId(x.pass) ? PASSES[x.pass].name : "Premium"}</p>
                  <p className="xs mu b8">Paid {premiumDate(x.paid_at)}{x.channel ? ` · ${CHANNEL[x.channel] ?? x.channel.replace(/_/g, " ")}` : ""}{x.premium_until ? ` · until ${premiumDate(x.premium_until)}` : ""}</p>
                  <p className="xs fa" style={{ overflowWrap: "anywhere" }}>{x.reference}</p>
                </div>
                <span className="b8">{naira(x.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
const COLS = "minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr)";
