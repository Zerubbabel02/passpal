"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { BottomSheet } from "@/components/Sheet";
import { ymd } from "@/lib/greetings";
import { pop, buzz } from "@/lib/sound";

type Q = { id: string; question_text: string; options: unknown; correct_answer: string | null; explanation: string | null; topic_tag: string | null };
type Saved = { i: number; picks: Record<string, string>; secs: number };
const LETTERS = ["A", "B", "C", "D", "E"];

// Options may be saved as {A: "...", B: "..."} (v2) or as a list (v1). Both become [letter, text] pairs.
function optionsOf(q: Q): [string, string][] {
  const o = q.options;
  if (Array.isArray(o)) return o.map((t, i) => [LETTERS[i], String(t).replace(/^[A-E][.)]\s*/, "")]);
  if (o && typeof o === "object") return Object.entries(o as Record<string, string>).sort(([a], [b]) => a.localeCompare(b));
  return [];
}
function correctLetter(q: Q) {
  const c = (q.correct_answer || "").trim();
  if (/^[A-E]$/i.test(c)) return c.toUpperCase();
  const m = c.match(/^([A-E])[.)]/i);
  if (m) return m[1].toUpperCase();
  return optionsOf(q).find(([, t]) => t.trim().toLowerCase() === c.toLowerCase())?.[0] ?? "";
}

