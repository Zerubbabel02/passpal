// Shared helpers for objective questions. Options may be saved as {A: "...", B: "..."} (v2) or as a
// list (v1); both become [letter, text] pairs.
const LETTERS = ["A", "B", "C", "D", "E"];

export function optionPairs(options: unknown): [string, string][] {
  if (Array.isArray(options)) return options.map((t, i) => [LETTERS[i], String(t).replace(/^[A-E][.)]\s*/, "")]);
  if (options && typeof options === "object") return Object.entries(options as Record<string, string>).sort(([a], [b]) => a.localeCompare(b));
  return [];
}

export function correctLetterOf(options: unknown, correct: string | null) {
  const c = (correct || "").trim();
  if (/^[A-E]$/i.test(c)) return c.toUpperCase();
  const m = c.match(/^([A-E])[.)]/i);
  if (m) return m[1].toUpperCase();
  return optionPairs(options).find(([, t]) => t.trim().toLowerCase() === c.toLowerCase())?.[0] ?? "";
}

export function shuffle<T>(a: T[]) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
