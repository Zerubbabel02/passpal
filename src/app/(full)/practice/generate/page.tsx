"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SourcePicker, { useSource } from "@/components/SourcePicker";
import { PageHead } from "@/components/Sheet";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { GoPremium, usePlan } from "@/components/Plan";
import { MOST, mostFor } from "@/lib/premium";
import { isLong, pickedNames } from "@/components/PartPicker";

const TOPICS = ["Nigeria's current affairs", "Shoe brands", "World capitals", "AFCON history", "First aid basics", "Nigerian history"];

// Make a quiz (blueprint p.16): from your notes, or on any topic you type (no file needed), then type,
// difficulty, count, one button. For a topic Kiki writes a fact sheet first, searching the web for current affairs.
export default function Generate() {
  const router = useRouter();
  const { src, setSrc, ready } = useSource();
  const [n, setN] = useState(10);
  const [mode, setMode] = useState<"notes" | "topic">("notes");
  const [topic, setTopic] = useState("");
  // Arriving from a handout, a course or Kiki keeps "My notes"; ?topic=... opens "Any topic".
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.has("topic")) { setMode("topic"); setTopic(q.get("topic")!.slice(0, 300)); }
    if (q.get("n") === "5") setN(5); // a new student's first quiz (Home, First steps)
  }, []);
  const [type, setType] = useState<"objective" | "theory">("objective");
  const [diff, setDiff] = useState("mixed");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false); // a Free limit ran out
  const [made, setMade] = useState(""); // a quiz from a long handout is ready: show what it covers before starting
  // 5 to 30 questions, or what the student's plan allows once payments are open.
  const plan = usePlan(), most = mostFor(plan)[type];
  useEffect(() => { setN((x) => Math.min(x, most)); }, [most]);

  const long = isLong(src), some = pickedNames(src);

  async function go() {
    if (mode === "notes" && src.text.trim().length < 40) { setErr("Choose some notes first (at least a paragraph), or switch to Any topic."); return; }
    if (mode === "topic" && topic.trim().length < 3) { setErr("Type what the quiz should be about."); return; }
    setBusy(true); setErr(""); setOver(false);
    try {
      const res = await fetch("/api/generate-cbt", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "topic"
          ? { topic: topic.trim(), numQuestions: n, difficulty: diff, questionType: type }
          : { sourceText: src.text, title: long && some ? `${src.title}: ${some}` : null, parts: long && src.handoutId ? src.pick : null, courseId: src.courseId || null, handoutId: src.handoutId, numQuestions: n, difficulty: diff, questionType: type }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setOver(!!d.premium); throw new Error(d.error || "Couldn't make the quiz."); }
      if (mode === "notes" && long) { setMade(d.cbtSetId); setBusy(false); return; }
      router.replace(`/practice/take/${d.cbtSetId}`);
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : "You're offline. Making a quiz needs a connection.");
      setBusy(false);
    }
  }

  if (busy) return (
    <main className="pgf flex flex-col items-center justify-center text-center">
      <div className="bob"><Kiki mood="happy" size={170} cap /></div>
      <h1 className="h1" style={{ marginTop: 10 }}>{mode === "notes" && long ? `Reading ${some || "the whole handout"}...` : "Writing your questions..."}</h1>
      <p className="mu" style={{ marginTop: 8, maxWidth: 300 }}>{mode === "topic"
        ? <>Kiki is looking into &ldquo;{topic.trim()}&rdquo; and setting {n} {type} questions. This takes about 20 to 40 seconds.</>
        : long ? <>Kiki is setting {n} {type} questions, from every part you picked. This takes about 20 to 40 seconds.</>
        : <>Kiki is reading your notes and setting {n} {type} questions. This takes about 10 to 30 seconds.</>}</p>
      <div className="bar" style={{ width: 200, marginTop: 20 }}><i className="shim" style={{ width: "100%" }} /></div>
    </main>
  );

  if (made) return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Your quiz is ready" back="/home" close />
      <div className="card" style={{ padding: 14, borderColor: "var(--p)", background: "var(--pt)" }}>
        <p className="h3">{src.title} · {n} questions</p>
        <p className="sm mu b7" style={{ marginTop: 4 }}>From: {some || "the whole handout"}</p>
      </div>
      <div className="card" style={{ padding: 14 }}>
        <p className="h3" style={{ marginBottom: 4 }}>{src.handoutId ? "Handout covered so far" : "In this quiz"}</p>
        {src.names?.map((x, i) => {
          const on = src.pick?.includes(i) || src.done?.includes(i);
          return <p key={i} className="sm b8 flex items-center gap-2" style={{ padding: "7px 0", color: on ? undefined : "var(--muted)" }}>
            <span className="ptk-c" aria-hidden="true" style={{ ["--c" as string]: "var(--p)" }} data-on={on || undefined}>{on && <Icon name="check" size={15} sw={3.6} />}</span>{x}{on ? "" : ": not yet"}</p>;
        })}
      </div>
      <button className="btn" style={{ marginTop: "auto" }} onClick={() => router.replace(`/practice/take/${made}`)}>Start quiz</button>
    </main>
  );

  return (
    <main className="pgf flex flex-col gap-4" style={{ paddingBottom: 30 }}>
      <PageHead title="Make a quiz" back="/home" close />
      <div className="seg">
        <button className={mode === "notes" ? "on" : ""} onClick={() => { setMode("notes"); setErr(""); }}>My notes</button>
        <button className={mode === "topic" ? "on" : ""} onClick={() => { setMode("topic"); setErr(""); }}>Any topic</button>
      </div>
      {mode === "topic" ? (
        <div className="flex flex-col gap-2">
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>What should the quiz be about?</p>
            <textarea className="inp" rows={3} maxLength={300} style={{ minHeight: 96, lineHeight: 1.45 }} autoFocus
              placeholder="e.g. Nigeria's current affairs this month, famous shoe brands, the human heart" value={topic} onChange={(e) => setTopic(e.target.value)} /></label>
          <div className="flex gap-2 flex-wrap">{TOPICS.map((t) => (
            <button key={t} className={`chip${topic === t ? " on" : ""}`} style={{ height: 32, fontSize: 12.5 }} onClick={() => setTopic(t)}>{t}</button>
          ))}</div>
        </div>
      ) : ready ? <SourcePicker src={src} setSrc={setSrc} /> : <div className="shim" style={{ height: 76, borderRadius: 22 }} />}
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
          <button className="ib" style={{ width: 40, height: 40 }} onClick={() => setN((x) => Math.max(5, x - (x > 30 ? 10 : 5)))} disabled={n <= 5} aria-label="Fewer"><Icon name="minus" size={20} sw={3} /></button>
          <span className="f" style={{ fontSize: 30, fontWeight: 700 }}>{n}</span>
          <button className="ib" style={{ width: 40, height: 40, color: "var(--p)", borderColor: "var(--p)" }} onClick={() => setN((x) => Math.min(most, x + (x >= 30 ? 10 : 5)))} disabled={n >= most} aria-label="More"><Icon name="plus" size={20} sw={3} /></button>
        </div>
        {plan === "free" && n >= most && <p className="xs mu b8" style={{ marginTop: 6 }}>Free goes up to {most} questions. Premium goes up to {MOST.premium[type]}.</p>}
      </div>
      <div className="flex items-center gap-3">
        <Kiki mood="happy" size={56} />
        <p className="xs mu b8" style={{ flex: 1 }}>{mode === "topic"
          ? "Type anything. For news and current affairs I check the web first, so the questions are up to date."
          : "I only use your notes, so every question stays on your syllabus."}</p>
      </div>
      {err && (over ? <GoPremium text={err} /> : <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>)}
      <button className="btn" style={{ marginTop: 4 }} disabled={mode === "topic" ? topic.trim().length < 3 : !ready || !src.text} onClick={go}>{mode === "notes" && long && src.pick?.length ? `Make a quiz from ${some ? `${src.pick.length} part${src.pick.length === 1 ? "" : "s"}` : "all of it"}` : `Generate ${n} questions`}</button>
    </main>
  );
}
