"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/Kiki";
import { Icon } from "@/components/Icon";

type Ch = { id: string; i_am: string; other_name: string; other_avatar: string | null; status: string; my_done: boolean; expires_at: string; title: string | null };

// "Ben challenged you!" on Home while a challenge is waiting for your turn.
export default function ChallengeTip() {
  const [waiting, setWaiting] = useState<Ch[]>([]);
  useEffect(() => {
    createClient().rpc("my_challenges").then(({ data }) =>
      setWaiting(((data as Ch[] | null) ?? []).filter((c) => c.status === "open" && !c.my_done && c.i_am === "opponent")));
  }, []);
  if (!waiting.length) return null;
  const c = waiting[0];
  const h = Math.max(0, (new Date(c.expires_at).getTime() - Date.now()) / 3600000);
  return (
    <Link href={`/challenge/${c.id}`} className="card flex items-center gap-3 pop" style={{ marginTop: 14, padding: "12px 14px",
      background: "linear-gradient(135deg, color-mix(in srgb, var(--grape) 20%, var(--card)), var(--card) 75%)", borderColor: "color-mix(in srgb, var(--grape) 50%, var(--cb))" }}>
      <Avatar url={c.other_avatar} name={c.other_name} size={44} bg="var(--grape)" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p className="h3" style={{ fontSize: 15.5 }}>{c.other_name} challenged you!{waiting.length > 1 ? ` (+${waiting.length - 1} more)` : ""}</p>
        <p className="xs mu b7">{c.title ? `${c.title} · ` : ""}{h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.floor(h)}h`} left to play</p>
      </div>
      <span className="btn grape sm2" style={{ width: "auto", padding: "0 14px", marginBottom: 4 }}><Icon name="bolt" size={16} />Play</span>
    </Link>
  );
}
