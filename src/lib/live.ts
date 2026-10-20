"use client";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

// Live features over Supabase Realtime, on private channels that only you and your buddies may join
// (see migration 006):
//   "user:<id>"      that student's "online now" status, and where live challenge invites are sent
//   "challenge:<id>" live progress while two buddies race through a challenge

export type Invite = { challengeId: string; fromId: string; fromName: string; title: string };

let authed: Promise<void> | null = null;
// Private channels need the student's login token on the live connection.
export function liveAuth(sb: SupabaseClient) {
  authed ||= sb.realtime.setAuth().catch(() => { authed = null; });
  return authed;
}

export function channel(sb: SupabaseClient, topic: string, presenceKey?: string): RealtimeChannel {
  return sb.channel(topic, { config: { private: true, broadcast: { self: false }, ...(presenceKey ? { presence: { key: presenceKey } } : {}) } });
}

// Sends a live challenge invite to a buddy's channel. If this page is already watching that buddy (for the
// green "online" dot) the open channel is reused; otherwise the invite goes straight to the server without
// joining. (Asking to join a channel that's already open would never finish.)
export async function sendInvite(sb: SupabaseClient, toId: string, invite: Invite) {
  await liveAuth(sb);
  const topic = `user:${toId}`;
  const existing = sb.getChannels().find((c) => c.topic === `realtime:${topic}`);
  if (existing?.state === "joined") return (await existing.send({ type: "broadcast", event: "invite", payload: invite })) === "ok";
  // Still joining (or not open at all): send over the web instead, and only close a channel we opened here.
  const ch = existing ?? channel(sb, topic);
  try {
    const r = await ch.httpSend("invite", invite);
    return (r as { success?: boolean } | undefined)?.success !== false;
  } catch {
    return false;
  } finally {
    if (!existing) sb.removeChannel(ch);
  }
}

// Watches which buddies are online right now. Returns a function that stops watching.
// A channel left over from a page that just closed is cleared first: supabase.channel() would hand that same
// already-joined channel back, and adding listeners to it throws.
export function watchOnline(sb: SupabaseClient, ids: string[], onChange: (online: Set<string>) => void) {
  const online = new Set<string>();
  const chans: RealtimeChannel[] = [];
  let stopped = false;
  liveAuth(sb).then(async () => {
    for (const id of ids.slice(0, 25)) {
      if (stopped) return;
      try {
        const old = sb.getChannels().find((c) => c.topic === `realtime:user:${id}`);
        if (old) await sb.removeChannel(old);
        if (stopped) return;
        const ch = channel(sb, `user:${id}`);
        ch.on("presence", { event: "sync" }, () => {
          const here = Object.keys(ch.presenceState()).includes(id);
          if (here) online.add(id); else online.delete(id);
          onChange(new Set(online));
        });
        ch.subscribe();
        chans.push(ch);
      } catch {
        // One buddy's dot failing must not hide everyone else's.
      }
    }
  });
  return () => { stopped = true; chans.forEach((c) => sb.removeChannel(c)); };
}
