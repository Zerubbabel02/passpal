"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import SourcePicker, { useSource } from "@/components/SourcePicker";
import { PageHead } from "@/components/Sheet";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";

// Make a quiz (blueprint p.16): source, type, difficulty, count, one button.
export default function Generate() {
  const router = useRouter();
  const { src, setSrc, ready } = useSource();
  const [type, setType] = useState<"objective" | "theory">("objective");
  const [diff, setDiff] = useState("mixed");
  const [n, setN] = useState(10);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go() {
    if (src.text.trim().length < 40) { setErr("Choose some notes first (at least a paragraph)."); return; }
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/generate-cbt", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceText: src.text, courseId: src.courseId || null, handoutId: src.handoutId, numQuestions: n, difficulty: diff, questionType: type }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Couldn't make the quiz.");
      router.replace(`/practice/take/${d.cbtSetId}`);
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : "You're offline. Making a quiz needs a connection.");
      setBusy(false);
    }
  }

  if (busy) return (
    <main className="pgf flex flex-col items-center justify-center text-center">
      <div className="bob"><Kiki mood="happy" size={170} cap /></div>
      <h1 className="h1" style={{ marginTop: 10 }}>Writing your questions...</h1>
      <p className="mu" style={{ marginTop: 8, maxWidth: 280 }}>Kiki is reading your notes and setting {n} {type} questions. This takes about 10 to 30 seconds.</p>
      <div className="bar" style={{ width: 200, marginTop: 20 }}><i className="shim" style={{ width: "100%" }} /></div>
    </main>
  );

  return (
    <main className="pgf flex flex-col gap-4" style={{ paddingBottom: 30 }}>
      <PageHead title="Make a quiz" back="/home" close />
      {ready ? <SourcePicker src={src} setSrc={setSrc} /> : <div className="shim" style={{ height: 76, borderRadius: 22 }} />}
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Question type</p>
        <div className="seg"><button className={type === "objective" ? "on" : ""} onClick={() => setType("objective")}>Objective</button><button className={type === "theory" ? "on" : ""} onClick={() => setType("theory")}>Theory</button></div>
      </div>
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Difficulty</p>
        <div className="flex gap-2 flex-wrap">{["easy", "medium", "hard", "mixed"].map((d) => <button key={d} className={`chip${diff === d ? " on" : ""}`} onClick={() => setDiff(d)}>{d[0].toUpperCase() + d.slice(1)}</button>)}</div>
      </div>
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>How many questions</p>
        <div className="card flex items-center justify-between" style={{ padding: "8px 10px" }}>
          <button className="ib" style={{ width: 40, height: 40 }} onClick={() => setN((x) => Math.max(5, x - 5))} disabled={n <= 5} aria-label="Fewer"><Icon name="minus" size={20} sw={3} /></button>
          <span className="f" style={{ fontSize: 30, fontWeight: 700 }}>{n}</span>
          <button className="ib" style={{ width: 40, height: 40, color: "var(--p)", borderColor: "var(--p)" }} onClick={() => setN((x) => Math.min(30, x + 5))} disabled={n >= 30} aria-label="More"><Icon name="plus" size={20} sw={3} /></button>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Kiki mood="happy" size={56} />
        <p className="xs mu b8" style={{ flex: 1 }}>I only use your notes, so every question stays on your syllabus.</p>
      </div>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" style={{ marginTop: 4 }} disabled={!ready || !src.text} onClick={go}>Generate {n} questions</button>
    </main>
  );
}
