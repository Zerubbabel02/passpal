"use client";
import { useState } from "react";
import { GOAL_MAX, GOAL_MIN, formatMins } from "@/lib/goals";

const EVERYDAY: [number, string][] = [[5, "Casual"], [10, "Regular"], [20, "Serious"], [30, "Intense"], [40, "Exam mode"]];
const HARD = [50, 60, 120, 180, 240, 300];
const STEP = 5;

// Daily goal: everyday options, hard ones, or any custom time from 5 minutes to 5 hours.
export default function GoalPicker({ value, onPick }: { value: number | null; onPick: (minutes: number) => void }) {
  const [custom, setCustom] = useState(value ?? 90);
  const set = (m: number) => setCustom(Math.max(GOAL_MIN, Math.min(GOAL_MAX, m)));
  const chip = (m: number, label: string) => <button key={m} type="button" className={`chip${value === m ? " on" : ""}`} onClick={() => onPick(m)}>{label}</button>;
  return (
    <div className="flex flex-col gap-3">
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Everyday</p>
        <div className="flex gap-2 flex-wrap">{EVERYDAY.map(([m, l]) => chip(m, `${l} ${m}`))}</div></div>
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Hard</p>
        <div className="flex gap-2 flex-wrap">{HARD.map((m) => chip(m, formatMins(m)))}</div></div>
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Custom</p>
        <div className="flex items-center gap-2">
          <button type="button" className="ib" style={{ width: 42, height: 42 }} aria-label="5 minutes less" onClick={() => set(custom - STEP)}>−</button>
          <span className="f text-center" style={{ flex: 1, fontSize: 20, fontWeight: 700 }}>{formatMins(custom)}</span>
          <button type="button" className="ib" style={{ width: 42, height: 42 }} aria-label="5 minutes more" onClick={() => set(custom + STEP)}>+</button>
          <button type="button" className="chip on" style={{ height: 42 }} onClick={() => onPick(custom)}>Use this</button>
        </div></div>
      <p className="xs mu b7">Reading, Kiki chats, quizzes and the study timer all fill your goal.</p>
    </div>
  );
}
