export const GOAL_MIN = 5;
export const GOAL_MAX = 300;

// 20 -> "20 min", 60 -> "1 h", 150 -> "2 h 30".
export function formatMins(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${h} h ${String(rest).padStart(2, "0")}` : `${h} h`;
}

// For sentences: 20 -> "20 minutes", 180 -> "3 hours", 150 -> "2 hours 30 minutes".
export function goalWords(m: number) {
  const h = Math.floor(m / 60), rest = m % 60;
  const hours = h ? `${h} ${h === 1 ? "hour" : "hours"}` : "";
  const mins = rest ? `${rest} ${rest === 1 ? "minute" : "minutes"}` : "";
  return [hours, mins].filter(Boolean).join(" ");
}
