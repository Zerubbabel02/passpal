"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHead } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { PASSES, PASS_IDS, PLAN_LINES, isPassId, naira, premiumDate, type PassId } from "@/lib/premium";

export type Paid = { reference: string; pass: string | null; amount: number; channel: string | null; paid_at: string; premium_until: string | null; live: boolean };
const CHANNEL: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD", bank: "Bank" };

// The Go Premium page: where Premium stands, the three passes, Pay (Paystack's own page opens), what Free and
// Premium get, and receipts. Coming back from Paystack, it checks the payment (?reference=...) and says how it went.
export default function PremiumView({ until: startUntil, paid, test }: { until: string | null; paid: Paid[]; test: boolean }) {
  const router = useRouter();
  const [until, setUntil] = useState(startUntil);
  const [pick, setPick] = useState<PassId>("month");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  // Back from Paystack: the address carries ?reference=... (and trxref). Check it, a few times if Paystack is slow.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const reference = q.get("reference") || q.get("trxref");
    if (!reference) return;
    history.replaceState(null, "", "/me/premium");
    setNote({ ok: true, text: "Checking your payment with Paystack..." });
    let stop = false;
    (async () => {
      for (let i = 0; i < 5 && !stop; i++) {
        const r = await fetch("/api/premium", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify", reference }) })
          .then((x) => x.json()).catch(() => null);
        if (r?.status === "paid") {
          if (r.until) setUntil(r.until);
          setNote({ ok: true, text: `Payment received. You're Premium until ${r.until ? premiumDate(r.until) : "your new end date"}.` });
          router.refresh();
          return;
        }
        if (r?.status === "failed") { setNote({ ok: false, text: "That payment didn't go through, so nothing was charged. You can try again." }); return; }
        if (r?.error) { setNote({ ok: false, text: r.error }); return; }
        await new Promise((ok) => setTimeout(ok, 3000));
      }
      if (!stop) setNote({ ok: true, text: "Paystack hasn't confirmed it yet. If you paid, Premium switches on by itself within a few minutes; you'll get a notification." });
    })();
    return () => { stop = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function pay() {
    setBusy(true); setNote(null);
    const r = await fetch("/api/premium", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "checkout", pass: pick }) })
      .then((x) => x.json()).catch(() => null);
    if (r?.url) { location.href = r.url; return; } // Paystack's page; it sends the student back here
    setNote({ ok: false, text: r?.error || "Couldn't reach PassPal. Check your connection and try again." });
    setBusy(false);
  }

  const p = PASSES[pick];
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="PassPal Premium" back="/me" />

      {test && (
        <div className="card flat sm" style={{ padding: "10px 14px", background: "color-mix(in srgb, var(--sky) 12%, var(--card))" }}>
          <b>Test mode.</b> Only admins see this page, and no real money moves. Pay with Paystack&apos;s test card: 4084 0840 8408 4081, any future date, CVV 408, then PIN 0000 and OTP 123456 if asked.
        </div>
      )}

      <div className="card flex items-center gap-3" style={{ padding: 14, background: until ? "color-mix(in srgb, var(--gold) 22%, var(--card))" : undefined }}>
        <Kiki mood={until ? "celebrate" : "happy"} size={72} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {until ? (<>
            <p className="h3">You&apos;re Premium</p>
            <p className="sm mu b8">Until {premiumDate(until)}. Paying again adds the days on top.</p>
          </>) : (<>
            <p className="h3">You&apos;re on Free</p>
            <p className="sm mu b8">Go Premium for more Kiki, the live web, and full CBT practice.</p>
          </>)}
        </div>
      </div>

      {note && <p className="sm b8" role="status" style={{ color: note.ok ? "var(--p)" : "var(--tail)" }}>{note.text}</p>}

      <div>
        <p className="h3" style={{ marginBottom: 10 }}>{until ? "Add more Premium" : "Pick a pass"}</p>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Passes">
          {PASS_IDS.map((id) => {
            const x = PASSES[id], on = id === pick;
            return (
              <button key={id} role="radio" aria-checked={on} onClick={() => setPick(id)} className="card flex items-center gap-3"
                style={{ padding: "12px 14px", textAlign: "left", cursor: "pointer", borderColor: on ? "var(--p)" : undefined, background: on ? "color-mix(in srgb, var(--p) 8%, var(--card))" : undefined }}>
                <span className="av" style={{ width: 24, height: 24, flex: "none", border: `3px solid ${on ? "var(--p)" : "var(--line)"}`, background: on ? "var(--p)" : "transparent", color: "var(--onp)" }}>
                  {on && <Icon name="check" size={13} sw={3.2} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="b8" style={{ display: "flex", alignItems: "center", gap: 8 }}>{x.name}{id === "semester" && <span className="tag y">Best value</span>}</span>
                  <span className="xs mu b8">{x.note}</span>
                </span>
                <span className="f" style={{ fontSize: 20, fontWeight: 700 }}>{naira(x.naira)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <button className="btn" onClick={pay} disabled={busy}>{busy ? "Opening Paystack..." : `Pay ${naira(p.naira)}`}</button>
        <p className="xs mu b8" style={{ marginTop: 6 }}>
          Card, bank transfer or USSD on Paystack&apos;s secure page; PassPal never sees your card. You pay once: nothing renews by itself.
          When the pass ends you go back to Free, and your chats, library, XP and streaks all stay.
        </p>
      </div>

      <div>
        <p className="h3" style={{ marginBottom: 10 }}>Free and Premium</p>
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="grid xs mu b8" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr)", gap: 8, padding: "10px 14px", background: "var(--bg)" }}>
            <span /><span>Free</span><span style={{ color: "var(--gold-d)" }}>Premium</span>
          </div>
          {PLAN_LINES.map(([what, free, prem]) => (
            <div key={what} className="grid sm" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr)", gap: 8, padding: "10px 14px", borderTop: "1px solid var(--line)" }}>
              <span className="b8">{what}</span><span className="mu">{free}</span><span className="b8">{prem}</span>
            </div>
          ))}
        </div>
        <p className="xs mu b8" style={{ marginTop: 6 }}>Always free: both libraries, the Reader, study buddies, leaderboards, tutors and video calls. Limits reset at midnight, Nigerian time.</p>
      </div>

      {paid.length > 0 && (
        <div>
          <p className="h3" style={{ marginBottom: 10 }}>Your payments</p>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            {paid.map((x, i) => (
              <div key={x.reference} className="flex items-center gap-3" style={{ padding: "12px 14px", borderTop: i ? "1px solid var(--line)" : undefined }}>
                <Icon name="check" size={18} sw={2.8} style={{ color: "var(--p)", flex: "none" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="b8">{isPassId(x.pass) ? PASSES[x.pass].name : "Premium"}{!x.live && <span className="xs mu"> · test</span>}</p>
                  <p className="xs mu b8">Paid {premiumDate(x.paid_at)}{x.channel ? ` · ${CHANNEL[x.channel] ?? x.channel}` : ""}{x.premium_until ? ` · Premium to ${premiumDate(x.premium_until)}` : ""}</p>
                </div>
                <span className="b8">{naira(x.amount / 100)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
