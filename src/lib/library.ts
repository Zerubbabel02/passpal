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

// Handouts opened on this phone are kept locally so they still open offline (blueprint p.23).
export type Saved = { id: string; k: string; title: string; text: string; code?: string | null; at: number };
export function saveOffline(item: Saved) {
  try {
    const all: Saved[] = JSON.parse(localStorage.getItem("pp-saved") || "[]");
    const next = [item, ...all.filter((x) => !(x.id === item.id && x.k === item.k))].slice(0, 20);
    localStorage.setItem("pp-saved", JSON.stringify(next));
  } catch {}
}
export function readOffline(): Saved[] {
  try { return JSON.parse(localStorage.getItem("pp-saved") || "[]"); } catch { return []; }
}
export function forgetOffline(id: string) {
  try { localStorage.setItem("pp-saved", JSON.stringify(readOffline().filter((x) => x.id !== id))); } catch {}
}
