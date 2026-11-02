import { ymd } from "./greetings";

// Study time waits on the phone until it reaches the server, so offline reading still counts when the signal returns.
export type StudySource = "read" | "kiki" | "timer";
type Pending = Record<string, number>; // "<day>|<source>": seconds
const KEY = "pp-study-pending";
const TIMER = "pp-study-timer";
export const ASK_EVERY = 30 * 60 * 1000;
const MAX_TIMER = 5 * 3600;

function read<T>(key: string, empty: T): T {
  try { return (JSON.parse(localStorage.getItem(key) || "null") as T) ?? empty; } catch { return empty; }
}
function write(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch {}
}

export function addStudy(source: StudySource, seconds: number) {
  if (seconds <= 0) return;
  const p = read<Pending>(KEY, {});
  const k = `${ymd(new Date())}|${source}`;
  p[k] = (p[k] ?? 0) + Math.round(seconds);
  write(KEY, p);
}

// Seconds from today that haven't reached the server yet, so Home can already show them.
export function pendingToday() {
  const t = ymd(new Date());
  return Object.entries(read<Pending>(KEY, {})).reduce((n, [k, s]) => (k.startsWith(`${t}|`) ? n + s : n), 0);
}

let sending = false;
export async function flushStudy(keepalive = false) {
  if (sending || !navigator.onLine) return;
  const p = read<Pending>(KEY, {});
  const entries = Object.entries(p).map(([k, seconds]) => { const [day, source] = k.split("|"); return { day, source, seconds }; });
  if (!entries.length) return;
  sending = true;
  write(KEY, {});
  try {
    const res = await fetch("/api/study-time", { method: "POST", keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
    if (!res.ok) throw new Error();
  } catch {
    // Not delivered: put it back, on top of anything counted in the meantime.
    const now = read<Pending>(KEY, {});
    for (const [k, s] of Object.entries(p)) now[k] = (now[k] ?? 0) + s;
    write(KEY, now);
  }
  sending = false;
}

// The study timer, for paper notes and textbooks. It lives on the phone by timestamps, so a locked screen doesn't stop it.
export type Timer = { since: number; banked: number; paused: boolean };
export const getTimer = () => read<Timer | null>(TIMER, null);
export const saveTimer = (t: Timer | null) => { if (t) write(TIMER, t); else { try { localStorage.removeItem(TIMER); } catch {} } };
export const timerElapsed = (t: Timer) => (t.paused ? 0 : Math.max(0, Math.min((Date.now() - t.since) / 1000, MAX_TIMER)));

// The timer pauses while the Reader or Kiki is open, so time never counts twice.
export function pauseTimer() {
  const t = getTimer();
  if (!t || t.paused) return;
  const secs = Math.min(timerElapsed(t), ASK_EVERY / 1000);
  addStudy("timer", secs);
  saveTimer({ since: Date.now(), banked: t.banked + secs, paused: true });
}
export function resumeTimer() {
  const t = getTimer();
  if (t?.paused) saveTimer({ ...t, since: Date.now(), paused: false });
}
