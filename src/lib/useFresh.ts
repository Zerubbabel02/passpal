"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

// Tabs open at once from a saved copy (next.config.ts, staleTimes), so what it shows can be old: yesterday's streak, or the XP
// from before a quiz. This puts the newest known numbers on screen straight away, asks PassPal for today's, and swaps them in
// quietly. A weak signal changes nothing on screen. (Not router.refresh(): when that fails, Next moves the whole browser to a
// new page, which lands on the offline screen.)
const noop = () => () => {};
const newest = new Map<string, { at: number }>(); // the last answers in this visit; empty again after signing out

// Parts that didn't change stay the very same objects, so nothing on screen starts again for no reason.
const merge = <T extends object>(old: T, now: T) =>
  Object.fromEntries(Object.entries(now).map(([k, v]) => { const o = old[k as keyof T]; return [k, JSON.stringify(o) === JSON.stringify(v) ? o : v]; })) as T;

/** `first` is what the server drew. `at` is the server's own clock, so a phone with the wrong time can't confuse it. */
export function useFresh<T extends { at: number }>(first: T, url: string): T {
  const inApp = useSyncExternalStore(noop, () => true, () => false);
  const [saved] = useState(inApp); // opened by a tap inside PassPal, so it may be a saved copy; a page just loaded is already new
  const [data, setData] = useState<T>(() => { const k = newest.get(url) as T | undefined; return k && k.at > first.at ? k : first; });

  useEffect(() => {
    let gone = false, asked = Date.now();
    const ask = async () => {
      asked = Date.now();
      try {
        const r = await fetch(url, { cache: "no-store" });
        const now = r.ok ? ((await r.json()) as T) : null;
        if (gone || !now?.at) return;
        newest.set(url, now);
        setData((old) => merge(old, now));
      } catch {}
    };
    if (saved) ask();
    // Also when someone comes back to PassPal, at most once a minute.
    const back = () => { if (document.visibilityState === "visible" && Date.now() - asked > 60000) ask(); };
    document.addEventListener("visibilitychange", back);
    return () => { gone = true; document.removeEventListener("visibilitychange", back); };
  }, [url, saved]);

  return first.at > data.at ? first : data;
}
