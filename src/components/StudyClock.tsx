"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addStudy, flushStudy, pauseTimer, resumeTimer, type StudySource } from "@/lib/studyTime";

const TICK = 5;
const IDLE_AFTER = 5 * 60 * 1000;
const BREAK_AFTER = 50 * 60;
const BREAK_FROM_GOAL = 120;
const BREAK_OFF = "pp-break-off";
const ASK: Record<StudySource, string> = { read: "Still reading?", kiki: "Still there?", timer: "Still studying?" };

// Counts study time while this screen is open and in use. Counting stops when the app goes to the background, and
// after 5 minutes with no touch, when it asks if the student is still there. On big goals it suggests a break every
// 50 minutes, which the student can turn off.
export default function StudyClock({ source }: { source: StudySource }) {
  const [idle, setIdle] = useState(false);
  const [breakTime, setBreakTime] = useState(false);

  useEffect(() => {
    const sb = createClient();
    let last = Date.now(), ticks = 0, sinceBreak = 0, goal = 0;
    sb.auth.getUser().then(({ data: { user } }) => user && sb.from("profiles").select("daily_goal_minutes").eq("id", user.id).maybeSingle().then(({ data }) => { goal = data?.daily_goal_minutes ?? 0; }));
    pauseTimer();
    flushStudy();
    const touch = () => { last = Date.now(); setIdle(false); };
    const hide = () => { if (document.visibilityState === "hidden") flushStudy(true); };
    const online = () => flushStudy();
    const opts = { capture: true, passive: true };
    ["pointerdown", "keydown", "scroll", "touchmove", "wheel"].forEach((e) => window.addEventListener(e, touch, opts));
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("online", online);
    const clock = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last >= IDLE_AFTER) { setIdle(true); return; }
      addStudy(source, TICK);
      sinceBreak += TICK;
      let off = false;
      try { off = !!localStorage.getItem(BREAK_OFF); } catch {}
      if (goal >= BREAK_FROM_GOAL && !off && sinceBreak >= BREAK_AFTER) { sinceBreak = 0; setBreakTime(true); }
      if (++ticks % 12 === 0) flushStudy();
    }, TICK * 1000);
    return () => {
      clearInterval(clock);
      ["pointerdown", "keydown", "scroll", "touchmove", "wheel"].forEach((e) => window.removeEventListener(e, touch, opts));
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("online", online);
      flushStudy(true);
      resumeTimer();
    };
  }, [source]);

  if (!idle && !breakTime) return null;
  return (
    <div className="card pop flex items-center gap-3" role="status" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)", zIndex: 10000, padding: "10px 14px", maxWidth: 480, marginInline: "auto" }}>
      <p className="sm b8" style={{ flex: 1 }}>{idle ? ASK[source] : "That's 50 minutes. A short break helps it stick."}</p>
      {idle ? <button className="chip on" style={{ height: 36 }}>Yes</button> : (
        <>
          <button className="xs b8 mu" onClick={() => { try { localStorage.setItem(BREAK_OFF, "1"); } catch {} setBreakTime(false); }}>Don&apos;t remind me</button>
          <button className="chip on" style={{ height: 36 }} onClick={() => setBreakTime(false)}>OK</button>
        </>
      )}
    </div>
  );
}
