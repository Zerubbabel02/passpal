import "server-only";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { FILES, LIMITS, graceEnds, type Plan, type PlanKind } from "@/lib/premium";
import type { ChatAttachment, FileText } from "@/lib/chat";

// Server only: who can see payments, who is Premium, and the Free and Premium limits.
// - PAYMENTS_ON=1 turns payments AND the limits on for everyone.
// - PAYMENTS_TESTERS (user ids, separated by commas) gets the whole experience while it's off.
// Everyone else sees no change at all: planOf() returns null, and null means "no plans, no limits".

export const paystackKey = () => process.env.PAYSTACK_SECRET_KEY || "";
export type PayMode = "test" | "live";
export const payMode = (): PayMode => (paystackKey().startsWith("sk_live_") ? "live" : "test");

export function paymentsOpen(userId: string) {
  if (process.env.PAYMENTS_ON === "1") return true;
  return (process.env.PAYMENTS_TESTERS || "").toLowerCase().split(/[\s,]+/).includes(userId.toLowerCase());
}

// When this student's Premium ends (null = Free). The date can be up to 48 hours ago: that's the grace period, when
// everything Premium still works. Test and live are kept apart, so a test pass counts for nothing
// once the live key is in use. Throws if the database can't be read.
export async function premiumUntil(userId: string): Promise<string | null> {
  const db = adminClient();
  if (!db) throw new Error("no server key");
  const { data, error } = await db.from("premium").select("until").eq("user_id", userId).eq("mode", payMode()).maybeSingle();
  if (error) throw new Error(error.message);
  return data && Date.parse(graceEnds(data.until)) > Date.now() ? (data.until as string) : null;
}

// null = payments aren't open to this student, so nothing is limited. If the check itself fails, the student gets
// the benefit of the doubt, so someone who paid is never blocked by our own fault.
export async function planOf(userId: string): Promise<Plan | null> {
  if (!paymentsOpen(userId)) return null;
  try { return (await premiumUntil(userId)) ? "premium" : "free"; }
  catch (e) { console.error("premium check failed:", (e as Error).message); return "premium"; }
}

const WHAT: Record<PlanKind, [string, string]> = {
  chat: ["Kiki message", "Kiki messages"], web: ["Kiki web search", "Kiki web searches"], quiz: ["quiz from your notes", "quizzes from your notes"],
  topic: ["topic quiz", "topic quizzes"], challenge: ["buddy challenge", "buddy challenges"], essay: ["essay question", "essay questions"],
};
export function overText(plan: Plan, kind: PlanKind) {
  const { n, per } = LIMITS[plan][kind];
  const used = `You've used ${per === "day" ? "today's" : "this week's"} ${n === 1 ? WHAT[kind][0] : `${n} ${WHAT[kind][1]}`}.`;
  const back = per === "day" ? "tomorrow" : "on Monday";
  return plan === "free" ? `${used} Go Premium, or come back ${back}.` : `${used} You'll get more ${back}.`;
}

// Takes one use of a limit. `over` is the message to show when none are left; `undo` gives the use back, for when
// the AI fails and the student got nothing.
// If the counter breaks, messages, quizzes and essays carry on, but the web (Kiki's most expensive tool) waits.
export type Use = { over: string | null; undo: () => Promise<void> };
const nothing = async () => {};
export async function takeUse(userId: string, kind: PlanKind, plan: Plan | null): Promise<Use> {
  if (!plan) return { over: null, undo: nothing };
  const { n, per } = LIMITS[plan][kind], db = adminClient();
  const { data, error } = db
    ? await db.rpc("take_plan_use", { p_user: userId, p_kind: `plan:${kind}`, p_limit: n, p_weekly: per === "week" })
    : { data: null, error: { message: "no server key" } };
  if (error) {
    console.error("plan limit check failed:", kind, error.message);
    return { over: kind === "web" ? "Web search isn't available right now." : null, undo: nothing };
  }
  if (!data) return { over: overText(plan, kind), undo: nothing };
  let given = false;
  return { over: null, undo: async () => {
    if (given) return;
    given = true;
    const { error: e } = await db!.rpc("give_back_plan_use", { p_user: userId, p_kind: `plan:${kind}`, p_day: data });
    if (e) console.error("giving a use back failed:", kind, e.message);
  } };
}

// Free: 2 files a message, each up to about 30 pages. Premium: 5, any size Kiki can read.
export function filesProblem(plan: Plan | null, attachments: ChatAttachment[], texts: FileText[]): string | null {
  if (!plan) return null;
  const f = FILES[plan];
  if (attachments.length > f.perMessage) return `On Free, Kiki reads ${f.perMessage} files per message. Remove some, or go Premium to send ${FILES.premium.perMessage}.`;
  const big = attachments.find((a, i) => (f.pages && (a.pages ?? 0) > f.pages) || (f.pics && (a.pics?.length ?? 0) > f.pics)
    || (f.chars && texts.filter((t) => t.at === i).reduce((s, t) => s + t.text.length, 0) > f.chars));
  return big ? `"${big.name}" is too big for Free, which reads files up to about ${f.pages} pages. Go Premium for big handouts.` : null;
}

// The same limit for notes a quiz, essay or challenge is made from: Free reads about 30 pages at a time. A longer
// handout can still be used on Free, a few parts at a time.
export const textProblem = (plan: Plan | null, text: string) => (plan && FILES[plan].chars && text.length > FILES[plan].chars!
  ? `That's more than Free reads at once (about ${FILES[plan].pages} pages). Pick fewer parts, or go Premium to use the whole handout.` : null);

// A limit answer: `premium: true` tells the screen to show the Go Premium card.
export const overPlan = (error: string, plan: Plan | null) => NextResponse.json({ error, premium: plan === "free" }, { status: 429 });
