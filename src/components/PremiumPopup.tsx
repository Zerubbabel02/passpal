"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { PASSES, isPassId, naira, premiumDate, type PremiumNotice } from "@/lib/premium";

// One-time Premium messages inside the app: a receipt (for a payment that arrived while they were away), "ends soon"
// with Renew, and "has ended". So they reach students with phone notifications off too. Only mounted when payments
// are open to this student; the Go Premium page shows all this itself, so nothing pops up there.
export default function PremiumPopup() {
  const here = usePathname() === "/me/premium";
  const [n, setN] = useState<PremiumNotice | null>(null);

  useEffect(() => {
    if (here) return;
    const check = () => fetch("/api/premium").then((r) => r.json()).then((j) => { if (j.notice) setN(j.notice); }).catch(() => {});
    check();
    const back = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [here]);

  function close() {
    if (!n) return;
    fetch("/api/premium", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "seen", key: n.key }), keepalive: true }).catch(() => {});
    setN(null);
  }

  const pass = n && isPassId(n.pass) ? PASSES[n.pass].name : "Premium";
  return (
    <BottomSheet open={!!n && !here} onClose={close}>
      {n && <>
        <div className="flex items-center gap-2"><Icon name="star" size={22} style={{ color: "var(--gold-d)" }} />
          <p className="h2">{n.kind === "receipt" ? "You're Premium now" : n.kind === "ending" ? "Your Premium ends soon" : "Your Premium has ended"}</p></div>
        {n.kind === "receipt" ? (
          <div className="card flat" style={{ marginTop: 12, padding: 12, borderColor: "var(--p)", background: "var(--pt)" }}>
            <p className="sm b8">{pass}: {naira(n.kobo ?? 0)} paid</p>
            <p className="sm mu b7">Premium until {premiumDate(n.until)}. Your receipt is in Profile, under PassPal Premium.</p>
          </div>
        ) : (
          <p className="sm mu b7" style={{ marginTop: 10, lineHeight: 1.45 }}>{n.kind === "ending"
            ? `It runs until ${premiumDate(n.until)}. Renew now and the new days go on top.`
            : "You're back on Free. Your chats, library, XP and streaks are all still here."}</p>
        )}
        <div className="flex gap-2" style={{ marginTop: 18 }}>
          {n.kind !== "receipt" && <Link href="/me/premium" className="btn" onClick={close}>Renew</Link>}
          <button className={`btn${n.kind === "receipt" ? "" : " sec"}`} onClick={close}>Got it</button>
        </div>
      </>}
    </BottomSheet>
  );
}
