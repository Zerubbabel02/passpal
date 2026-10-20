"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Kiki, KikiFace } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import Markdown from "@/components/Markdown";
import FilePick from "@/components/FilePick";
import { pickGreeting, ymd, daysBetween, type Tone } from "@/lib/greetings";

type Msg = { id: string; role: string; content: string; created_at?: string };
type Course = { id: string; code: string; name: string };

// Stars for the dark-mode night sky behind Kiki.
const STARS = Array.from({ length: 28 }, (_, i) => [(i * 47) % 100, (i * 29) % 70 + 2, i % 3 === 0 ? 1.6 : 1]);

export default function KikiTab() {
  const sb = createClient();
  const router = useRouter();
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [tone, setTone] = useState<Tone>("chill");
  const [g, setG] = useState({ line: "Hi there", sub: "What are we cracking today?" });
  const [showAll, setShowAll] = useState(false);
  const [listening, setListening] = useState(false);
  const [canTalk, setCanTalk] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Course list, greeting and preferences.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("course");
    if (q) setCourseId(q);
    setCanTalk("webkitSpeechRecognition" in window || "SpeechRecognition" in window);
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const [{ data: p }, { data: pcs }] = await Promise.all([
        sb.from("profiles").select("display_name,full_name,kiki_tone,greetings_on,last_practiced_date,streak_count").eq("id", user.id).maybeSingle(),
        sb.from("profile_courses").select("*, courses(id,code,name)").eq("profile_id", user.id),
      ]);
      const mine = ((pcs ?? []) as { exam_date?: string | null; courses: Course | Course[] }[])
        .map((r) => ({ c: Array.isArray(r.courses) ? r.courses[0] : r.courses, exam: r.exam_date ?? null }))
        .filter((r) => r.c);
      if (mine.length) setCourses(mine.map((r) => r.c));
      else sb.from("courses").select("id,code,name").order("code").then(({ data }) => data && setCourses(data as Course[]));
      if (!p) return;
      const n = new Date(), t = ymd(n);
      const name = p.display_name || (p.full_name || "").split(" ")[0] || "there";
      const exams = mine.filter((r) => r.exam).map((r) => ({ code: r.c.code, days: daysBetween(t, r.exam!) })).filter((e) => e.days >= 0).sort((a, b) => a.days - b.days);
      const tn = ((p.kiki_tone as Tone) || "chill");
      setTone(tn);
      setG(pickGreeting({
        name, hour: n.getHours(), dow: n.getDay(), tone: tn, on: p.greetings_on !== false, exam: exams[0] ?? null,
        streak: p.streak_count ?? 0, practicedToday: p.last_practiced_date === t,
        daysAway: p.last_practiced_date ? daysBetween(p.last_practiced_date, t) : 0,
      }));
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Messages for this course since the last "new chat" (or all of them, from history).
  useEffect(() => {
    let since = "1970-01-01";
    try { since = showAll ? since : localStorage.getItem("pp-chat-since") || since; } catch {}
    let q = sb.from("chat_messages").select("id, role, content, created_at").gt("created_at", since).order("created_at").limit(200);
    q = courseId ? q.eq("course_id", courseId) : q.is("course_id", null);
    q.then(({ data }) => setMsgs((data as Msg[]) ?? []));
  }, [courseId, showAll]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);
  useEffect(() => {
    const el = box.current;
    if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 140) + "px"; }
  }, [input]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    setInput(""); setErr(""); setNote(""); setBusy(true);
    const history = msgs.map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { id: "l" + Date.now(), role: "user", content: t }]);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: t, courseId: courseId || null, history, tone, day: ymd(new Date()) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Something went wrong.");
      setMsgs((m) => [...m, { id: "r" + Date.now(), role: "assistant", content: d.reply }]);
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : "You're offline. Chat needs a connection.");
    }
    setBusy(false);
  }

  function newChat() {
    try { localStorage.setItem("pp-chat-since", new Date().toISOString()); } catch {}
    setShowAll(false); setMsgs([]); setErr(""); setNote("");
  }

  const lastAi = [...msgs].reverse().find((m) => m.role === "assistant");
  async function save(text: string) {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    const title = (msgs.filter((m) => m.role === "user").pop()?.content || "Kiki's notes").slice(0, 60);
    const { error } = await sb.from("handouts").insert({ user_id: user.id, course_id: courseId || null, title, extracted_text: text });
    setNote(error ? "Couldn't save that. Try again." : "Saved to My handouts.");
  }
  function quizMe(text: string) {
    try { sessionStorage.setItem("pp-source", text); } catch {}
    router.push(`/practice/generate?src=session${courseId ? `&course=${courseId}` : ""}`);
  }

  function talk() {
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const R = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!R) return;
    const r = new R();
    r.lang = "en-NG";
    r.interimResults = false;
    r.onresult = (e) => setInput((v) => (v ? v + " " : "") + e.results[0][0].transcript);
    r.onend = () => setListening(false);
    setListening(true);
    r.start();
  }

  const code = courses.find((c) => c.id === courseId)?.code;
  const ideas: [string, string, string, () => void][] = [
    ["spark", code ? `Explain the key ideas of ${code} like I'm new` : "Explain a topic like I'm new", "var(--grape)", () => send(code ? `Explain the key ideas of ${code} like I'm new to it.` : "Explain a topic I'm struggling with like I'm new to it. Ask me which topic first.")],
    ["target", `Quiz me on ${code || courses[0]?.code || "my course"}, 10 questions`, "var(--p)", () => send(`Quiz me on ${code || courses[0]?.code || "my course"}: 10 questions, one at a time.`)],
    ["pencil", "Mark my essay answer", "var(--sky)", () => router.push("/practice/essay")],
  ];

  return (
    <main style={{ position: "relative", minHeight: "100dvh", paddingBottom: 190, isolation: "isolate", overflowX: "clip", ["--dockw" as string]: "820px" }}>
      <div className="kbg" /><div className="kglow" />
      <svg className="stars" width="100%" height="520" aria-hidden>
        {STARS.map(([x, y, r], i) => <circle key={i} cx={`${x}%`} cy={`${y}%`} r={r} fill="#fff" opacity={0.5} />)}
      </svg>
      <svg style={{ position: "absolute", top: 300, left: 0, zIndex: -1 }} width="100%" height="80" viewBox="0 0 400 80" preserveAspectRatio="none" aria-hidden>
        <path d="M0 70 Q200 -10 400 70" stroke="var(--muted)" strokeOpacity=".25" strokeWidth="2" strokeDasharray="4 8" fill="none" />
      </svg>

      {/* The chat itself sits in a centred column; the sky backdrop stays full width. */}
      <div style={{ maxWidth: 820, margin: "0 auto" }}>
      <div className="flex items-center justify-between" style={{ padding: "calc(env(safe-area-inset-top,0px) + 14px) 16px 8px", gap: 8 }}>
        <label className="pill" style={{ fontFamily: "Nunito", fontSize: 14, fontWeight: 800, position: "relative", gap: 6, maxWidth: "62%" }}>
          <Icon name="book" size={17} sw={2.6} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{code || "General"}</span>
          <Icon name="chevd" size={14} sw={3} />
          <select aria-label="Course" value={courseId} onChange={(e) => { setCourseId(e.target.value); setShowAll(false); }}
            style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}>
            <option value="">General</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <button className="ib" style={{ width: 42, height: 42 }} aria-label="Earlier messages" onClick={() => setShowAll(true)}><Icon name="history" size={19} /></button>
          <button className="ib" style={{ width: 42, height: 42 }} aria-label="New chat" onClick={newChat}><Icon name="edit" size={19} /></button>
        </div>
      </div>

      {msgs.length === 0 ? (
        <div className="flex flex-col items-center" style={{ padding: "0 20px" }}>
          <div className="bob" style={{ marginTop: 6 }}><Kiki mood="wave" size={180} /></div>
          <h1 className="f text-center fadein" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.12, marginTop: 6 }}>{g.line}</h1>
          <p className="mu text-center fadein" style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>{g.sub}</p>
          <div className="w-full grid gap-2 md:grid-cols-2" style={{ marginTop: 26 }}>
            {ideas.map(([ic, t, col, go]) => (
              <button key={t} className="card flex items-center gap-3" style={{ padding: "12px 14px" }} onClick={go}>
                <span className="ico-t" style={{ width: 36, height: 36, borderRadius: 12, background: `color-mix(in srgb, ${col} 16%, var(--card))`, color: col, boxShadow: "none" }}>
                  <Icon name={ic} size={18} sw={2.6} />
                </span>
                <span className="sm b8 fx">{t}</span>
              </button>
            ))}
          </div>
          {showAll && <p className="xs mu" style={{ marginTop: 14 }}>No earlier messages for this course yet.</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3" style={{ padding: "8px 16px" }}>
          {msgs.map((m) => m.role === "user" ? (
            <div key={m.id} className="pop" style={{ alignSelf: "flex-end", maxWidth: "82%", background: "var(--p)", color: "var(--onp)", padding: "10px 14px",
              borderRadius: "18px 18px 4px 18px", boxShadow: "0 3px 0 var(--pd)", fontWeight: 700, fontSize: 15, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
              {m.content}
            </div>
          ) : (
            <div key={m.id} className="flex gap-2 pop" style={{ alignItems: "flex-start", maxWidth: "92%" }}>
              <KikiFace size={34} />
              <div className="card" style={{ padding: "10px 14px", borderRadius: "4px 18px 18px 18px", fontSize: 15, minWidth: 0, borderBottomWidth: 3 }}>
                <Markdown text={m.content} />
              </div>
            </div>
          ))}
          {lastAi && !busy && msgs[msgs.length - 1]?.role === "assistant" && (
            <div className="flex gap-2 flex-wrap" style={{ marginLeft: 42 }}>
              <button className="chip on" style={{ height: 32, fontSize: 12.5, borderColor: "var(--grape)", color: "var(--grape)", background: "color-mix(in srgb, var(--grape) 12%, var(--card))" }} onClick={() => quizMe(lastAi.content)}>Quiz me on this</button>
              <button className="chip" style={{ height: 32, fontSize: 12.5 }} onClick={() => send("Explain that more simply, like I'm new to it.")}>Explain simpler</button>
              <button className="chip" style={{ height: 32, fontSize: 12.5 }} onClick={() => save(lastAi.content)}>Save to library</button>
            </div>
          )}
          {busy && <div className="flex gap-2 items-center"><KikiFace size={34} /><div className="card flat typing" style={{ padding: "10px 14px", borderRadius: 18 }}><i /><i /><i /></div></div>}
          {(err || note) && <p className="xs text-center" style={{ color: err ? "var(--tail)" : "var(--p)", fontWeight: 800 }}>{err || note}</p>}
          <div ref={end} />
        </div>
      )}
      {msgs.length === 0 && err && <p className="xs text-center" style={{ color: "var(--tail)", margin: "12px 20px 0", fontWeight: 800 }}>{err}</p>}
      </div>

      <div className="dock" style={{ bottom: "calc(env(safe-area-inset-bottom,0px) + var(--above-tabs))", padding: "0 12px" }}>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="card flex items-end gap-2" style={{ padding: 6, borderRadius: 26, borderBottomWidth: 4 }}>
          <AttachButton onText={(t) => setInput((v) => (v ? v + "\n\n" : "") + "Help me understand these notes:\n" + t.slice(0, 6000))} />
          <textarea ref={box} rows={1} className="fx" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask Kiki anything"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(input); } }}
            style={{ flex: 1, background: "transparent", border: 0, outline: "none", resize: "none", padding: "10px 4px", fontSize: 15, fontWeight: 700, maxHeight: 140, lineHeight: 1.35 }} />
          {canTalk && !input.trim() && (
            <button type="button" className="av" onClick={talk} aria-label="Speak" style={{ width: 42, height: 42, color: listening ? "var(--tail)" : "var(--muted)" }}>
              <Icon name="mic" size={20} />
            </button>
          )}
          <button className="av" disabled={busy || !input.trim()} aria-label="Send"
            style={{ width: 42, height: 42, background: input.trim() && !busy ? "var(--grape)" : "var(--track)", color: input.trim() && !busy ? "#fff" : "var(--faint)" }}>
            <Icon name="send" size={19} sw={2.5} />
          </button>
        </form>
      </div>
    </main>
  );
}

type SpeechRec = { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void; onend: () => void };

// The "+" in the composer: attach a PDF or photo and Kiki reads it into the message.
function AttachButton({ onText }: { onText: (t: string) => void }) {
  return (
    <div style={{ flex: "none" }} className="kiki-attach">
      <FilePick label="" icon="plus" compact onText={onText} />
      <style>{`.kiki-attach .chip{width:42px;height:42px;padding:0;justify-content:center;border-color:var(--cb)!important;color:var(--muted)!important;background:var(--track)}`}</style>
    </div>
  );
}
