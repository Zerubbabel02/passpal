"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHead } from "@/components/Sheet";
import { Avatar, Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { GoPremium, usePlan } from "@/components/Plan";
import { MOST, mostFor } from "@/lib/premium";
import SourcePicker, { useSource } from "@/components/SourcePicker";
import { sendInvite, watchOnline } from "@/lib/live";
import { timeAgo } from "@/lib/library";

type Buddy = { id: string; display_name: string | null; full_name: string | null; username: string | null; avatar_url: string | null };
type SetRow = { id: string; created_at: string; num_questions: number; title: string | null; handouts: { title: string } | { title: string }[] | null; courses: { code: string } | { code: string }[] | null };
const COUNTS = [5, 10, 20, 30, 50, 100];
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;

// Set up a challenge: pick the questions (5 to 100), then play live (if your buddy is online) or send it for later.
export default function NewChallenge() {
  const sb = createClient();
  const router = useRouter();
  const { src, setSrc, ready } = useSource();
  const [buddy, setBuddy] = useState<Buddy | null>(null);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [online, setOnline] = useState(false);
  const [source, setSource] = useState<"quiz" | "ai">("quiz");
  const [aiFrom, setAiFrom] = useState<"notes" | "topic">("notes"); // Kiki writes from your notes, or on any topic
  const [topic, setTopic] = useState("");
  const [sets, setSets] = useState<SetRow[] | null>(null);
  const [setId, setSetId] = useState("");
  const [qtype, setQtype] = useState<"objective" | "fill">("objective");
  const [n, setN] = useState(5);
  const [busy, setBusy] = useState<"" | "live" | "later">("");
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false); // a Free limit ran out
  const plan = usePlan();

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("buddy") || "";
    let stop = () => {};
    let cancelled = false;
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user || cancelled) return;
      const [{ data: b }, { data: p }, { data: s }] = await Promise.all([
        sb.from("public_profiles").select("id,display_name,full_name,username,avatar_url").eq("id", id).maybeSingle(),
        sb.from("profiles").select("display_name,full_name").eq("id", user.id).maybeSingle(),
        sb.from("cbt_sets").select("id,created_at,num_questions,title,handouts(title),courses(code)").eq("user_id", user.id).eq("question_type", "objective").order("created_at", { ascending: false }).limit(20),
      ]);
      if (cancelled) return; // left the page while loading: don't start watching
      setBuddy(b as Buddy | null);
      setMe({ id: user.id, name: p?.display_name || (p?.full_name || "").split(" ")[0] || "A buddy" });
      const list = (s ?? []) as SetRow[];
      setSets(list);
      if (list[0]) setSetId(list[0].id); else setSource("ai");
      if (b) stop = watchOnline(sb, [id], (on) => setOnline(on.has(id)));
    })();
    return () => { cancelled = true; stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const name = buddy?.display_name || (buddy?.full_name || "").split(" ")[0] || (buddy?.username ? "@" + buddy.username : "your buddy");
  const setTitle = (s: SetRow) => s.title || one(s.handouts)?.title || `${one(s.courses)?.code ?? "Quiz"} quiz`;
  // From one of your quizzes, the challenge can only have as many questions as that quiz.
  const most = source === "quiz" ? (sets?.find((s) => s.id === setId)?.num_questions ?? 0) : mostFor(plan).challenge;
  useEffect(() => { if (most >= 3 && n > most) setN(COUNTS.filter((k) => k <= most).pop() ?? most); }, [source, most]); // eslint-disable-line react-hooks/exhaustive-deps

  async function create(live: boolean) {
    if (!buddy || !me) return;
    if (source === "quiz" && !setId) { setErr("Pick one of your quizzes."); return; }
    const byTopic = source === "ai" && aiFrom === "topic";
    if (byTopic && topic.trim().length < 3) { setErr("Type what the challenge should be about."); return; }
    if (source === "ai" && !byTopic && src.text.trim().length < 40) { setErr("Choose some notes for Kiki first, or pick Any topic."); return; }
    setBusy(live ? "live" : "later"); setErr(""); setOver(false);
    const res = await fetch("/api/challenge/create", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ opponentId: buddy.id, source, setId, sourceText: byTopic ? "" : src.text, topic: byTopic ? topic.trim() : "", courseId: byTopic ? null : src.courseId || null,
        qtype: source === "quiz" ? "objective" : qtype, n, live }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setOver(!!d.premium); setErr(d.error || "Couldn't create the challenge."); setBusy(""); return; }
    if (live) {
      const title = source === "quiz" ? setTitle(sets!.find((s) => s.id === setId)!) : byTopic ? topic.trim().slice(0, 80) : "Kiki's challenge";
      await sendInvite(sb, buddy.id, { challengeId: d.id, fromId: me.id, fromName: me.name, title });
      router.replace(`/challenge/${d.id}?live=1`);
    } else {
      router.replace(`/challenge/${d.id}`);
    }
  }

  return (
    <main className="pgf flex flex-col gap-4" style={{ paddingBottom: 30 }}>
      <PageHead title="Challenge a buddy" back="/buddies" close />
      {buddy === null && sets === null ? <div className="shim" style={{ height: 80, borderRadius: 22 }} /> : !buddy ? (
        <p className="mu">That buddy wasn&apos;t found. Challenges are only for your study buddies.</p>
      ) : (
        <>
          <div className="card flex items-center gap-3" style={{ padding: 12, background: "linear-gradient(135deg, color-mix(in srgb, var(--grape) 16%, var(--card)), var(--card) 70%)" }}>
            <div style={{ position: "relative" }}>
              <Avatar url={buddy.avatar_url} name={name} size={52} bg="var(--grape)" />
              <span style={{ position: "absolute", right: 0, bottom: 0, width: 14, height: 14, borderRadius: 7, border: "2.5px solid var(--card)", background: online ? "var(--ok)" : "var(--tabi)" }} />
            </div>
            <div style={{ flex: 1 }}>
              <p className="h3">You vs {name}</p>
              <p className="xs mu b8">{online ? "Online now: you can play live" : `Not online: ${name} gets 12 hours to play`}</p>
            </div>
            <Kiki mood="cheer" size={58} />
          </div>

          <div>
            <p className="xs mu b8" style={{ marginBottom: 6 }}>Questions from</p>
            <div className="seg">
              <button className={source === "quiz" ? "on" : ""} onClick={() => setSource("quiz")}>A quiz I&apos;ve done</button>
              <button className={source === "ai" ? "on" : ""} onClick={() => setSource("ai")}>Kiki makes new</button>
            </div>
          </div>

          {source === "quiz" ? (
            <div className="flex flex-col gap-2">
              {sets?.length === 0 && <p className="sm mu">You haven&apos;t made a quiz yet. Make one first, or let Kiki write fresh questions.</p>}
              {sets?.map((s) => (
                <button key={s.id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderColor: setId === s.id ? "var(--p)" : undefined, background: setId === s.id ? "var(--pt)" : undefined }} onClick={() => setSetId(s.id)}>
                  <Icon name="target" size={20} style={{ color: "var(--p)" }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="sm b8 fx" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{setTitle(s)}</span>
                    <span className="xs mu">{s.num_questions} questions · {timeAgo(s.created_at)}</span>
                  </span>
                  {setId === s.id && <Icon name="check" size={18} sw={3} style={{ color: "var(--p)" }} />}
                </button>
              ))}
              <p className="xs fa">Tip: you&apos;ve seen these questions before, so Kiki&apos;s fresh questions are the fairest fight.</p>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <button className={`chip${aiFrom === "notes" ? " on" : ""}`} onClick={() => setAiFrom("notes")}>From my notes</button>
                <button className={`chip${aiFrom === "topic" ? " on" : ""}`} onClick={() => setAiFrom("topic")}>Any topic</button>
              </div>
              {aiFrom === "topic" ? (
                <label><p className="xs mu b8" style={{ marginBottom: 6 }}>What should the challenge be about?</p>
                  <input className="inp" maxLength={300} placeholder="e.g. Nigeria's current affairs, football, world capitals" value={topic} onChange={(e) => setTopic(e.target.value)} /></label>
              ) : ready ? <SourcePicker src={src} setSrc={setSrc} accent="var(--grape)" /> : <div className="shim" style={{ height: 76, borderRadius: 22 }} />}
              <div>
                <p className="xs mu b8" style={{ marginBottom: 6 }}>Question type</p>
                <div className="seg">
                  <button className={qtype === "objective" ? "on" : ""} onClick={() => setQtype("objective")}>Objective (A-D)</button>
                  <button className={qtype === "fill" ? "on" : ""} onClick={() => setQtype("fill")}>Fill in the gap</button>
                </div>
              </div>
            </>
          )}

          <div>
            <p className="xs mu b8" style={{ marginBottom: 6 }}>How many questions</p>
            <div className="flex gap-2 flex-wrap">{COUNTS.map((k) => (
              <button key={k} className={`chip${n === k ? " on" : ""}`} disabled={k > most} style={{ opacity: k > most ? 0.4 : 1 }} onClick={() => setN(k)}>{k}</button>
            ))}</div>
            <p className="xs mu b7" style={{ marginTop: 6 }}>{source === "quiz" ? `That quiz has ${most} questions.` : n >= 50 ? `Kiki writes ${n} questions in about half a minute${aiFrom === "topic" ? "" : ". Make sure your notes cover enough topics"}.` : plan === "free" ? `Free goes up to ${most} questions. Premium goes up to ${MOST.premium.challenge}.` : "Up to 100 questions."}</p>
          </div>

          {err && (over ? <GoPremium text={err} /> : <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>)}
          <div className="flex flex-col gap-2" style={{ marginTop: 4 }}>
            {online && <button className="btn grape" disabled={!!busy} onClick={() => create(true)}><Icon name="bolt" size={19} />{busy === "live" ? "Starting..." : "Play live now"}</button>}
            <button className={`btn${online ? " sec" : ""}`} disabled={!!busy} onClick={() => create(false)}>{busy === "later" ? (source === "ai" && n >= 30 ? `Kiki is writing ${n} questions...` : "Creating...") : online ? `Send it: ${name} plays later` : "Send challenge and play my turn"}</button>
          </div>
          <p className="xs mu text-center">Right answers earn 4 XP each. The winner gets +20 bonus XP (up to 3 wins a day per buddy).</p>
        </>
      )}
    </main>
  );
}
