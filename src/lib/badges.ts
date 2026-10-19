// Badges unlock from real activity (blueprint p.20).
export type Badge = { key: string; label: string; icon: string; color: string; earned: boolean; hint: string };

export function badgesFor(s: {
  quizzes: number; streakBest: number; bestEssayPct: number; buddies: number; xp: number; nightOwl: boolean;
}): Badge[] {
  return [
    { key: "first", label: "First quiz", icon: "target", color: "var(--sky)", earned: s.quizzes >= 1, hint: "Finish any quiz" },
    { key: "streak7", label: "7 day streak", icon: "flame", color: "var(--gold)", earned: s.streakBest >= 7, hint: "Practise 7 days in a row" },
    { key: "essay", label: "Essay pro", icon: "pencil", color: "var(--grape)", earned: s.bestEssayPct >= 80, hint: "Score 80% on an essay" },
    { key: "buddy", label: "Study buddy", icon: "users", color: "var(--p)", earned: s.buddies >= 1, hint: "Add a study buddy" },
    { key: "xp500", label: "500 XP", icon: "bolt", color: "var(--tail)", earned: s.xp >= 500, hint: "Earn 500 XP" },
    { key: "owl", label: "Night owl", icon: "moon", color: "var(--grape)", earned: s.nightOwl, hint: "Finish a quiz after 9 pm" },
  ];
}
