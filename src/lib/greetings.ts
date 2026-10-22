// Kiki's rotating greetings (blueprint p.14). Runs in the browser so it can use local time and localStorage.
export type Tone = "chill" | "focused" | "naija";
export type GCtx = {
  name: string; hour: number; dow: number; streak: number; daysAway: number; practicedToday: boolean; tone: Tone;
  on?: boolean; exam?: { code: string; days: number } | null;
};
type B = "morning" | "afternoon" | "evening" | "night";

const chill: Record<B, string[]> = {
  morning: ["Good morning, {name}", "Rise and shine, {name}", "Early bird gets the A, {name}", "Hey {name}, coffee and quizzes?",
    "Morning, {name}! Brain's fresh, let's use it", "Top of the morning, {name}", "Up and at it, {name}?", "New day, new notes, {name}",
    "Morning, {name}. Before lectures?", "Hello sunshine, {name}", "Morning, {name}. I've been preening for you", "Fresh start, {name}"],
  afternoon: ["What's up, {name}?", "Hey {name}, how's the day going?", "Post-lunch study session, {name}?", "Yo {name}, let's get it",
    "Afternoon, {name}! Between lectures?", "Hey {name}, beat the afternoon slump?", "Good afternoon, {name}", "Hi {name}, quick revision break?",
    "{name}! Perfect time for a quiz", "Afternoon check-in, {name}", "Hey {name}, what did they teach today?", "Midday power-up, {name}?"],
  evening: ["Good evening, {name}", "Evening, {name}. Time to revise?", "Golden hour is study hour, {name}", "What are we cracking tonight, {name}?",
    "Evening, {name}! Lectures done?", "Hey {name}, wind down with a quiz?", "Good evening, {name}. Notes ready?", "{name}, let's lock in today's lectures",
    "Evening study squad: you and me, {name}", "Hi {name}, one topic before dinner?", "Evening, {name}. Let's make today stick", "Back from class, {name}?"],
  night: ["Burning the midnight oil, {name}?", "Still up, {name}? I'm a parrot, not an owl, but I'll stay", "Late-night grind, {name}", "Night shift, {name}. Let's make it count",
    "Night owl mode, {name}?", "Quiet night, sharp mind, {name}", "Hey {name}, short session then sleep?", "Late study, {name}? I'm here",
    "The hostel's asleep, {name}. We're not", "Night revision, {name}. Keep it light", "{name}, NEPA or not, we read", "One last topic, {name}?"],
};
const focused = ["Ready when you are, {name}.", "Next topic, {name}?", "Let's work through it, {name}.", "One topic at a time, {name}.", "Back to it, {name}.",
  "What are we studying, {name}?", "Pick a topic, {name}.", "Let's get to work, {name}.", "Straight in, {name}.", "Notes out, {name}.",
  "What needs revising, {name}?", "Focus mode on, {name}.", "Where did we stop, {name}?", "Let's cover one thing well, {name}."];
const naija = ["How far, {name}?", "{name}, wetin we dey read today?", "Oya {name}, make we revise small.", "{name}! You don land?", "No dulling, {name}. Make we read.",
  "{name}, how body?", "Oya {name}, make we cram am well well.", "{name}! We move.", "Which course we dey face, {name}?", "{name}, carry go!",
  "Abeg {name}, make we read small first.", "{name}, you don chop? Make we read.", "E go better, {name}. Make we start.", "{name}, na today we go understand am.",
  "Sharp sharp, {name}. Wetin dey?", "{name}, no shaking. We go pass."];
const subs: Record<B, string[]> = {
  morning: ["Fresh brain, fresh start.", "What are we learning first?", "A quick quiz wakes the brain up.", "Five minutes now saves an hour later.",
    "Attach your notes and I'll explain.", "Start small: one topic, done well.", "Morning brains remember more."],
  afternoon: ["Quiz, essay, or explain?", "What's on the syllabus today?", "Snap today's notes and I'll quiz you.", "Explain it back to me and it sticks.",
    "A short break, a short quiz.", "Anything from lectures you didn't get?", "Send me a PDF and pick a quiz."],
  evening: ["What are we cracking tonight?", "Ready to revise?", "Turn today's lectures into a quiz.", "Ask me anything from class.",
    "Challenge a buddy, or quiz yourself?", "Let's make tonight count.", "Review today, ace tomorrow."],
  night: ["Still up? I'll stay with you.", "Let's make it count.", "Keep it short, then get some sleep.", "A light quiz, then bed?",
    "Sleep helps you remember. Don't skip it.", "One topic, then rest."],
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
    { key: "streak", ok: c.streak >= 3 && c.practicedToday && ![7, 14, 30, 50, 100].includes(c.streak), line: "{n} days and counting, {name}!", sub: "Look at you go. Keep the flame lit." },
    { key: "again", ok: c.practicedToday && c.hour >= 12, line: "Back for more, {name}? I like it.", sub: "Today's practice is done. This is bonus." },
    { key: "mon", ok: c.dow === 1, line: "New week, new A's, {name}.", sub: "Let's set the pace early." },
    { key: "wed", ok: c.dow === 3, line: "Midweek push, {name}!", sub: "Halfway through the week. Keep going." },
    { key: "fri", ok: c.dow === 5, line: "Friday, {name}! Quick revision, then rest?", sub: "Ten minutes and you're free." },
    { key: "sat", ok: c.dow === 6, line: "Weekend study, {name}? Respect.", sub: "A little now makes Monday easy." },
    { key: "sun", ok: c.dow === 0 && c.hour >= 15, line: "Sunday prep, {name}. Let's get ready for the week.", sub: "Look over this week's courses." },
  ];
  for (const r of rules) {
    if (!r.ok) continue;
    if (ls && ls.getItem("pp-g-" + r.key) === today) continue;
    try { ls?.setItem("pp-g-" + r.key, today); } catch {}
    return remember({ line: fill(r.line, c), sub: r.sub });
  }

  // Otherwise a fresh line from the tone pool, never one of the last eight.
  const pool = c.tone === "focused" ? focused : c.tone === "naija" ? naija : chill[b];
  let last: string[] = [];
  try { last = JSON.parse(ls?.getItem("pp-g-last") || "[]"); } catch {}
  const fresh = pool.filter((x) => !last.includes(x));
  const line = rnd(fresh.length ? fresh : pool);
  try { ls?.setItem("pp-g-last", JSON.stringify([line, ...last].slice(0, 8))); } catch {}
  return remember({ line: fill(line, c), sub: rnd(subs[b]) });
}

export const ymd = (d: Date) => d.toLocaleDateString("en-CA");
export const todayYmd = () => ymd(new Date());
export const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
