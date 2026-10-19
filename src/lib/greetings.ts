// Kiki's rotating greetings (blueprint p.14). Runs in the browser so it can use local time and localStorage.
export type Tone = "chill" | "focused" | "naija";
export type GCtx = {
  name: string; hour: number; dow: number; streak: number; daysAway: number; practicedToday: boolean; tone: Tone;
  on?: boolean; exam?: { code: string; days: number } | null;
};
type B = "morning" | "afternoon" | "evening" | "night";

const chill: Record<B, string[]> = {
  morning: ["Good morning, {name}", "Rise and shine, {name}", "Early bird gets the A, {name}", "Hey {name}, coffee and quizzes?"],
  afternoon: ["What's up, {name}?", "Hey {name}, how's the day going?", "Post-lunch study session, {name}?", "Yo {name}, let's get it"],
  evening: ["Good evening, {name}", "Evening, {name}. Time to revise?", "Golden hour is study hour, {name}", "What are we cracking tonight, {name}?"],
  night: ["Burning the midnight oil, {name}?", "Still up, {name}? I'm a parrot, not an owl, but I'll stay", "Late-night grind, {name}", "Night shift, {name}. Let's make it count"],
};
const focused = ["Ready when you are, {name}.", "Next topic, {name}?", "Let's work through it, {name}.", "One topic at a time, {name}.", "Back to it, {name}."];
const naija = ["How far, {name}?", "{name}, wetin we dey read today?", "Oya {name}, make we revise small.", "{name}! You don land?", "No dulling, {name}. Make we read."];
const subs: Record<B, string[]> = {
  morning: ["Fresh brain, fresh start.", "What are we learning first?"],
  afternoon: ["Quiz, essay, or explain?", "What's on the syllabus today?"],
  evening: ["What are we cracking tonight?", "Ready to revise?"],
  night: ["Still up? I'll stay with you.", "Let's make it count."],
};

export const bucket = (h: number): B => (h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 21 ? "evening" : "night");
const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const fill = (s: string, c: GCtx) => s.replace(/\{name\}/g, c.name).replace(/\{n\}/g, String(c.streak));

export function pickGreeting(c: GCtx): { line: string; sub: string } {
  const b = bucket(c.hour);
  if (c.on === false) return { line: `Hi, ${c.name}`, sub: rnd(subs[b]) };
  const ls = typeof window !== "undefined" ? window.localStorage : null;
  const today = new Date().toDateString();

  // Keep the same greeting for the rest of this visit (same day, time of day and tone), so switching tabs
  // doesn't reshuffle it and a once-a-day message isn't used up by a second render.
  const ss = typeof window !== "undefined" ? window.sessionStorage : null;
  const memoKey = `${today}|${b}|${c.tone}|${c.name}|${c.exam?.days ?? ""}`;
  try {
    const m = JSON.parse(ss?.getItem("pp-g-now") || "null");
    if (m?.key === memoKey) return m.g;
  } catch {}
  const remember = (g: { line: string; sub: string }) => { try { ss?.setItem("pp-g-now", JSON.stringify({ key: memoKey, g })); } catch {} return g; };

  // Context overrides, in priority order. Each shows at most once per day.
  const rules: { key: string; ok: boolean; line: string; sub: string }[] = [
    { key: "exam", ok: !!c.exam && c.exam.days >= 0 && c.exam.days <= 7,
      line: c.exam ? (c.exam.days === 0 ? `${c.exam.code} exam is today, {name}. You've got this.` : `${c.exam.code} exam in ${c.exam.days} day${c.exam.days === 1 ? "" : "s"}, {name}. Let's prioritise.`) : "",
      sub: "A quick quiz now beats a long panic later." },
    { key: "mile", ok: [7, 14, 30, 50, 100].includes(c.streak) && c.practicedToday, line: "{n} days in a row, {name}!", sub: "That's a proper habit now." },
    { key: "risk", ok: c.streak > 0 && !c.practicedToday && c.hour >= 18, line: "Your {n} day streak ends tonight, {name}. Five quick minutes?", sub: "One short quiz keeps the flame alive." },
    { key: "back", ok: c.daysAway >= 3, line: "Look who's back, {name}! I kept your perch warm.", sub: "Let's ease in with something short." },
    { key: "mon", ok: c.dow === 1, line: "New week, new A's, {name}.", sub: "Let's set the pace early." },
    { key: "fri", ok: c.dow === 5, line: "Friday, {name}! Quick revision, then rest?", sub: "Ten minutes and you're free." },
  ];
  for (const r of rules) {
    if (!r.ok) continue;
    if (ls && ls.getItem("pp-g-" + r.key) === today) continue;
    try { ls?.setItem("pp-g-" + r.key, today); } catch {}
    return remember({ line: fill(r.line, c), sub: r.sub });
  }

  // Otherwise a fresh line from the tone pool, never one of the last five.
  const pool = c.tone === "focused" ? focused : c.tone === "naija" ? naija : chill[b];
  let last: string[] = [];
  try { last = JSON.parse(ls?.getItem("pp-g-last") || "[]"); } catch {}
  const fresh = pool.filter((x) => !last.includes(x));
  const line = rnd(fresh.length ? fresh : pool);
  try { ls?.setItem("pp-g-last", JSON.stringify([line, ...last].slice(0, 5))); } catch {}
  return remember({ line: fill(line, c), sub: rnd(subs[b]) });
}

export const ymd = (d: Date) => d.toLocaleDateString("en-CA");
export const todayYmd = () => ymd(new Date());
export const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
