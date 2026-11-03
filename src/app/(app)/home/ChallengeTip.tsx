"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/Kiki";
import { Icon } from "@/components/Icon";

type Ch = { id: string; i_am: string; other_name: string; other_avatar: string | null; status: string; my_done: boolean; expires_at: string; title: string | null };

// "Ben challenged you!" on Home while a challenge is waiting for your turn.
// `check` changes when someone comes back to the app, so a challenge sent while they were away shows too.
export default function ChallengeTip({ check = 0 }: { check?: number }) {
  const [waiting, setWaiting] = useState<Ch[]>([]);
  useEffect(() => {
    createClient().rpc("my_challenges").then(({ data, error }) => {
      if (!error) setWaiting(((data as Ch[] | null) ?? []).filter((c) => c.status === "open" && !c.my_done && c.i_am === "opponent"));
    });
  }, [check]);
  if (!waiting.length) return null;
  const c = waiting[0];
  const h = Math.max(0, (new Date(c.expires_at).getTime() - Date.now()) / 3600000);
  return (
    <Link href={`/challenge/${c.id}`} className="card hm-nt" style={{ ["--c" as string]: "var(--grape)" }}>
      <Avatar url={c.other_avatar} name={c.other_name} size={36} bg="var(--grape)" />
      <span className="hm-nt-t">
        <span className="h3">{c.other_name} challenged you!{waiting.length > 1 ? ` (+${waiting.length - 1} more)` : ""}</span>
        <span className="xs mu b7">{c.title ? `${c.title} · ` : ""}{h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.floor(h)}h`} left to play</span>
      </span>
      <span className="btn grape"><Icon name="bolt" size={13} />Play</span>
    </Link>
  );
}
