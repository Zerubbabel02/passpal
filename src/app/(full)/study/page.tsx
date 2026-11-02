"use client";
import { useEffect, useRef, useState } from "react";
import { PageHead } from "@/components/Sheet";
import { ASK_EVERY, addStudy, flushStudy, getTimer, saveTimer, timerElapsed, type Timer } from "@/lib/studyTime";

const clock = (s: number) => {
  const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
};

// Study timer, for paper notes and textbooks. Every 30 minutes it asks "Still studying?", and that time counts once
// answered. It fills the daily goal and earns no XP, so it can't move anyone on a leaderboard.
export default function StudyTimer() {
  const [t, setT] = useState<Timer | null>(null);
  const [, redraw] = useState(0);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => { setT(getTimer()); flushStudy(); }, []);
  const running = !!t;
  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => redraw((n) => n + 1), 1000);
    // Keep the screen on while the timer runs, where the phone allows it.
    const wake = () => {
      const w = (navigator as unknown as { wakeLock?: { request: (k: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      w?.request("screen").then((l) => { lock.current = l; }).catch(() => {});
    };
    const again = () => { if (document.visibilityState === "visible") { wake(); redraw((n) => n + 1); } };
    wake();
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(tick); document.removeEventListener("visibilitychange", again); lock.current?.release().catch(() => {}); lock.current = null; };
  }, [running]);

  const put = (x: Timer | null) => { saveTimer(x); setT(x); };
  const start = () => put({ since: Date.now(), banked: 0, paused: false });
  const elapsed = t ? timerElapsed(t) : 0;
  const asking = !!t && elapsed * 1000 >= ASK_EVERY;

  function keepGoing() {
    if (!t) return;
    addStudy("timer", elapsed);
    put({ since: Date.now(), banked: t.banked + elapsed, paused: false });
    flushStudy();
  }
  // Stopping without having answered counts 30 minutes at most, since nobody knows what happened after that.
  function stop() {
    addStudy("timer", Math.min(elapsed, ASK_EVERY / 1000));
    put(null);
    flushStudy();
  }

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Study timer" back="/home" />
      <p className="mu sm">For paper notes and textbooks. This time fills your daily goal. It doesn&apos;t earn XP.</p>
      <div className="card flex flex-col items-center gap-3" style={{ padding: 26 }}>
        <p className="f" style={{ fontSize: 52, fontWeight: 700, fontVariantNumeric: "tabular-nums" }} role="timer">{clock((t?.banked ?? 0) + (asking ? ASK_EVERY / 1000 : elapsed))}</p>
        {!t && <button className="btn" onClick={start}>Start studying</button>}
        {t && !asking && <button className="btn sec" onClick={stop}>Stop</button>}
        {asking && (
          <div className="flex flex-col gap-2 w-full" role="status">
            <p className="h3 text-center">Still studying?</p>
            <p className="xs mu b7 text-center">The last {clock(elapsed)} counts if you were.</p>
            <button className="btn" onClick={keepGoing}>Yes, keep going</button>
            <button className="btn sec" onClick={stop}>I stopped</button>
          </div>
        )}
      </div>
    </main>
  );
}
