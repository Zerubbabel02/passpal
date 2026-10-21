// Labels, tag style and colour for each kind of library item.
export const TYPE: Record<string, [string, string, string]> = {
  past_question: ["Past question", "s", "var(--sky)"],
  handout: ["Handout", "v", "var(--grape)"],
  notes: ["Notes", "y", "var(--gold-d)"],
};

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const units: [number, string][] = [[31536000, "year"], [2592000, "month"], [604800, "week"], [86400, "day"], [3600, "hour"], [60, "minute"]];
  for (const [n, u] of units) if (s >= n) { const v = Math.floor(s / n); return `${v} ${u}${v === 1 ? "" : "s"} ago`; }
  return "just now";
}

// Academic sessions run from about September to August: in October 2026 it's "2026/2027".
export function currentSession(d = new Date()) {
  const y = d.getFullYear();
  return d.getMonth() >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}
export function recentSessions(n = 6, d = new Date()) {
  const first = Number(currentSession(d).slice(0, 4));
  return Array.from({ length: n }, (_, i) => `${first - i}/${first - i + 1}`);
}

// Who added a School library item, as shown on it.
export const VERIFIED: Record<string, string> = { rep: "Verified by class rep", assistant: "Verified by class rep", admin: "Added by PassPal" };

// Support email for lecturers and authors who want something taken down (the owner's, for now).
export const SUPPORT_EMAIL = "musazerubbabel@gmail.com";
