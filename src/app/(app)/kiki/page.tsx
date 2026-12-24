"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient, localUser } from "@/lib/supabase/client";
import { Kiki, KikiFace } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import Markdown from "@/components/Markdown";
import ChatHistory from "@/components/ChatHistory";
import KikiBackdrop from "@/components/KikiBackdrop";
import { AttachChips, SentFiles, useAttachments } from "@/components/ChatAttach";
import { pickGreeting, ymd, daysBetween, type Tone } from "@/lib/greetings";
import type { ChatAttachment, ChatCard } from "@/lib/chat";
import { ACCEPT } from "@/lib/read/kinds";
import { mergeSpeech, punctuate } from "@/lib/speech";
import { classOrSchoolCourses } from "@/lib/classCourses";
import StudyClock from "@/components/StudyClock";
import { GoPremium, usePlan } from "@/components/Plan";
import { FILES } from "@/lib/premium";

type Msg = { id: string; role: string; content: string; attachments?: ChatAttachment[] | null; card?: ChatCard | null; local?: Record<string, string> };
type Course = { id: string; code: string; name: string };
const CHAT_KEY = "pp-chat";

// Stars for the dark-mode night sky behind Kiki.
const STARS = Array.from({ length: 28 }, (_, i) => [(i * 47) % 100, (i * 29) % 70 + 2, i % 3 === 0 ? 1.6 : 1]);

