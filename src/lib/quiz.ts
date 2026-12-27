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

// Kiki tends to put the right answer under B, so a student could guess it. This puts the options in a random order
// and moves the right letter with them. "All of the above" stays last. A question whose words point at a letter
// ("Both A and B", "Option C is wrong because...") is left as it is, because moving its options would break it.
const LAST = /^(all|none|neither|both)( of)? (the )?(above|these|them|options?)\b/i;
const NAMES_LETTER = /\b(?:[Bb]oth|[Ee]ither|[Oo]nly|[Nn]either|[Oo]ptions?|[Aa]nswers?|[Cc]hoices?)\s+\(?[A-E]\)?(?![A-Za-z'’])|(?:^|[\s(])\(?[A-E]\)?\s*(?:,|and|&|or)\s*\(?[A-E]\)?(?=[\s).,;]|$)/;
export function mixOptions<T extends { options: unknown; answer: string }>(q: T, words = ""): T {
  const pairs = optionPairs(q.options);
  const right = pairs.find(([l]) => l === q.answer);
  if (pairs.length < 3 || !right || NAMES_LETTER.test(words) || pairs.some(([, t]) => NAMES_LETTER.test(t))) return q;
  const mixed = [...shuffle(pairs.filter(([, t]) => !LAST.test(t.trim()))), ...pairs.filter(([, t]) => LAST.test(t.trim()))];
  return { ...q, options: Object.fromEntries(mixed.map(([, t], i) => [LETTERS[i], t])), answer: LETTERS[mixed.indexOf(right)] };
}
