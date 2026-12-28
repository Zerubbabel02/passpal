import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { payMode } from "@/lib/plan";
import { usedText, type UsedRow } from "@/lib/needs";

const PAGE = 30;
const SHOW: Record<string, string[]> = { all: ["paid", "review", "refunded"], paid: ["paid"], review: ["review"], refunded: ["refunded"], open: ["pending", "failed"] };
export type MoneyRow = { id: string; name: string; email: string | null; pass: string; amount: number; status: string; note: string | null; got: number | null; currency: string | null; refund: string | null;
  reference: string; channel: string | null; at: string; until: string | null; used: string | null };
export type Money = { mode: "test" | "live"; totals: { today: number; month: number; total: number; to_review: number; refunded: number }; rows: MoneyRow[]; more: boolean };

// The Money tab on /admin: totals, and payments with search. Admins only. Test and live are never mixed: it shows
// whichever Paystack key is in use.
export async function GET(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { data: isAdmin } = await supabase.rpc("is_admin");
  const db = isAdmin ? adminClient() : null;
  if (!db) return fail("Admins only.", 403);
  const at = new URL(request.url).searchParams, mode = payMode();
  const show = SHOW[at.get("show") ?? ""] ?? SHOW.all, from = Math.max(0, Math.min(5000, Number(at.get("from")) || 0));
  const find = (at.get("q") ?? "").replace(/[^\p{L}\p{N}@._ '-]/gu, "").trim().slice(0, 60);

  let list = db.from("payments").select("id,user_id,reference,pass,amount,status,review_note,got_amount,got_currency,refund_status,channel,paid_at,premium_until,created_at").eq("mode", mode).in("status", show);
  if (find) {
    const like = `"%${find.replace(/_/g, "\\\\_")}%"`;
    const { data: who, error } = await db.from("profiles").select("id").or(`full_name.ilike.${like},display_name.ilike.${like},email.ilike.${like}`).limit(100);
    if (error) return fail("Couldn't search. Try again.", 502);
    const ids = (who ?? []).map((x) => x.id as string);
    list = list.or(`reference.ilike.${like}${ids.length ? `,user_id.in.(${ids.join(",")})` : ""}`);
  }
  const [sums, pays] = await Promise.all([db.rpc("money_totals", { p_mode: mode }).single<Record<string, number>>(), list.order("created_at", { ascending: false }).range(from, from + PAGE)]);
  if (sums.error || pays.error) { console.error("money page:", sums.error?.message ?? pays.error?.message); return fail("Couldn't load the payments. Try again.", 502); }
  const rows = pays.data.slice(0, PAGE), ids = rows.map((p) => p.id as string), t = sums.data;
  const [{ data: people }, { data: used }] = rows.length ? await Promise.all([
    db.from("profiles").select("id,full_name,display_name,email").in("id", [...new Set(rows.map((p) => p.user_id).filter(Boolean))]),
    db.rpc("used_since_paying", { p_ids: ids }),
  ]) : [{ data: [] }, { data: [] }];
  return NextResponse.json({
    mode, more: pays.data.length > PAGE,
    totals: { today: Number(t.today), month: Number(t.month), total: Number(t.total), to_review: Number(t.to_review), refunded: Number(t.refunded) },
    rows: rows.map((p) => {
      const who = (people ?? []).find((x) => x.id === p.user_id);
      return { id: p.id, name: who ? who.full_name || who.display_name || "Student" : "Deleted account", email: who?.email ?? null, pass: p.pass, amount: p.amount, status: p.status, note: p.review_note,
        got: p.got_amount, currency: p.got_currency, refund: p.refund_status, reference: p.reference, channel: p.channel, at: p.paid_at ?? p.created_at, until: p.premium_until,
        used: usedText(((used ?? []) as UsedRow[]).find((x) => x.payment_id === p.id)) };
    }),
  } satisfies Money);
}