// The Kiki tab. Each conversation is a chat you can go back to (history panel). Attach up to 5 PDFs and photos
// and say what you want; Kiki can also build a quiz, or a challenge for you and a buddy, from them.
export default function KikiTab() {
  const sb = createClient();
  const router = useRouter();
  const [uid, setUid] = useState("");
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(""); // a Free limit ran out: the Go Premium card
  const plan = usePlan();
  const [note, setNote] = useState("");
  const [tone, setTone] = useState<Tone>("chill");
  const [g, setG] = useState({ line: "Hi there", sub: "What are we cracking today?" });
  const [history, setHistory] = useState(false);
  const [listening, setListening] = useState(false);
  const [canTalk, setCanTalk] = useState(false);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [dockH, setDockH] = useState(200);
  const [kikiSize, setKikiSize] = useState(170);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const rec = useRef<SpeechRec | null>(null);
  const bars = useRef<(HTMLElement | null)[]>([]);
  const voice = useRef({ target: 0, shown: 0, raf: 0, stop: () => {} }); // how much voice is coming in (0 to 1)
  const files = useAttachments(uid, plan ? FILES[plan].perMessage : undefined);
  useEffect(() => () => { rec.current?.abort(); rec.current = null; voice.current.stop(); }, []);

  // The bottom bar's height decides how much room the chat and the centred greeting get.
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDockH(el.offsetHeight));
    ro.observe(el);
    setKikiSize(window.innerHeight < 700 ? 130 : 170);
    return () => ro.disconnect();
  }, []);

  // Course list, greeting, preferences, and the chat you had open last time.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("course");
    setCanTalk("webkitSpeechRecognition" in window || "SpeechRecognition" in window);
    (async () => {
      const user = await localUser(sb);
      if (!user) return;
      setUid(user.id);
      let last: string | null = null;
      try { last = localStorage.getItem(CHAT_KEY); } catch {}
      const opened = last ? await openChat(last) : null;
      if (q && opened !== q) { if (opened !== null) newChat(); setCourseId(q); }
      const [{ data: p }, { data: pcs }] = await Promise.all([
        sb.from("profiles").select("display_name,full_name,kiki_tone,greetings_on,last_practiced_date,streak_count,level").eq("id", user.id).maybeSingle(),
        sb.from("profile_courses").select("*, courses(id,code,name)").eq("profile_id", user.id),
      ]);
      const mine = ((pcs ?? []) as { exam_date?: string | null; courses: Course | Course[] }[])
        .map((r) => ({ c: Array.isArray(r.courses) ? r.courses[0] : r.courses, exam: r.exam_date ?? null }))
        .filter((r) => r.c);
      if (mine.length) setCourses(mine.map((r) => r.c));
      else classOrSchoolCourses(sb, p?.level ?? null).then(setCourses);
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

  // Opens one of your chats; returns its course ("" for General), or null if it's gone.
  async function openChat(id: string): Promise<string | null> {
    const [{ data: c }, { data: m }] = await Promise.all([
      sb.from("chats").select("id,course_id").eq("id", id).maybeSingle(),
      sb.from("chat_messages").select("id,role,content,attachments,card").eq("chat_id", id).order("created_at").limit(300),
    ]);
    if (!c) { try { localStorage.removeItem(CHAT_KEY); } catch {} return null; }
    setChatId(c.id); setCourseId(c.course_id ?? ""); setMsgs((m as Msg[]) ?? []); setErr(""); setOver(""); setNote(""); setIdeasOpen(false);
    try { localStorage.setItem(CHAT_KEY, c.id); } catch {}
    return c.course_id ?? "";
  }
  function newChat() {
    try { localStorage.removeItem(CHAT_KEY); } catch {}
    setChatId(null); setMsgs([]); setErr(""); setOver(""); setNote(""); setIdeasOpen(false);
  }
  // A different course starts a fresh chat (a chat belongs to one course).
  function pickCourse(id: string) {
    if (msgs.length) newChat();
    setCourseId(id);
  }

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);
  useEffect(() => {
    const el = box.current;
    if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 140) + "px"; }
  }, [input]);

  async function send(text: string) {
    const t = text.trim();
    const atts = files.ready;
    if ((!t && !atts.length) || busy || files.busy) return;
    const body = JSON.stringify({ chatId, message: t, courseId: courseId || null, attachments: atts, tone, day: ymd(new Date()) });
    // The server takes about 4 MB per message: several very long files have to go one or two at a time.
    if (new Blob([body]).size > 4_000_000) { setErr("These files have too much text to send together. Send them one or two at a time."); return; }
    if (rec.current) { rec.current.abort(); rec.current = null; setListening(false); voice.current.stop(); }
    setIdeasOpen(false);
    setInput(""); setErr(""); setOver(""); setNote(""); setBusy(true); setSlow(false);
    const local = Object.fromEntries(files.items.filter((i) => i.preview && i.att?.path).map((i) => [i.att!.path!, i.preview!]));
    const shown = atts.map(({ name, kind, mime, type, unit, pages, path, pics }) => ({ name, kind, mime, type, unit, pages, path, pics }));
    setMsgs((m) => [...m, { id: "l" + Date.now(), role: "user", content: t, attachments: shown.length ? shown : null, local }]);
    files.clear();
    const slowT = setTimeout(() => setSlow(true), 7000);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const d = await res.json().catch(() => ({}));
      if (!res.ok && d.premium) { setOver(d.error); setInput(t); setBusy(false); setSlow(false); clearTimeout(slowT); setMsgs((m) => m.slice(0, -1)); return; }
      if (!res.ok) throw new Error(d.error || "Something went wrong.");
      if (d.premium) setOver("Premium gives you more right away.");
      if (d.chatId && d.chatId !== chatId) { setChatId(d.chatId); try { localStorage.setItem(CHAT_KEY, d.chatId); } catch {} }
      setMsgs((m) => [...m, { id: "r" + Date.now(), role: "assistant", content: d.reply, card: d.card ?? null }]);
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : "You're offline. Chat needs a connection.");
    }
    clearTimeout(slowT);
    setBusy(false); setSlow(false);
  }

  const lastAi = [...msgs].reverse().find((m) => m.role === "assistant");
  async function save(text: string) {
    if (!uid) return;
    const title = (msgs.filter((m) => m.role === "user" && m.content).pop()?.content || "Kiki's notes").slice(0, 60);
    const { error } = await sb.from("handouts").insert({ user_id: uid, course_id: courseId || null, title, extracted_text: text });
    setNote(error ? "Couldn't save that. Try again." : "Saved to My handouts.");
  }
  function quizMe(text: string) {
    try { sessionStorage.setItem("pp-source", text); } catch {}
    router.push(`/practice/generate?src=session${courseId ? `&course=${courseId}` : ""}`);
  }

  // The listening bars: still while you're quiet, moving while you speak. On phones the speech engine has the
  // microphone (many Android phones can't share it), so the bars follow its "hearing words" signals; on
  // computers they follow your actual voice volume.
  async function startBars() {
    const v = voice.current;
    v.target = 0; v.shown = 0;
    const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    let meter: (() => number) | null = null, release = () => {};
    if (!phone && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const ctx = new AudioContext(), an = ctx.createAnalyser();
        an.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        meter = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; return Math.min(1, Math.max(0, (Math.sqrt(s / buf.length) - 0.015) * 9)); };
        release = () => { stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); };
      } catch { meter = null; }
    }
    if (!rec.current) { release(); return; } // listening already ended while the meter was starting
    const frame = (t: number) => {
      if (meter) v.target = meter(); else v.target *= 0.9; // signals from the speech engine fade unless more words come
      v.shown += (v.target - v.shown) * (v.target > v.shown ? 0.5 : 0.18);
      bars.current.forEach((b, i) => { if (b) b.style.transform = `scaleY(${(0.2 + v.shown * (0.3 + 0.5 * Math.abs(Math.sin(t / 130 + i * 1.7)))).toFixed(3)})`; });
      v.raf = requestAnimationFrame(frame);
    };
    v.raf = requestAnimationFrame(frame);
    v.stop = () => { cancelAnimationFrame(v.raf); release(); v.stop = () => {}; };
  }
  const heard = () => { voice.current.target = 1; }; // a burst of words just came in (phones)

  // Voice: the words appear in the box as you speak, without repeats; it stops by itself after about 2 seconds of
  // quiet (or tap again to stop) and then adds a full stop or question mark if the phone didn't. Tap the mic again
  // later to add more to what's already there. Nigerian English; works in Chrome on Android and Safari on iPhone.
  function talk() {
    if (rec.current) { rec.current.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const R = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!R) return;
    const r = new R();
    r.lang = "en-NG";
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    const base = input.trim();
    let quiet = 0, said = "";
    const wait = (ms: number) => { clearTimeout(quiet); quiet = window.setTimeout(() => { if (rec.current === r) r.stop(); }, ms); };
    r.onresult = (e) => {
      if (rec.current !== r) return;
      // Every piece so far, in order; mergeSpeech drops the words phones send twice (lib/speech.ts).
      said = mergeSpeech(Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript));
      setInput(base && said ? `${base} ${said}` : base || said);
      heard();
      wait(2000);
    };
    r.onspeechstart = () => heard();
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setErr("Allow the microphone for PassPal to talk to Kiki.");
      else if (e.error === "network") setErr("Voice needs a connection.");
    };
    r.onend = () => {
      clearTimeout(quiet);
      voice.current.stop();
      if (rec.current !== r) return; // sent or cancelled meanwhile
      rec.current = null; setListening(false);
      if (said) setInput(base ? `${base} ${punctuate(said)}` : punctuate(said));
    };
    rec.current = r;
    setErr(""); setListening(true);
    try { r.start(); wait(7000); startBars(); } catch { rec.current = null; setListening(false); }
  }

  const code = courses.find((c) => c.id === courseId)?.code;
  const ideas: [string, string, string, () => void][] = [
    ["spark", code ? `Explain ${code} like I'm new` : "Explain a topic like I'm new", "var(--grape)", () => send(code ? `Explain the key ideas of ${code} like I'm new to it.` : "Explain a topic I'm struggling with like I'm new to it. Ask me which topic first.")],
    ["clip", "Make a quiz from my PDF", "var(--tail)", () => { setInput("Make me a 10-question quiz from this."); setIdeasOpen(false); picker.current?.click(); }],
    ["target", `Quiz me on ${code || courses[0]?.code || "my course"}`, "var(--p)", () => send(`Quiz me on ${code || courses[0]?.code || "my course"}: 10 questions, one at a time.`)],
    ["pencil", "Mark my essay", "var(--sky)", () => router.push("/practice/essay")],
  ];
  // Suggestions sit just above the message box, one under the other: shown on a new chat, tucked behind
  // "Ideas" once it starts.
  const pills = msgs.length === 0 || ideasOpen;
  const canSend = !busy && !files.busy && (!!input.trim() || files.ready.length > 0);
  const above = `calc(${dockH}px + var(--above-tabs) + env(safe-area-inset-bottom,0px))`;

  return (
    <main style={{ position: "relative", minHeight: "100dvh", paddingBottom: `calc(${above} + 18px)`, isolation: "isolate", overflowX: "clip", ["--dockw" as string]: "820px" }}>
      <StudyClock source="kiki" />
      <div className="kbg" /><div className="kglow" />
      <svg className="stars" width="100%" height="680" style={{ height: 680 }} aria-hidden>
        {STARS.map(([x, y, r], i) => <circle key={i} cx={`${x}%`} cy={`${y}%`} r={r} fill="#fff" opacity={0.5} />)}
      </svg>

      {/* The chat itself sits in a centred column; the sky backdrop stays full width. */}
      <div style={{ maxWidth: 820, margin: "0 auto" }}>
      <div className="flex items-center justify-between" style={{ padding: "calc(env(safe-area-inset-top,0px) + 14px) 16px 8px", gap: 8 }}>
        <label className="pill" style={{ fontFamily: "Nunito", fontSize: 14, fontWeight: 800, position: "relative", gap: 6, maxWidth: "62%" }}>
          <Icon name="book" size={17} sw={2.6} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{code || "General"}</span>
          <Icon name="chevd" size={14} sw={3} />
          <select aria-label="Course" value={courseId} onChange={(e) => pickCourse(e.target.value)}
            style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}>
            <option value="">General</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <button className="ib" style={{ width: 42, height: 42 }} aria-label="Your chats" onClick={() => setHistory(true)}><Icon name="history" size={19} /></button>
          <button className="ib" style={{ width: 42, height: 42 }} aria-label="New chat" onClick={newChat}><Icon name="newchat" size={20} /></button>
        </div>
      </div>

      {msgs.length === 0 ? (
        <div className="flex flex-col items-center justify-center" style={{ padding: "0 20px", minHeight: `calc(100dvh - 76px - ${above} - 24px)` }}>
          <div style={{ position: "relative" }}>
            <KikiBackdrop size={kikiSize} />
            <div className="bob"><Kiki mood="wave" size={kikiSize} /></div>
          </div>
          <h1 className="f text-center fadein" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.12, marginTop: 6, maxWidth: 520 }}>{g.line}</h1>
          <p className="mu text-center fadein" style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>{g.sub}</p>
          {over && <div style={{ marginTop: 12 }}><GoPremium text={over} /></div>}
          {err && <p className="xs text-center" style={{ color: "var(--tail)", marginTop: 12, fontWeight: 800 }}>{err}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3" style={{ padding: "8px 16px" }}>
          {msgs.map((m) => m.role === "user" ? (
            <div key={m.id} className="flex flex-col gap-2 pop" style={{ alignSelf: "flex-end", alignItems: "flex-end", maxWidth: "82%" }}>
              {!!m.attachments?.length && <SentFiles files={m.attachments} local={m.local} />}
              {m.content && (
                <div style={{ background: "var(--p)", color: "var(--onp)", padding: "10px 14px", borderRadius: "18px 18px 4px 18px", boxShadow: "0 3px 0 var(--pd)",
                  fontWeight: 700, fontSize: 15, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.content}</div>
              )}
            </div>
          ) : (
            <div key={m.id} className="flex gap-2 pop" style={{ alignItems: "flex-start", maxWidth: "92%" }}>
              <KikiFace size={34} />
              <div className="flex flex-col gap-2" style={{ minWidth: 0 }}>
                <div className="card" style={{ padding: "10px 14px", borderRadius: "4px 18px 18px 18px", fontSize: 15, minWidth: 0, borderBottomWidth: 3 }}>
                  <Markdown text={m.content} />
                </div>
                {m.card && <ActionCard card={m.card} />}
              </div>
            </div>
          ))}
          {lastAi && !busy && msgs[msgs.length - 1]?.role === "assistant" && !lastAi.card && (
            <div className="flex gap-2 flex-wrap" style={{ marginLeft: 42 }}>
              <button className="chip on" style={{ height: 32, fontSize: 12.5, borderColor: "var(--grape)", color: "var(--grape)", background: "color-mix(in srgb, var(--grape) 12%, var(--card))" }} onClick={() => quizMe(lastAi.content)}>Quiz me on this</button>
              <button className="chip" style={{ height: 32, fontSize: 12.5 }} onClick={() => send("Explain that more simply, like I'm new to it.")}>Explain simpler</button>
              <button className="chip" style={{ height: 32, fontSize: 12.5 }} onClick={() => save(lastAi.content)}>Save to library</button>
            </div>
          )}
          {busy && (
            <div className="flex gap-2 items-center"><KikiFace size={34} />
              <div className="card flat typing" style={{ padding: "10px 14px", borderRadius: 18 }}><i /><i /><i /></div>
              {slow && <span className="xs mu b8">Kiki is working on it...</span>}
            </div>
          )}
          {over && <GoPremium text={over} />}
          {(err || note) && <p className="xs text-center" style={{ color: err ? "var(--tail)" : "var(--p)", fontWeight: 800 }}>{err || note}</p>}
          <div ref={end} />
        </div>
      )}
      </div>

      <div ref={dock} className="dock" style={{ bottom: "calc(env(safe-area-inset-bottom,0px) + var(--above-tabs))", padding: "0 12px" }}>
        <div className="kpills" role={pills ? "group" : undefined} aria-label={pills ? "Ideas" : undefined}>
          {pills ? <>
            {ideas.map(([ic, t, col, go]) => (
              <button key={t} type="button" className="kpill" onClick={go}><Icon name={ic} size={16} sw={2.6} style={{ color: col }} />{t}</button>
            ))}
            {msgs.length > 0 && <button type="button" className="kpill" onClick={() => setIdeasOpen(false)}><Icon name="close" size={14} sw={3} />Hide ideas</button>}
          </> : (
            <button type="button" className="kpill" onClick={() => setIdeasOpen(true)} aria-label="Show ideas"><Icon name="spark" size={16} sw={2.6} style={{ color: "var(--grape)" }} />Ideas</button>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="card" style={{ padding: 6, borderRadius: 26, borderBottomWidth: 4 }}>
          <AttachChips items={files.items} onRemove={files.remove} />
          <div className="flex items-end gap-2">
            <input ref={picker} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { if (e.target.files) files.add(e.target.files); e.target.value = ""; }} />
            <button type="button" className="av" aria-label="Attach files or photos" disabled={files.full} onClick={() => picker.current?.click()}
              style={{ width: 42, height: 42, background: "var(--track)", color: "var(--muted)", opacity: files.full ? 0.5 : 1 }}>
              <Icon name="plus" size={20} sw={2.8} />
            </button>
            <textarea ref={box} rows={1} className="fx" value={input} onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? "Listening... speak now" : files.items.length ? "What should Kiki do with these?" : "Ask Kiki anything"}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(input); } }}
              style={{ flex: 1, background: "transparent", border: 0, outline: "none", resize: "none", padding: "10px 4px", fontSize: 15, fontWeight: 700, maxHeight: 140, lineHeight: 1.35 }} />
            {canTalk && (
              <button type="button" className={`av${listening ? " kmic-on" : ""}`} onClick={talk} aria-label={listening ? "Stop listening" : input.trim() ? "Speak to add more" : "Speak"} aria-pressed={listening}
                style={{ width: 42, height: 42, color: listening ? "#fff" : "var(--muted)", background: listening ? "var(--tail)" : "transparent" }}>
                {listening ? <span className="waves" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <i key={i} ref={(el) => { bars.current[i] = el; }} />)}</span> : <Icon name="mic" size={20} />}
              </button>
            )}
            <button className="av" disabled={!canSend} aria-label="Send"
              style={{ width: 42, height: 42, background: canSend ? "var(--grape)" : "var(--track)", color: canSend ? "#fff" : "var(--faint)" }}>
              <Icon name="send" size={19} sw={2.5} />
            </button>
          </div>
        </form>
      </div>

      <ChatHistory open={history} current={chatId} onClose={() => setHistory(false)} onPick={(id) => { openChat(id); }} onNew={newChat}
        onDeleted={(id) => { if (id === chatId) newChat(); }} />
    </main>
  );
}

