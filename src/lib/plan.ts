import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { FILES, LIMITS, MAX_QUESTIONS, type Plan, type PlanKind } from "@/lib/premium";
import type { ChatAttachment } from "@/lib/chat";

// Server only: who may pay, who is Premium, and the Free/Premium allowances.
// Two switches, both off until stage 5 (going live), like DAILY_ROOMS_ON for video calls:
// - PAYMENTS_ON=1 shows Go Premium to every student. Before that only admins see it (to try it in test mode).
// - FREE_LIMITS_ON=1 turns on the Free and Premium limits. Off, nothing is counted or cut.

export const paystackKey = () => process.env.PAYSTACK_SECRET_KEY || "";
export const paystackLive = () => paystackKey().startsWith("sk_live_");
export const limitsOn = () => process.env.FREE_LIMITS_ON === "1";

export async function canPay(sb: SupabaseClient) {
  if (!paystackKey()) return false;
  if (process.env.PAYMENTS_ON === "1") return true;
  const { data } = await sb.rpc("is_admin");
  return data === true;
}

// When this student's Premium ends, or null if they're on Free.
export async function premiumUntil(userId: string): Promise<string | null> {
  const db = adminClient();
  if (!db) return null;
  const { data } = await db.from("premium").select("until").eq("user_id", userId).maybeSingle();
  return data && new Date(data.until).getTime() > Date.now() ? (data.until as string) : null;
}
export const planOf = async (userId: string): Promise<Plan> => ((await premiumUntil(userId)) ? "premium" : "free");

const WHAT: Record<PlanKind, [string, string]> = {
  chat: ["Kiki message", "Kiki messages"], web: ["web search", "web searches"], quiz: ["quiz", "quizzes"],
  topic: ["topic quiz", "topic quizzes"], challenge: ["buddy challenge", "buddy challenges"], essay: ["essay", "essays"],
};
const per = (days: number) => (days === 1 ? "a day" : "a week");

export function overText(plan: Plan, kind: PlanKind) {
  const [n, days] = LIMITS[plan][kind];
  const used = `${days === 1 ? "today's" : "this week's"} ${n} ${WHAT[kind][n === 1 ? 0 : 1]}`;
  const back = days === 1 ? "tomorrow" : "in a few days";
  if (plan === "premium") return `You've used ${used}. More ${back}.`;
  const [pn, pd] = LIMITS.premium[kind];
  return `You've used ${used} on Free. Go Premium (on your Profile) for ${pn} ${per(pd)}, or come back ${back}.`;
}

// Takes one use of an allowance: null means go ahead, otherwise it's the message to show. With the limits off it
// allows everything and counts nothing; if the counter itself fails, the student carries on (like quota.ts).
export async function planCheck(userId: string, kind: PlanKind, plan?: Plan): Promise<string | null> {
  if (!limitsOn()) return null;
  const db = adminClient();
  if (!db) return null;
  const p = plan ?? (await planOf(userId));
  const [n, days] = LIMITS[p][kind];
  const { data, error } = await db.rpc("take_plan_quota", { p_user: userId, p_kind: `plan:${kind}`, p_limit: n, p_days: days });
  if (error) { console.error("plan check failed:", error.message); return null; }
  return data === true ? null : overText(p, kind);
}

// How many are left, without taking one. Infinity while the limits are off.
export async function planLeft(userId: string, kind: PlanKind, plan: Plan) {
  if (!limitsOn()) return Infinity;
  const db = adminClient();
  if (!db) return Infinity;
  const [n, days] = LIMITS[plan][kind];
  const { data, error } = await db.rpc("plan_quota_used", { p_user: userId, p_kind: `plan:${kind}`, p_days: days });
  return error ? Infinity : n - Number(data ?? 0);
}

// The most questions a quiz or challenge may have on this student's plan (no change while the limits are off).
export async function maxQuestions(userId: string, plan?: Plan) {
  if (!limitsOn()) return Infinity;
  return MAX_QUESTIONS[plan ?? (await planOf(userId))];
}

// Free: 2 files per message, each up to 30 pages (or slides, or pictures). Premium: 5, any size Kiki can read.
export function filesProblem(plan: Plan, attachments: ChatAttachment[]): string | null {
  const f = FILES[plan];
  if (attachments.length > f.perMessage)
    return plan === "free" ? `On Free, Kiki reads ${f.perMessage} files per message. Remove some, or Go Premium (on your Profile) for 5.` : null;
  const big = f.pages ? attachments.find((a) => Math.max(a.pages ?? 0, a.pics?.length ?? 0) > f.pages!) : undefined;
  return big ? `"${big.name}" is over ${f.pages} pages. On Free, Kiki reads files up to ${f.pages} pages. Go Premium (on your Profile) for big handouts.` : null;
}

// A limit answer the app can recognise (premium: true), for a Go Premium button later.
export const overPlan = (error: string) => NextResponse.json({ error, premium: true }, { status: 429 });
