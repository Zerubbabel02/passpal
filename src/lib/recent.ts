"use client";
// Recent (top of the Library): the files last opened in the reader, newest first, each once, with the page the
// student is on. Kept on this phone only (localStorage), and cleared on sign-out with the saved pages (lib/signout.ts).
// `key` is the reader's memory key: "h:<handout id>" (My library) or "p:<item id>" (School library).
export type RecentItem = { key: string; title: string; type: string; mime: string; page: number; pages: number; at: number };
export const RECENT_KEY = "pp-recent";
const MAX = 12;

export function recentList(): RecentItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.key === "string" && /^[hp]:/.test(x.key)) : [];
  } catch { return []; }
}
function write(l: RecentItem[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(l.slice(0, MAX))); } catch {}
}
// Opening a file puts it at the front (opening it again moves it there, so it never shows twice).
export function addRecent(it: Omit<RecentItem, "at">) {
  write([{ ...it, at: Date.now() }, ...recentList().filter((x) => x.key !== it.key)]);
}
// The page moved, or the page count is known: update in place, without moving the card.
export function updateRecent(key: string, patch: Partial<Pick<RecentItem, "page" | "pages" | "title">>) {
  const l = recentList();
  if (!l.some((x) => x.key === key)) return;
  write(l.map((x) => (x.key === key ? { ...x, ...patch } : x)));
}
export function dropRecent(keys: string[]) {
  if (!keys.length) return;
  write(recentList().filter((x) => !keys.includes(x.key)));
}
// A School or buddy file saved to My library becomes the student's own copy: carry its card and page across.
export function moveRecent(from: string, to: string) {
  try { const p = localStorage.getItem(`pp-page-${from}`); if (p) localStorage.setItem(`pp-page-${to}`, p); } catch {}
  const l = recentList();
  if (!l.some((x) => x.key === from)) return;
  write(l.filter((x) => x.key !== to).map((x) => (x.key === from ? { ...x, key: to } : x)));
}
// Read to the end: the card says Finished, and the next tap starts again at page 1.
export const finished = (x: RecentItem) => x.pages > 1 && x.page >= x.pages;
