"use client";
import { useState } from "react";

// "Review": the question, your answer and the full marking guide.
export default function EssayReview({ question, answer, guide }: { question: string; answer: string; guide: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <button className="btn sec" onClick={() => setOpen((o) => !o)}>{open ? "Hide review" : "Review question and answer"}</button>
      {open && (
        <div className="card pop flex flex-col gap-3" style={{ padding: 14, marginTop: 8 }}>
          <div><p className="xs mu b9">Question</p><p className="sm b8" style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>{question}</p></div>
          <div><p className="xs mu b9">Your answer</p><p className="sm" style={{ marginTop: 4, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{answer}</p></div>
          <div><p className="xs mu b9">Marking guide</p><p className="sm" style={{ marginTop: 4, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{guide}</p></div>
        </div>
      )}
    </div>
  );
}
