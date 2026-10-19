"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";

type Row = { question_text: string; options: unknown; correct_answer: string | null; explanation: string | null; selected: string | null; ok: boolean | null };
const LETTERS = ["A", "B", "C", "D", "E"];
const optText = (o: unknown, l: string | null) => {
  if (!l) return "";
  if (Array.isArray(o)) return String(o[LETTERS.indexOf(l)] ?? "").replace(/^[A-E][.)]\s*/, "");
  return (o as Record<string, string> | null)?.[l] ?? "";
};

// "Review answers": every question with your answer, the right one and why.
export default function Review({ rows, theory }: { rows: Row[]; theory: boolean }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <div style={{ position: "relative" }}>
      <button className="btn sec" onClick={() => setOpen((o) => !o)}>{open ? "Hide answers" : "Review answers"}</button>
      {open && (
        <div className="flex flex-col gap-2 pop" style={{ marginTop: 8 }}>
          {rows.map((r, i) => (
            <div key={i} className="card" style={{ padding: 14, borderColor: theory ? undefined : r.ok ? "var(--ok)" : "var(--tail)" }}>
              <div className="flex gap-2">
                {!theory && <Icon name={r.ok ? "check" : "close"} size={18} sw={3.2} style={{ color: r.ok ? "var(--ok)" : "var(--tail)", marginTop: 2 }} />}
                <p className="sm b8" style={{ flex: 1, whiteSpace: "pre-wrap" }}>{i + 1}. {r.question_text}</p>
              </div>
              {theory ? (
                <>
                  {r.selected && <p className="xs mu" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}><b>Your answer:</b> {r.selected}</p>}
                  <p className="xs" style={{ marginTop: 8, whiteSpace: "pre-wrap", lineHeight: 1.5 }}><b>Marking guide ({r.correct_answer}):</b>{"\n"}{r.explanation}</p>
                </>
              ) : (
                <>
                  {!r.ok && <p className="xs" style={{ marginTop: 8, color: "var(--tail)" }}><b>You said {r.selected || "nothing"}:</b> {optText(r.options, r.selected)}</p>}
                  <p className="xs" style={{ marginTop: 6, color: "var(--ok)" }}><b>Answer {r.correct_answer}:</b> {optText(r.options, r.correct_answer)}</p>
                  {r.explanation && <p className="xs mu" style={{ marginTop: 6, lineHeight: 1.45 }}>{r.explanation}</p>}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
