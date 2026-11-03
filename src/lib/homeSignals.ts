import type { SupabaseClient } from "@supabase/supabase-js";

export type HomeSignals = { asks: number; unread: number; pending: number };

// What Home's two boxes depend on: students waiting for this tutor, tutor chats with unread messages, and
// buddy requests. The page uses it on the server, and HomeView asks again from the phone. Returns null if any
// answer failed (a weak signal), so the phone keeps what's on screen rather than showing a wrong box.
export async function homeSignals(sb: SupabaseClient, userId: string): Promise<HomeSignals | null> {
  const [asks, chats, pend] = await Promise.all([
    sb.from("bookings").select("id", { count: "exact", head: true }).eq("tutor_id", userId).eq("status", "requested"),
    sb.rpc("my_chats"),
    sb.from("friendships").select("id", { count: "exact", head: true }).eq("addressee", userId).eq("status", "pending"),
  ]);
  if (asks.error || chats.error || pend.error) return null;
  return {
    asks: asks.count ?? 0,
    unread: ((chats.data ?? []) as { unread: number }[]).filter((c) => c.unread > 0).length,
    pending: pend.count ?? 0,
  };
}
