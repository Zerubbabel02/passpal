"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import type { Badge } from "@/lib/badges";

// Badge row with "See all". Locked badges are grey and say how to earn them.
export default function Badges({ badges }: { badges: Badge[] }) {
  const [all, setAll] = useState(false);
  const sorted = [...badges].sort((a, b) => Number(b.earned) - Number(a.earned));
  const shown = all ? sorted : sorted.slice(0, 4);
  return (
    <div style={{ marginTop: 18 }}>
      <div className="flex items-baseline justify-between">
        <h2 className="h2">Badges</h2>
        <button className="sm b9" style={{ color: "var(--p)" }} onClick={() => setAll((a) => !a)}>{all ? "Show less" : "See all"}</button>
      </div>
      <div className={all ? "grid grid-cols-3 gap-3" : "flex justify-between"} style={{ marginTop: 10 }}>
        {shown.map((b) => (
          <div key={b.key} className="flex flex-col items-center text-center" style={{ width: all ? "auto" : 74 }} title={b.earned ? b.label : b.hint}>
            <div className="av" style={{ width: 54, height: 54, background: b.earned ? b.color : "var(--track)", color: b.earned ? "#fff" : "var(--faint)",
              boxShadow: b.earned ? "inset 0 -4px 0 rgba(0,0,0,.15)" : undefined }}>
              <Icon name={b.earned ? b.icon : "lock"} size={24} sw={2.6} />
            </div>
            <p className="xs b9" style={{ marginTop: 6, color: b.earned ? "var(--text)" : "var(--faint)" }}>{b.label}</p>
            {all && !b.earned && <p className="xs fa" style={{ fontSize: 10.5, marginTop: 2 }}>{b.hint}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
