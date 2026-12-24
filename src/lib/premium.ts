// Premium (number 4, stage 1, 30 Nov 2026): passes are one-time Paystack payments that add days of Premium, like
// buying airtime. Shared by the Go Premium page and the server; the server alone decides the price it charges.

export type PassId = "exam" | "month" | "semester";
export const PASSES: Record<PassId, { name: string; days: number; naira: number; note: string }> = {
  exam: { name: "Exam pass", days: 14, naira: 1200, note: "14 days, for exam season" },
  month: { name: "Monthly", days: 30, naira: 2000, note: "30 days" },
  semester: { name: "Semester pass", days: 120, naira: 7000, note: "120 days, about one semester" },
};
export const PASS_IDS = Object.keys(PASSES) as PassId[];
export const isPassId = (v: unknown): v is PassId => typeof v === "string" && v in PASSES;

export type Plan = "free" | "premium";
export type PlanKind = "chat" | "web" | "quiz" | "topic" | "challenge" | "essay";

// [how many, over how many Nigerian days] (1 = today, 7 = the past week). Approved on the pricing page, 30 Nov.
export const LIMITS: Record<Plan, Record<PlanKind, [number, number]>> = {
  free: { chat: [15, 1], web: [2, 7], quiz: [3, 1], topic: [2, 7], challenge: [2, 1], essay: [1, 1] },
  premium: { chat: [60, 1], web: [5, 1], quiz: [10, 1], topic: [2, 1], challenge: [5, 1], essay: [5, 1] },
};
export const MAX_QUESTIONS: Record<Plan, number> = { free: 20, premium: 100 };
// Kiki attachments: files per message, and the biggest file (pages, slides or pictures) on Free.
export const FILES: Record<Plan, { perMessage: number; pages: number | null }> = {
  free: { perMessage: 2, pages: 30 },
  premium: { perMessage: 5, pages: null },
};

// What Free and Premium get, for the Go Premium page.
export const PLAN_LINES: [string, string, string][] = [
  ["Kiki messages", "15 a day", "60 a day"],
  ["Web searches (news, results, the latest)", "2 a week", "5 a day"],
  ["Quizzes from your notes", "3 a day, up to 20 questions", "10 a day, up to 100"],
  ["Topic quizzes", "2 a week", "2 a day"],
  ["Buddy challenges", "2 a day, up to 20 questions", "5 a day, up to 100"],
  ["Essays", "1 a day", "5 a day"],
  ["Files for Kiki", "2 per message, up to 30 pages", "5 per message, big handouts"],
];

export const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
export const premiumDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });
