// Long handouts: Kiki reads up to READ characters at a time (about 10 to 15 pages). A longer handout is shown as
// parts the student can choose from, and "the whole handout" is read part by part, so nothing at the end is missed.
// No imports, so `npm test` can check it.
export const READ = 40_000;
export type Part = { title: string; sub: string; text: string };

// Cuts text into k pieces of about the same length, at a line, sentence or word break. Together they are the whole text.
export function cut(text: string, k: number): string[] {
  const out: string[] = [];
  let from = 0;
  for (let i = 1; i < k; i++) {
    const want = Math.round((text.length * i) / k), room = Math.min(3000, Math.floor(text.length / k / 3));
    const near = (mark: string) => { const at = text.lastIndexOf(mark, want); return at > want - room && at > from ? at + mark.length : -1; };
    let at = near("\n");
    if (at < 0) at = near(". ");
    if (at < 0) at = near(" ");
    if (at < 0) at = Math.max(want, from);
    out.push(text.slice(from, at));
    from = at;
  }
  out.push(text.slice(from));
  return out;
}

const NUM = "\\d{1,2}|[ivx]{1,5}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen";
const KINDS = ["module", "week", "chapter", "unit", "lecture", "topic", "section"];
const tidy = (s: string) => s.replace(/[*#_=|]+/g, " ").replace(/\s+/g, " ").trim();
const cap = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

// The handout's own headings (Week 3, Chapter 2...). A contents page lists the same headings close together, so a
// heading with almost nothing under it is joined to what follows.
function headed(text: string, kind: string): Part[] {
  const re = new RegExp(`^[ \\t#*_=|]*(${kind})[ \\t]+(${NUM})\\b([^\\n]{0,90})$`, "gim");
  const marks: { at: number; title: string; sub: string; end: number }[] = [];
  for (const m of text.matchAll(re)) {
    // "Unit 3 covers what we did in..." is a sentence, not a heading.
    const rest = tidy(m[3].replace(/^[\s:.\-–—)]+/, ""));
    if (/[.;,]$/.test(rest) && rest.length > 40) continue;
    const next = rest || tidy(text.slice(m.index + m[0].length).split("\n").find((l) => l.trim()) ?? "");
    marks.push({ at: m.index, title: `${cap(m[1])} ${m[2].toUpperCase().length <= 5 && /^[ivx]+$/i.test(m[2]) ? m[2].toUpperCase() : cap(m[2])}`, sub: next.slice(0, 70), end: 0 });
  }
  marks.forEach((m, i) => { m.end = marks[i + 1]?.at ?? text.length; });
  const real = marks.filter((m) => m.end - m.at >= 1200);
  // The same heading again (a page header) carries on the part it belongs to.
  const list = real.filter((m, i) => i === 0 || m.title !== real[i - 1].title);
  return list.map((m, i) => ({ title: m.title, sub: m.sub, text: text.slice(i === 0 ? 0 : m.at, list[i + 1]?.at ?? text.length) }));
}

// The parts of a long handout; [] when it's short enough to read in one go.
export function handoutParts(text: string): Part[] {
  const t = text.trim();
  if (t.length <= READ) return [];
  let best: Part[] = [];
  for (const k of KINDS) {
    const p = headed(t, k);
    if (p.length >= 2 && p.length <= 24 && p.length > best.length) best = p;
  }
  if (!best.length) {
    const k = Math.min(12, Math.ceil(t.length / 22_000));
    return cut(t, k).map((x, i) => ({ title: `Part ${i + 1} of ${k}`, sub: firstWords(x), text: x }));
  }
  return best.flatMap((p) => {
    const k = Math.ceil(p.text.length / READ);
    return k === 1 ? [p] : cut(p.text, k).map((x, i) => ({ title: `${p.title} (${i + 1} of ${k})`, sub: i ? firstWords(x) : p.sub, text: x }));
  });
}
function firstWords(s: string) {
  const line = s.split("\n").map(tidy).find((l) => /[a-z]{3}/i.test(l) && l.length > 8) ?? "";
  return line.length > 60 ? line.slice(0, 60).replace(/\s\S*$/, "") + "..." : line;
}
