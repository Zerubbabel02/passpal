// Badges (Profile): nine kinds, each with four tiers. They're worked out from what a student really did, so nothing is
// saved except which ones they've been told about (lib/badgeStats.ts). No imports, so `npm test` can check this file.
// Changing a number here moves everyone at once: never raise one, or students lose a badge they earned.
export const TIERS = ["Bronze", "Silver", "Gold", "Diamond"] as const;
export type BadgeStats = { quizzes: number; perfect: number; streak: number; hours: number; xp: number; essay: number; buddies: number; wins: number; owl: number };
export type BadgeKey = keyof BadgeStats;

const s = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-NG")} ${n === 1 ? one : many}`;
type Kind = { label: string; icon: string; color: string; at: [number, number, number, number]; how: (n: number) => string; amount: (n: number) => string };
export const BADGES: Record<BadgeKey, Kind> = {
  quizzes: { label: "Quiz taker", icon: "target", color: "var(--sky)", at: [1, 10, 50, 200], how: (n) => `Finish ${s(n, "quiz", "quizzes")}`, amount: (n) => s(n, "quiz", "quizzes") },
  streak: { label: "On fire", icon: "flame", color: "var(--tail)", at: [3, 7, 30, 100], how: (n) => `Practise ${n} days in a row`, amount: (n) => s(n, "day") },
  hours: { label: "Deep study", icon: "clock", color: "var(--ok)", at: [1, 10, 50, 150], how: (n) => `Study for ${s(n, "hour")} in PassPal`, amount: (n) => s(n, "hour") },
  perfect: { label: "Full marks", icon: "star", color: "var(--gold-d)", at: [1, 5, 20, 50], how: (n) => (n === 1 ? "Get everything right in a quiz of 5 or more" : `Get everything right in ${n} different quizzes`), amount: (n) => s(n, "quiz", "quizzes") },
  xp: { label: "XP earner", icon: "bolt", color: "var(--sky)", at: [500, 2_500, 10_000, 30_000], how: (n) => `Earn ${n.toLocaleString("en-NG")} XP`, amount: (n) => `${n.toLocaleString("en-NG")} XP` },
  essay: { label: "Essay pro", icon: "pencil", color: "var(--grape)", at: [50, 65, 80, 95], how: (n) => `Score ${n}% on an essay`, amount: (n) => `${n}%` },
  buddies: { label: "Study buddy", icon: "users", color: "var(--ok)", at: [1, 3, 10, 25], how: (n) => `Have ${s(n, "study buddy", "study buddies")}`, amount: (n) => s(n, "buddy", "buddies") },
  wins: { label: "Champion", icon: "trophy", color: "var(--gold-d)", at: [1, 5, 20, 50], how: (n) => `Win ${s(n, "challenge")}`, amount: (n) => s(n, "win") },
  owl: { label: "Night owl", icon: "moon", color: "var(--grape)", at: [1, 5, 20, 50], how: (n) => `Finish ${s(n, "quiz", "quizzes")} after 9 pm`, amount: (n) => s(n, "quiz", "quizzes") },
};
export const BADGE_KEYS = Object.keys(BADGES) as BadgeKey[];
export const isBadgeKey = (v: unknown): v is BadgeKey => typeof v === "string" && Object.hasOwn(BADGES, v);

// tier: 0 = none yet, 1 Bronze ... 4 Diamond. next: what the next tier needs, or null at Diamond.
export type Badge = { key: BadgeKey; tier: number; have: number; next: number | null };
export const badgesFor = (stats: BadgeStats): Badge[] => BADGE_KEYS.map((key) => {
  const have = Math.max(0, Math.floor(stats[key])), at = BADGES[key].at, tier = at.filter((n) => have >= n).length;
  return { key, tier, have, next: at[tier] ?? null };
});
export const share = (b: Badge) => (b.next === null ? 1 : Math.min(1, b.have / b.next)); // how far to the next tier, 0 to 1
export const tiersEarned = (list: Badge[]) => list.reduce((n, b) => n + b.tier, 0);
// The one they're closest to getting, once they've started on it.
export const nextUp = (list: Badge[]) => list.filter((b) => b.next !== null && b.have > 0).sort((a, b) => share(b) - share(a))[0] ?? null;

// Which ones to celebrate: a tier higher than the last one they were told about. `told` is keys like "badge:xp:2".
export const badgeKey = (key: BadgeKey, tier: number) => `badge:${key}:${tier}`;
export function newBadges(list: Badge[], told: string[]) {
  const seen: Record<string, number> = {};
  for (const k of told) { const [, key, t] = k.split(":"); seen[key] = Math.max(seen[key] ?? 0, Number(t) || 0); }
  return list.filter((b) => b.tier > (seen[b.key] ?? 0));
}
