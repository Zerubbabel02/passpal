// Small rules with no database and no imports, so `npm test` can check them on their own (tests/).

// ---------- Streaks ----------
export const prevDay = (d: string) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};
// The streak after practising on `day`. `days` is every practice day PassPal has saved. Practice can arrive late
// (reading done offline yesterday, sent today): an older day fills its gap, but never moves the last day back and
// never makes the streak shorter.
export function nextStreak(o: { streak: number; last: string | null; day: string; days: Iterable<string> }) {
  const have = new Set(o.days);
  have.add(o.day);
  const last = o.last && o.last > o.day ? o.last : o.day;
  have.add(last);
  let run = 0;
  for (let d = last; have.has(d); d = prevDay(d)) run++;
  const kept = o.last === null || o.last === undefined ? 0 : o.last >= o.day ? o.streak : o.last === prevDay(o.day) ? o.streak + 1 : 0;
  return { streak: Math.max(1, run, kept), last };
}

// ---------- XP for a quiz ----------
// First time: 4 for each right answer + 10. The same quiz again: 4 for each answer above your best so far + 5, so
// getting better pays and repeating a quiz you already know doesn't.
export const quizXp = (score: number, best: number | null) => (best === null ? score * 4 + 10 : Math.max(0, score - best) * 4 + 5);

// ---------- Tutor sessions ----------
type Slot = { starts_at: string | null; minutes: number | null };
// Do two sessions share any time? One ending at 5:00 and one starting at 5:00 is fine.
export function overlaps(a: Slot, b: Slot) {
  if (!a.starts_at || !b.starts_at) return false;
  const s1 = Date.parse(a.starts_at), s2 = Date.parse(b.starts_at);
  return s1 < s2 + (b.minutes ?? 60) * 60000 && s2 < s1 + (a.minutes ?? 60) * 60000;
}

// ---------- Text on colours ----------
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
// How easy one colour is to read on another (4.5 is the usual minimum for text).
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