// Under Kiki's reply when Kiki made something: a quiz to start, or a challenge sent to a buddy.
function ActionCard({ card }: { card: ChatCard }) {
  const quiz = card.type === "quiz";
  return (
    <div className="card flex items-center gap-3" style={{ padding: 12, borderColor: quiz ? "var(--p)" : "var(--grape)",
      background: `color-mix(in srgb, ${quiz ? "var(--p)" : "var(--grape)"} 9%, var(--card))` }}>
      <span className="ico-t" style={{ width: 40, height: 40, background: quiz ? "var(--p)" : "var(--grape)", color: "#fff", boxShadow: "none" }}>
        <Icon name={quiz ? "target" : "bolt"} size={20} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p className="sm b9 fx" style={{ overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", lineHeight: 1.3 }}>{card.title}</p>
        <p className="xs mu b7">{quiz ? `${card.n} ${card.theory ? "theory" : "objective"} questions` : `Challenge with ${card.buddy} · ${card.n} questions`}</p>
      </div>
      <Link href={quiz ? `/practice/take/${card.id}` : `/challenge/${card.id}`} className={`btn sm2${quiz ? "" : " grape"}`} style={{ width: "auto", padding: "0 14px", flex: "none" }}>
        {quiz ? "Start quiz" : "Play"}
      </Link>
    </div>
  );
}

type SpeechRec = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start: () => void; stop: () => void; abort: () => void;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence: number } }> }) => void;
  onerror: (e: { error: string }) => void; onend: () => void; onspeechstart: () => void;
};
