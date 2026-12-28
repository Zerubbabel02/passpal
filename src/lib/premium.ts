// Premium passes, prices and limits: the one place to change them. A pass is a one-time Paystack payment that adds
// days of Premium, like buying airtime (not a Paystack subscription). The pages read this to show prices, but only
// the server decides what is charged (/api/premium): the phone just says which pass.

export type PassId = "exam" | "month" | "semester";
export const PASSES: Record<PassId, { name: string; days: number; kobo: number; note: string }> = {
  exam: { name: "Exam pass", days: 14, kobo: 120_000, note: "14 days, for exam season" },
  month: { name: "Monthly", days: 30, kobo: 200_000, note: "30 days" },
  semester: { name: "Semester pass", days: 120, kobo: 700_000, note: "120 days, about one semester" },
};
// One pass at a time: a new one can be bought from the day the current one ends (Nigerian time), so nobody pays twice
// by mistake. If any of that last day is left, the new days go on top. After the end, Premium stays on for GRACE_HOURS
// so there's time to renew; those hours are free and aren't taken off the next pass. The server checks both.
const DAY = 86_400_000, LAGOS = 3_600_000; // Nigeria is always UTC+1
export const GRACE_HOURS = 48;
export const graceEnds = (until: string) => new Date(Date.parse(until) + GRACE_HOURS * 3_600_000).toISOString();
export const renewFrom = (until: string) => new Date(Math.floor((Date.parse(until) + LAGOS) / DAY) * DAY - LAGOS).toISOString();
export const canBuy = (until: string | null, now = Date.now()) => !until || Date.parse(renewFrom(until)) <= now;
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

// What Free and Premium get, for the Go Premium page: [what, Free, Premium, how many times more]. Worked out from the
// limits above, so the page can't promise something else.
const say = (a: Allowance) => `${a.n} a ${a.per}`;
const times = (free: number, prem: number) => { const x = prem / free; return `${x >= 3 ? Math.floor(x) : Math.round(x * 10) / 10}×`; };
const week = (a: Allowance) => (a.per === "day" ? a.n * 7 : a.n);
const line = (what: string, k: PlanKind): [string, string, string, string] =>
  [what, say(LIMITS.free[k]), say(LIMITS.premium[k]), times(week(LIMITS.free[k]), week(LIMITS.premium[k]))];
export const PLAN_LINES: [string, string, string, string][] = [
  line("Kiki messages", "chat"),
  line("Kiki web searches", "web"),
  line("Handout quizzes", "quiz"),
  ["Questions in a quiz", `Up to ${MOST.free.objective}`, `Up to ${MOST.premium.objective}`, times(MOST.free.objective, MOST.premium.objective)],
  line("Topic quizzes", "topic"),
  line("Essays", "essay"),
  line("Buddy challenges", "challenge"),
  ["Files in a message", `${FILES.free.perMessage}`, `${FILES.premium.perMessage}`, times(FILES.free.perMessage, FILES.premium.perMessage)],
  ["Kiki reads at once", `About ${FILES.free.pages} pages`, "A whole big handout", ""],
];

const CHANNEL: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD", bank: "Bank" };
export const paidWith = (channel: string | null | undefined) => (channel ? CHANNEL[channel] ?? channel.replace(/_/g, " ") : "Paystack");
export const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG", kobo % 100 ? { minimumFractionDigits: 2 } : {})}`;
export const premiumDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

export const premiumTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });

// One-time messages inside the app (components/PremiumPopup.tsx).
export type PremiumNotice = { key: string; kind: "receipt" | "ending" | "grace" | "ended" | "refunded"; until: string; pass?: string; kobo?: number; got?: number | null };
// What to tell a student whose money is going back. `got` is only known when the amount was wrong.
export const backText = (price?: number, got?: number | null) => (got != null && price && got !== price ? `${naira(got)} arrived for a ${naira(price)} pass. It has to be the exact price, so we're` : "We're")
  + ` sending your money back to the way you paid. ${got != null && price && got !== price ? "Paystack keeps its fee, so you'll get a little less than you sent." : "If you bought by mistake, Paystack's fee is taken off."} It usually takes 3 to 10 working days, depending on your bank.${got != null && price && got !== price ? " Premium isn't on." : " That pass is switched off."}`;
