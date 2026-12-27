import type { SupabaseClient } from "@supabase/supabase-js";

import { sessionOver } from "@/lib/sessions";

// ended = sessions whose time is over and nobody has said how they went; the first one's id opens it.
export type HomeSignals = { asks: number; unread: number; pending: number; ended?: string[] };

// What Home's two boxes depend on: students waiting for this tutor, tutor chats with unread messages, and
// buddy requests. The page uses it on the server, and HomeView asks again from the phone. Returns null if any
// answer failed (a weak signal), so the phone keeps what's on screen rather than showing a wrong box.
export async function homeSignals(sb: SupabaseClient, userId: string): Promise<HomeSignals | null> {
  const [asks, chats, pend, late] = await Promise.all([
    sb.from("bookings").select("id", { count: "exact", head: true }).eq("tutor_id", userId).eq("status", "requested"),
    sb.rpc("my_chats"),
    sb.from("friendships").select("id", { count: "exact", head: true }).eq("addressee", userId).eq("status", "pending"),
    // Left out quietly until SQL 035 has run.
    sb.from("bookings").select("id,status,student_id,starts_at,minutes,ask_from,student_answer,tutor_answer").eq("status", "accepted").or(`student_id.eq.${userId},tutor_id.eq.${userId}`)
      .lt("starts_at", new Date().toISOString()).gt("starts_at", new Date(Date.now() - 30 * 86400000).toISOString()).order("starts_at", { ascending: false }).limit(20),
  ]);
  if (asks.error || chats.error || pend.error) return null;
  return {
    asks: asks.count ?? 0,
    unread: ((chats.data ?? []) as { unread: number }[]).filter((c) => c.unread > 0).length,
    pending: pend.count ?? 0,
    ended: (late.data ?? []).filter((b) => sessionOver(b) && !(b.ask_from && Date.parse(b.ask_from) > Date.now()) && (b.student_id === userId ? b.student_answer : b.tutor_answer) !== "problem").map((b) => b.id as string),
  };
}