// Taking a quiz (blueprint p.16): one question per screen, then a feedback sheet.
export default function Take({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const router = useRouter();
  const [qs, setQs] = useState<Q[] | null>(null);
  const [theory, setTheory] = useState(false);
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [secs, setSecs] = useState(0);
  const [sound, setSound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const key = `pp-quiz-${id}`;
  const started = useRef(false);

  useEffect(() => {
    (async () => {
      const [{ data: set }, { data }, { data: { user } }] = await Promise.all([
        sb.from("cbt_sets").select("question_type").eq("id", id).maybeSingle(),
        sb.from("cbt_questions").select("id,question_text,options,correct_answer,explanation,topic_tag").eq("cbt_set_id", id).order("order_index"),
        sb.auth.getUser(),
      ]);
      setTheory(set?.question_type === "theory");
      setQs((data ?? []) as Q[]);
      if (user) sb.from("profiles").select("sound_on").eq("id", user.id).maybeSingle().then(({ data: p }) => setSound(!!p?.sound_on));
      try {
        const s: Saved | null = JSON.parse(localStorage.getItem(key) || "null");
        if (s) { setI(s.i); setPicks(s.picks); setSecs(s.secs); }
      } catch {}
      started.current = true;
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Timer, and save progress so closing (or a dropped connection) never costs the quiz.
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!started.current || !qs?.length) return;
    try {
      localStorage.setItem(key, JSON.stringify({ i, picks, secs } satisfies Saved));
      localStorage.setItem("pp-resume", JSON.stringify({ href: `/practice/take/${id}`, label: `Question ${i + 1} of ${qs.length}` }));
    } catch {}
  }, [i, picks, secs, qs, id, key]);

  if (qs === null) return <main className="pgf"><div className="shim" style={{ height: 14, borderRadius: 7 }} /><div className="shim" style={{ height: 120, borderRadius: 22, marginTop: 30 }} /></main>;
  if (!qs.length) return <main className="pgf"><p className="mu text-center" style={{ marginTop: 60 }}>This quiz has no questions.</p><Link href="/home" className="btn" style={{ marginTop: 20 }}>Back home</Link></main>;

  const q = qs[i];
  const opts = optionsOf(q);
  const right = correctLetter(q);
  const pick = picks[q.id] ?? "";
  const isRight = !theory && pick === right;
  const last = i === qs.length - 1;

  function check() {
    setChecked(true);
    if (theory) return;
    if (sound) pop(pick === right ? "right" : "wrong");
    buzz(pick === right ? 15 : 40);
  }

  async function next() {
    setChecked(false);
    if (!last) { setI(i + 1); return; }
    setSaving(true); setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const score = theory ? 0 : qs!.filter((x) => (picks[x.id] ?? "") === correctLetter(x)).length;
    const total = theory ? 0 : qs!.length;
    const { data: att, error } = await sb.from("cbt_attempts").insert({ user_id: user.id, cbt_set_id: id, score, total }).select("id").single();
    if (error || !att) { setErr("Couldn't save your result. Check your connection and tap Finish again."); setSaving(false); return; }
    await sb.from("cbt_attempt_answers").insert(qs!.map((x) => ({
      attempt_id: att.id, cbt_question_id: x.id, selected_answer: picks[x.id] ?? null, is_correct: theory ? null : (picks[x.id] ?? "") === correctLetter(x),
    })));
    await fetch("/api/record-practice", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attemptId: att.id, seconds: secs, day: ymd(new Date()) }) }).catch(() => {});
    if (sound) pop("done");
    try { localStorage.removeItem(key); localStorage.removeItem("pp-resume"); } catch {}
    router.replace(`/practice/results/${att.id}`);
  }

  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return (
    <main className="pgf flex flex-col" style={{ paddingBottom: 30 }}>
      <div className="flex items-center gap-3" style={{ height: 44 }}>
        <Link href="/home" className="fa tap" aria-label="Close and save progress"><Icon name="close" size={26} sw={3} /></Link>
        <div className="bar" style={{ flex: 1 }}><i style={{ width: `${((i + (checked ? 1 : 0)) / qs.length) * 100}%` }} /></div>
        <span className="pill" style={{ height: 32, fontSize: 14, padding: "0 10px" }}><Icon name="clock" size={15} sw={2.6} style={{ color: "var(--sky)" }} />{mm}</span>
      </div>
      <div className="flex gap-2" style={{ marginTop: 18 }}>
        <span className="tag v">Question {i + 1} of {qs.length}</span>
        <span className="tag">{theory ? "Theory" : "Objective"}</span>
        {q.topic_tag && <span className="tag">{q.topic_tag}</span>}
      </div>
      <h1 className="f" style={{ fontSize: 23, fontWeight: 700, lineHeight: 1.22, marginTop: 12, whiteSpace: "pre-wrap" }}>{q.question_text}</h1>

      {theory ? (
        <div style={{ marginTop: 18 }}>
          <textarea className="inp" style={{ minHeight: 180 }} placeholder="Jot your answer here (optional), then check it against the marking guide."
            value={pick} onChange={(e) => setPicks({ ...picks, [q.id]: e.target.value })} disabled={checked} />
        </div>
      ) : (
        <div className="flex flex-col gap-3" style={{ marginTop: 18 }}>
          {opts.map(([l, t]) => {
            const sel = pick === l;
            const show = checked && (l === right || sel);
            const col = show ? (l === right ? "var(--ok)" : "var(--tail)") : sel ? "var(--sky)" : undefined;
            return (
              <button key={l} disabled={checked} onClick={() => setPicks({ ...picks, [q.id]: l })}
                className={`card flex items-center gap-3${checked && l === right ? " bounce" : ""}${checked && sel && l !== right ? " shake" : ""}`}
                style={{ padding: "12px 14px", borderColor: col, background: col ? `color-mix(in srgb, ${col} 12%, var(--card))` : undefined }}>
                <span className="av f" style={{ width: 30, height: 30, border: `2px solid ${col || "var(--cb)"}`, color: col || "var(--muted)", fontWeight: 700, fontSize: 14 }}>{l}</span>
                <span className="b8 fx" style={{ flex: 1, fontSize: 15 }}>{t}</span>
              </button>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: "auto", paddingTop: 24 }}>
        {err && <p className="xs b8" style={{ color: "var(--tail)", marginBottom: 8 }}>{err}</p>}
        {saving ? <button className="btn" disabled>Saving your result...</button>
          : !checked ? <button className="btn" disabled={!theory && !pick} onClick={check}>{theory ? "Show marking guide" : "Check"}</button>
          : <button className="btn" onClick={next}>{last ? "Finish" : "Continue"}</button>}
      </div>

      <BottomSheet open={checked && !saving} style={{
        background: theory ? "var(--card)" : `color-mix(in srgb, ${isRight ? "var(--ok)" : "var(--tail)"} 14%, var(--card))`,
        borderTop: `3px solid ${theory ? "var(--grape)" : isRight ? "var(--ok)" : "var(--tail)"}`, maxHeight: "75dvh", overflowY: "auto" }}>
        <div className="flex items-center gap-3">
          <Kiki mood={theory ? "happy" : isRight ? "cheer" : "worry"} size={84} className={isRight ? "bounce" : ""} />
          <div style={{ flex: 1 }}>
            <p className="f" style={{ fontSize: 22, fontWeight: 700, color: theory ? "var(--grape)" : isRight ? "var(--ok)" : "var(--tail)" }}>
              {theory ? "Marking guide" : isRight ? "Nice, that's right!" : "Not quite"}
            </p>
            <p className="xs b8 mu">{theory ? `${q.correct_answer || ""} · compare your answer` : isRight ? "+4 XP, keep the run going" : `The answer is ${right}: ${opts.find(([l]) => l === right)?.[1] ?? ""}`}</p>
          </div>
        </div>
        {q.explanation && <p className="sm" style={{ marginTop: 12, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{q.explanation}</p>}
        <button className={`btn${!theory && !isRight ? " tail" : ""}`} style={{ marginTop: 16 }} onClick={next}>{last ? "Finish" : "Continue"}</button>
      </BottomSheet>
    </main>
  );
}
