import "server-only";
import { adminClient } from "@/lib/supabase/admin";

// Per student, per Nigerian day, for anything that costs money each time (migration 027). Set far above what an
// honest student does, so only a script hammering a route ever meets them.
const DAILY = { chat: 300, quiz: 60, essay: 60, read: 400, form: 20, room: 20, pay: 30, paycheck: 300 } as const;

export const OVER_LIMIT = "You've reached today's limit for this. Try again tomorrow.";

// Counts one use and says whether it's allowed. If the counter itself has a problem, the student carries on.
export async function withinLimit(userId: string, kind: keyof typeof DAILY) {
  const db = adminClient();
  if (!db) return true;
  const { data, error } = await db.rpc("take_quota", { p_user: userId, p_kind: kind, p_limit: DAILY[kind] });
  if (error) { console.error("quota check failed:", error.message); return true; }
  return data === true;
}
