"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import SourcePicker, { useSource } from "@/components/SourcePicker";
import { PageHead } from "@/components/Sheet";
import { GoPremium } from "@/components/Plan";
import { Kiki } from "@/components/Kiki";

// Essay practice, step 1: choose notes, and Kiki writes one theory question with a marking guide.
export default function EssayStart() {
  const router = useRouter();
  const { src, setSrc, ready } = useSource();
  const [diff, setDiff] = useState("medium");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false); // a Free limit ran out

  async function go() {
    if (src.text.trim().length < 40) { setErr("Choose some notes first (at least a paragraph)."); return; }
    setBusy(true); setErr(""); setOver(false);
    try {
      const res = await fetch("/api/generate-essay", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceText: src.text, courseId: src.courseId || null, handoutId: src.handoutId, difficulty: diff }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setOver(!!d.premium); throw new Error(d.error || "Couldn't write a question."); }
      router.replace(`/practice/essay/answer/${d.essayQuestionId}`);
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : "You're offline. This needs a connection.");
      setBusy(false);
    }
  }

  if (busy) return (
    <main className="pgf flex flex-col items-center justify-center text-center">
      <div className="bob"><Kiki mood="happy" size={170} cap /></div>
      <h1 className="h1" style={{ marginTop: 10 }}>Setting your question...</h1>
      <p className="mu" style={{ marginTop: 8, maxWidth: 280 }}>Kiki is writing a theory question and its marking guide. About 10 seconds.</p>
    </main>
  );

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Essay practice" back="/home" close />
      <p className="mu sm">Kiki sets one exam-style theory question from your notes, then marks your answer against a marking guide.</p>
      {ready ? <SourcePicker src={src} setSrc={setSrc} accent="var(--grape)" /> : <div className="shim" style={{ height: 76, borderRadius: 22 }} />}
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Difficulty</p>
        <div className="flex gap-2">{["easy", "medium", "hard"].map((d) => <button key={d} className={`chip${diff === d ? " on" : ""}`} onClick={() => setDiff(d)}>{d[0].toUpperCase() + d.slice(1)}</button>)}</div>
      </div>
      {err && (over ? <GoPremium text={err} /> : <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>)}
      <button className="btn grape" style={{ marginTop: "auto" }} disabled={!ready || !src.text} onClick={go}>Write my question</button>
    </main>
  );
}
