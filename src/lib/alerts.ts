import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pushTo } from "@/lib/push";

export type AlertKind = "dispute" | "refund_failed" | "payment" | "bounced" | "refund" | "session";
type Alert = { key: string; kind: AlertKind; title: string; body: string; payment_id?: string | null; booking_id?: string | null; due_at?: string | null };
// The table or function isn't in the database yet (SQL 034 and 035 not run): not a reason to lose anything else.
export const notThere = (e: { code?: string } | null | undefined) => !!e && ["42P01", "42883", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? "");

// Puts something on the admin's "Needs you" page and tells their phone, once per key.
// Throws if the database couldn't save it, so a Paystack message is sent again rather than lost.
export async function raiseAlert(db: SupabaseClient, a: Alert) {
  const { data, error } = await db.from("admin_alerts").upsert(a, { onConflict: "key", ignoreDuplicates: true }).select("id");
  if (error && !notThere(error)) throw new Error(`saving an alert: ${error.message}`);
  if (error) console.error("NEEDS THE ADMIN:", a.key, a.title);
  if (!error && !data?.length) return false; // already on the list
  const { data: admins } = await db.from("admins").select("user_id");
  await pushTo((admins ?? []).map((x) => x.user_id as string), { kind: "admin", url: "/admin/needs", tag: `needs-${a.kind}`, title: a.title, body: a.body.slice(0, 160) }, { ttl: 2 * 86400, urgency: a.kind === "bounced" ? "normal" : "high" }).catch(() => 0);
  return true;
}
export async function closeAlert(db: SupabaseClient, key: string) {
  await db.from("admin_alerts").update({ closed_at: new Date().toISOString() }).eq("key", key).is("closed_at", null);
}
