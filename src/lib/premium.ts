// Premium passes, prices and limits: the one place to change them. A pass is a one-time Paystack payment that adds
// days of Premium, like buying airtime (not a Paystack subscription). The pages read this to show prices, but only
// the server decides what is charged (/api/premium): the phone just says which pass.

export type PassId = "exam" | "month" | "semester";
export const PASSES: Record<PassId, { name: string; days: number; kobo: number; note: string }> = {
  exam: { name: "Exam pass", days: 14, kobo: 120_000, note: "14 days, for exam season" },
  month: { name: "Monthly", days: 30, kobo: 200_000, note: "30 days" },
  semester: { name: "Semester pass", days: 120, kobo: 700_000, note: "120 days, about one semester" },
};
export const PASS_IDS = Object.keys(PASSES) as PassId[];
export const isPassId = (v: unknown): v is PassId => typeof v === "string" && Object.hasOwn(PASSES, v);

export type Plan = "free" | "premium";
export type PlanKind = "chat" | "web" | "quiz" | "topic" | "challenge" | "essay";

// How many, per Nigerian day or per week (weeks start on Monday). The server checks them (lib/plan.ts).
export type Allowance = { n: number; per: "day" | "week" };
export const LIMITS: Record<Plan, Record<PlanKind, Allowance>> = {
  free: { chat: { n: 15, per: "day" }, web: { n: 2, per: "week" }, quiz: { n: 3, per: "day" }, topic: { n: 2, per: "week" }, challenge: { n: 2, per: "day" }, essay: { n: 1, per: "day" } },
  premium: { chat: { n: 60, per: "day" }, web: { n: 5, per: "day" }, quiz: { n: 10, per: "day" }, topic: { n: 2, per: "day" }, challenge: { n: 5, per: "day" }, essay: { n: 5, per: "day" } },
};

// The most questions in one quiz or challenge. NO_PLAN is what everyone has while payments are off.
export type MostQuestions = { objective: number; theory: number; challenge: number };
export const NO_PLAN: MostQuestions = { objective: 30, theory: 30, challenge: 100 };
export const MOST: Record<Plan, MostQuestions> = {
  free: { objective: 20, theory: 20, challenge: 20 },
  premium: { objective: 100, theory: 30, challenge: 100 },
};
export const mostFor = (plan: Plan | null) => (plan ? MOST[plan] : NO_PLAN);

// Kiki's files: how many per message, and on Free how big one may be. The phone reports the pages, so the pictures
// and words that really arrive are limited too (30 full pages are about 120,000 characters).
export const FILES: Record<Plan, { perMessage: number; pages?: number; pics?: number; chars?: number }> = {
  free: { perMessage: 2, pages: 30, pics: 40, chars: 120_000 },
  premium: { perMessage: 5 },
};

// What Free and Premium get, for the Go Premium page.
export const PLAN_LINES: [string, string, string][] = [
  ["Kiki messages", "15 a day", "60 a day"],
  ["Kiki web searches", "2 a week", "5 a day"],
  ["Files per Kiki message", "2", "5"],
  ["File size", "Up to about 30 pages", "Big handouts, up to 250 pictures"],
  ["Quizzes from handouts", "3 a day, up to 20 questions", "10 a day, up to 100 questions"],
  ["Topic quizzes", "2 a week", "2 a day"],
  ["Buddy challenges", "2 a day, up to 20 questions", "5 a day, up to 100 questions"],
  ["Essays", "1 a day", "5 a day"],
];

export const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
export const premiumDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

// One-time messages inside the app (components/PremiumPopup.tsx).
export type PremiumNotice = { key: string; kind: "receipt" | "ending" | "ended"; until: string; pass?: string; kobo?: number };
