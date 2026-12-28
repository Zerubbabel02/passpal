"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/Sheet";
import Confetti from "@/components/Confetti";
import Medal from "@/components/Medal";
import { BADGES, TIERS, type Badge } from "@/lib/badges";

// Celebrates badges the student hasn't been told about, once, in one sheet however many there are. Placed where badges
// are earned: quiz results, challenge results and Profile. `wait` lets them see their score first.
export default function NewBadges({ wait = 1400, profile }: { wait?: number; profile?: boolean }) {
  const [list, setList] = useState<Badge[]>([]);
  useEffect(() => {
    let off = false;
    const t = setTimeout(() => fetch("/api/badges").then((r) => r.json()).then((j) => {
      if (off || !j.fresh?.length || document.querySelector(".sheet")) return; // another message is open: next time
      setList(j.fresh);
      fetch("/api/badges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seen: j.fresh }), keepalive: true }).catch(() => {});
    }).catch(() => {}), wait);
    return () => { off = true; clearTimeout(t); };
  }, [wait]);

  const close = () => setList([]);
  const one = list.length === 1 ? list[0] : null;
  return (
    <BottomSheet open={list.length > 0} onClose={close} style={{ textAlign: "center" }}>
      {list.length > 0 && <Confetti />}
      {one ? (
        <div className="flex flex-col items-center" style={{ position: "relative" }}>
          <span className="pop"><Medal k={one.key} tier={one.tier} size={128} /></span>
          <p className="h2" style={{ marginTop: 12 }}>{one.tier === 1 ? "New badge!" : `You reached ${TIERS[one.tier - 1]}!`}</p>
          <p className="b8" style={{ marginTop: 4 }}>{BADGES[one.key].label} · {TIERS[one.tier - 1]}</p>
          <p className="sm mu b7" style={{ marginTop: 6, lineHeight: 1.45 }}>{one.next === null ? "That's the highest there is. Kiki is so proud of you." : `Next is ${TIERS[one.tier]}: ${BADGES[one.key].how(one.next).toLowerCase().replace("xp", "XP").replace("passpal", "PassPal")}.`}</p>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          <p className="h2">You&apos;ve earned {list.length} badges!</p>
          <p className="sm mu b7" style={{ marginTop: 4 }}>From what you&apos;ve already done in PassPal.</p>
          <div className="grid grid-cols-3" style={{ gap: "14px 8px", marginTop: 16 }}>
            {list.map((b) => (
              <div key={b.key} className="flex flex-col items-center"><span className="pop"><Medal k={b.key} tier={b.tier} size={66} /></span>
                <p className="xs b9" style={{ marginTop: 5 }}>{BADGES[b.key].label}</p><p className="xs mu b8">{TIERS[b.tier - 1]}</p></div>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2" style={{ marginTop: 20, position: "relative" }}>
        <button className="btn" onClick={close}>Nice!</button>
        {!profile && <Link href="/me#badges" className="btn sec" onClick={close}>See my badges</Link>}
      </div>
    </BottomSheet>
  );
}
