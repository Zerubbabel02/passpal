"use client";
import { useState } from "react";
import { BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import Medal from "@/components/Medal";
import NewBadges from "@/components/NewBadges";
import { BADGES, BADGE_KEYS, TIERS, nextUp, share, tiersEarned, type Badge } from "@/lib/badges";

const Bar = ({ b, style }: { b: Badge; style?: React.CSSProperties }) => <div className="bar thin" style={{ height: 8, ...style }}><i style={{ width: `${Math.round(share(b) * 100)}%` }} /></div>;
const count = (b: Badge) => (b.next === null ? BADGES[b.key].amount(b.have) : b.key === "essay" ? `Best ${b.have}% of ${b.next}%` : `${b.have.toLocaleString("en-NG")} of ${b.next.toLocaleString("en-NG")}`);

// Badges on Profile: the best four and the one that's closest, then "See all" for every badge. Tap one for its four tiers.
export default function Badges({ badges }: { badges: Badge[] }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Badge | null>(null);
  const sorted = [...badges].sort((a, b) => b.tier - a.tier || share(b) - share(a));
  const next = nextUp(badges), kind = open && BADGES[open.key];
  return (
    <div id="badges" style={{ marginTop: 18, scrollMarginTop: 16 }}>
      <NewBadges wait={600} profile />
      <div className="flex items-baseline justify-between">
        <h2 className="h2">Badges <span className="sm mu b8" style={{ marginLeft: 4 }}>{tiersEarned(badges)} of {BADGE_KEYS.length * TIERS.length}</span></h2>
        <button className="sm b9" style={{ color: "var(--p)" }} aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? "Show less" : "See all"}</button>
      </div>
      <div className={all ? "grid grid-cols-3" : "grid grid-cols-4"} style={{ marginTop: 10, gap: all ? "16px 10px" : 4 }}>
        {(all ? sorted : sorted.slice(0, 4)).map((b) => (
          <button key={b.key} className="flex flex-col items-center text-center" onClick={() => setOpen(b)}>
            <Medal k={b.key} tier={b.tier} size={all ? 68 : 60} />
            <span className="xs b9" style={{ marginTop: 6, color: b.tier ? "var(--text)" : "var(--faint)" }}>{BADGES[b.key].label}</span>
            <span className="xs b8" style={{ color: b.tier ? "var(--muted)" : "var(--faint)" }}>{b.tier ? TIERS[b.tier - 1] : "Not yet"}</span>
            {all && <><Bar b={b} style={{ width: "82%", marginTop: 6 }} /><span className="xs fa b8" style={{ marginTop: 3 }}>{count(b)}</span></>}
          </button>
        ))}
      </div>
      {!all && next && (
        <button className="card flat flex items-center gap-3 w-full text-left" style={{ marginTop: 12, padding: "10px 12px" }} onClick={() => setOpen(next)}>
          <Medal k={next.key} tier={next.tier + 1} size={40} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="sm b9" style={{ display: "block" }}>Next: {BADGES[next.key].label} {TIERS[next.tier]}</span>
            <Bar b={next} style={{ margin: "6px 0 4px" }} />
            <span className="xs mu b8" style={{ display: "block" }}>{BADGES[next.key].how(next.next!)} · {count(next)}</span>
          </span>
        </button>
      )}

      <BottomSheet open={!!open} onClose={() => setOpen(null)}>
        {open && kind && <>
          <div className="flex items-center gap-3">
            <Medal k={open.key} tier={open.tier} size={76} />
            <div><p className="h2">{kind.label}</p>
              <p className="sm mu b8" style={{ marginTop: 2 }}>{open.tier ? TIERS[open.tier - 1] : "Not earned yet"} · {open.key === "essay" ? `best so far: ${open.have}%` : `${kind.amount(open.have)} so far`}</p></div>
          </div>
          <div className="flex flex-col" style={{ marginTop: 14 }}>
            {kind.at.map((n, i) => { const got = open.tier > i; return (
              <div key={n} className="flex items-center gap-3" style={{ padding: "9px 0", borderTop: i ? "2px solid var(--cb)" : undefined }}>
                <Medal k={open.key} tier={got ? i + 1 : 0} size={42} />
                <div style={{ flex: 1 }}><p className="sm b9">{TIERS[i]}</p><p className="xs mu b8">{kind.how(n)}</p></div>
                {got ? <Icon name="check" size={20} sw={3} style={{ color: "var(--ok)" }} /> : i === open.tier && open.key !== "essay" ? <span className="tag y">{(n - open.have).toLocaleString("en-NG")} to go</span> : null}
              </div>
            ); })}
          </div>
          <button className="btn sec" style={{ marginTop: 14 }} onClick={() => setOpen(null)}>Close</button>
        </>}
      </BottomSheet>
    </div>
  );
}
