"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import FilePick from "@/components/FilePick";
import { PageHead } from "@/components/Sheet";
import { Kiki } from "@/components/Kiki";
import { ymd } from "@/lib/greetings";

// Essay practice, step 2: answer by typing, or snap a photo of your handwriting.
export default function EssayAnswer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const router = useRouter();
  const [q, setQ] = useState<{ question_text: string; max_marks: number } | null>(null);
  const [text, setText] = useState("");
  const [start] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const key = `pp-essay-${id}`;

  useEffect(() => {
    sb.from("essay_questions").select("question_text,max_marks").eq("id", id).maybeSingle().then(({ data }) => setQ(data));
    try { setText(localStorage.getItem(key) || ""); } catch {}
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(key, text); } catch {} }, [text, key]);

  async function submit() {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/mark-essay", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ essayQuestionId: id, answerText: text, seconds: Math.round((Date.now() - start) / 1000), day: ymd(new Date()) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Couldn't mark that.");
      try { localStorage.removeItem(key); } catch {}
      router.replace(`/practice/essay/result/${d.submissionId}`);
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : "You're offline. Your answer is saved here; submit when you're back online.");
      setBusy(false);
    }
  }

  if (busy) return (
    <main className="pgf flex flex-col items-center justify-center text-center">
      <div className="bob"><Kiki mood="remind" size={170} /></div>
      <h1 className="h1" style={{ marginTop: 10 }}>Marking your answer...</h1>
      <p className="mu" style={{ marginTop: 8, maxWidth: 280 }}>Kiki is checking it point by point against the marking guide.</p>
    </main>
  );

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <main className="pgf flex flex-col gap-3">
      <PageHead title="Essay practice" back="/home" close />
      {q ? (
        <>
          <span className="tag v" style={{ alignSelf: "flex-start" }}>Worth {q.max_marks} marks</span>
          <div className="card" style={{ padding: 16, borderColor: "var(--grape)", background: "color-mix(in srgb, var(--grape) 9%, var(--card))", boxShadow: "none" }}>
            <p className="f" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.3, whiteSpace: "pre-wrap" }}>{q.question_text}</p>
          </div>
        </>
      ) : <div className="shim" style={{ height: 110, borderRadius: 22 }} />}
      <textarea className="inp" style={{ minHeight: 240 }} placeholder="Write your answer here. Aim for clear points, like you would in the exam." value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex items-center justify-between gap-2">
        <span className="xs mu b8">{words} words · saved on this phone</span>
        <FilePick label="Snap handwritten answer" icon="camera" accept="image/*" capture onText={(t) => setText((p) => (p ? p + "\n\n" : "") + t)} />
      </div>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn grape" style={{ marginTop: "auto" }} disabled={words < 3} onClick={submit}>Submit for marking</button>
    </main>
  );
}
