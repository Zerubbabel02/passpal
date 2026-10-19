// Server-side "today" in Nigeria's timezone, so streaks shown by the server match the student's day.
export const lagosYmd = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
export const lagosHour = (iso: string) => Number(new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hour12: false }));

// A streak only counts if the last practice was today or yesterday.
export function liveStreak(count: number | null, last: string | null) {
  if (!count || !last) return 0;
  const today = lagosYmd();
  const yesterday = lagosYmd(new Date(Date.now() - 86400000));
  return last === today || last === yesterday ? count : 0;
}
