"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { channel, liveAuth, type Invite } from "@/lib/live";
import { BottomSheet } from "./Sheet";
import { Kiki } from "./Kiki";

// Runs while a student is signed in: shows them as "online now" to their buddies, and pops up
// live challenge invites ("Ben wants a live challenge!").
export default function LiveInvites({ userId }: { userId: string }) {
  const router = useRouter();
  const path = usePathname();
  const [invite, setInvite] = useState<Invite | null>(null);

  useEffect(() => {
    const sb = createClient();
    let ch: ReturnType<typeof channel> | null = null;
    let stopped = false;
    liveAuth(sb).then(async () => {
      if (stopped) return;
      const old = sb.getChannels().find((c) => c.topic === `realtime:user:${userId}`);
      if (old) await sb.removeChannel(old);
      if (stopped) return;
      ch = channel(sb, `user:${userId}`, userId);
      // Any buddy can post to this channel, so an invite is only a hint: the challenge itself is looked up,
      // and the name and title shown come from the server, never from the message.
      ch.on("broadcast", { event: "invite" }, async ({ payload }) => {
        const cid = (payload as { challengeId?: unknown } | null)?.challengeId;
        if (typeof cid !== "string" || !/^[0-9a-f-]{36}$/i.test(cid)) return;
        const { data } = await sb.rpc("challenge_get", { p_id: cid });
        const g = data as { i_am?: string; status?: string; title?: string | null; me?: { done?: boolean }; them?: { id?: string; name?: string } } | null;
        if (!g || g.i_am !== "opponent" || g.status !== "open" || g.me?.done) return;
        setInvite({ challengeId: cid, fromId: g.them?.id ?? "", fromName: g.them?.name || "A buddy", title: g.title || "" });
      });
      ch.subscribe((status) => { if (status === "SUBSCRIBED") ch?.track({ at: Date.now() }); });
    });
    return () => { stopped = true; if (ch) sb.removeChannel(ch); };
  }, [userId]);

  const open = !!invite && !path.startsWith(`/challenge/${invite.challengeId}`);
  return (
    <BottomSheet open={open} onClose={() => setInvite(null)}>
      <div className="flex items-center gap-3">
        <Kiki mood="cheer" size={86} />
        <div style={{ flex: 1 }}>
          <p className="h2">{invite?.fromName} challenges you!</p>
          <p className="xs mu b7" style={{ marginTop: 4 }}>{invite?.title ? `"${invite.title}" · ` : ""}Live head-to-head, right now.</p>
        </div>
      </div>
      <div className="flex gap-3" style={{ marginTop: 16 }}>
        <button className="btn sec" onClick={() => setInvite(null)}>Later</button>
        <button className="btn" onClick={() => { const id = invite!.challengeId; setInvite(null); router.push(`/challenge/${id}?live=1`); }}>Play live</button>
      </div>
      <p className="xs mu text-center" style={{ marginTop: 6 }}>Later works too: you have 12 hours to play it from Study buddies.</p>
    </BottomSheet>
  );
}
