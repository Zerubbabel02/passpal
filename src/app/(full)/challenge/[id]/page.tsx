"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Kiki } from "@/components/Kiki";
import { Bolt, Icon } from "@/components/Icon";
import Confetti from "@/components/Confetti";
import NewBadges from "@/components/NewBadges";
import { channel, liveAuth } from "@/lib/live";
import { ymd } from "@/lib/greetings";
import { buzz } from "@/lib/sound";

type Q = { idx: number; question_text: string | null; options: Record<string, string> | null; my_answer: string | null; correct: boolean | null; right_answer: string | null; explanation: string | null };
type C = {
  id: string; qtype: string; title: string | null; n: number; status: string; expires_at: string; winner: string | null; i_am: string;
  bonus?: boolean; earned?: number | null; // what the server really paid: the winner's +20, and your XP for playing
  me: { id: string; started?: boolean; done: boolean; score: number | null; ms: number | null };
  them: { id: string; name: string; avatar_url: string | null; done: boolean; answered: number; score: number | null };
  questions: Q[];
};
type Phase = "loading" | "start" | "lobby" | "countdown" | "play" | "results" | "gone";
type Feedback = { correct: boolean; right: string | null; explanation: string | null } | null;

const hoursLeft = (iso: string) => {
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (mins <= 0) return "no time";
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};

// One challenge: lobby (live), play, waiting, and results.
// The questions only arrive when you press Start (challenge_start), which is also when the server starts your clock.
export default function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const [c, setC] = useState<C | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [live, setLive] = useState(false);
  const [i, setI] = useState(0);
  const [pick, setPick] = useState("");
  const [fb, setFb] = useState<Feedback>(null);
  const [count, setCount] = useState(3);
  // state: the other player's screen right now ("start", "lobby", "countdown", "play", "results").
  const [them, setThem] = useState({ here: false, state: "", answered: 0, right: 0, done: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [myPic, setMyPic] = useState<string | null>(null);
  const [myName, setMyName] = useState("You");
  const chRef = useRef<ReturnType<typeof channel> | null>(null);
  const joined = useRef(false);
  const phaseRef = useRef<Phase>("loading");
  const alive = useRef(true); // false once the student has left this page
  const tickRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const started = useRef(0);
  const right = useRef(0);

  const to = (p: Phase) => { phaseRef.current = p; setPhase(p); };
  // Tell the other player which screen we're on, so a live race only starts when both are in the lobby.
  const announce = () => { if (joined.current) chRef.current?.track({ state: phaseRef.current }); };
  // Never let an older reply (e.g. a slow "finish" response) replace a newer, finished result.
  const keep = (next: C) => setC((prev) => (prev?.status === "done" && next.status !== "done" ? prev : next));

  async function load() {
    const { data, error } = await sb.rpc("challenge_get", { p_id: id });
    if (error || !data) { if (phaseRef.current === "loading") to("gone"); return null; }
    const ch = data as C;
    keep(ch);
    right.current = ch.questions.filter((q) => q.correct).length;
    return ch;
  }

  useEffect(() => {
    const wantLive = new URLSearchParams(location.search).get("live") === "1";
    let cancelled = false;
    let rt: ReturnType<typeof channel> | null = null;
    alive.current = true;
    (async () => {
      const ch = await load();
      if (!ch || cancelled) return;
      sb.from("profiles").select("avatar_url,display_name,full_name").eq("id", ch.me.id).maybeSingle().then(({ data }) => { setMyPic(data?.avatar_url ?? null); setMyName(data?.display_name || (data?.full_name || "").split(" ")[0] || "You"); });
      setThem((t) => ({ ...t, answered: ch.them.answered, done: ch.them.done }));
      if (ch.me.done || ch.status !== "open") to(ch.me.done ? "results" : "gone");
      else {
        const first = ch.questions.findIndex((q) => q.my_answer == null);
        setI(first < 0 ? ch.questions.length - 1 : first);
        // A live link only opens the lobby if a race can still happen: not if you'd already started (page reloaded
        // mid-race) or the other player has already finished. Then you just carry on with your turn.
        setLive(wantLive && !ch.them.done);
        to(wantLive && !ch.me.started && !ch.them.done ? "lobby" : "start");
      }
      // Live channel: presence (who's here, on which screen), the start signal, progress and "finished".
      await liveAuth(sb);
      if (cancelled) return;
      const stale = sb.getChannels().find((x) => x.topic === `realtime:challenge:${id}`);
      if (stale) await sb.removeChannel(stale);
      if (cancelled) return;
      const r = channel(sb, `challenge:${id}`, ch.me.id);
      rt = r;
      chRef.current = r;
      r.on("presence", { event: "sync" }, () => {
        const theirs = (r.presenceState() as Record<string, { state?: string }[]>)[ch.them.id];
        setThem((t) => ({ ...t, here: !!theirs?.length, state: theirs?.[theirs.length - 1]?.state ?? "" }));
      });
      r.on("broadcast", { event: "start" }, ({ payload }) => {
        const d = Number((payload as { in?: number } | null)?.in);
        beginCountdown(Date.now() + Math.min(Math.max(Number.isFinite(d) ? d : 3500, 0), 5000));
      });
      r.on("broadcast", { event: "progress" }, ({ payload }) => {
        const p = (payload ?? {}) as { answered?: number; right?: number };
        setThem((t) => ({ ...t, answered: Number(p.answered) || 0, right: Number(p.right) || 0 }));
      });
      r.on("broadcast", { event: "done" }, () => { setThem((t) => ({ ...t, done: true })); load(); });
      r.on("broadcast", { event: "declined" }, async () => {
        if (phaseRef.current === "play") { finishTurn(); return; } // keep the answers given so far
        const x = await load();
        if (x && x.status !== "open" && !x.me.done) to("gone");
      });
      r.subscribe((s) => { if (s === "SUBSCRIBED") { joined.current = true; announce(); } });
    })();
    return () => {
      cancelled = true;
      alive.current = false;
      clearTimeout(tickRef.current);
      joined.current = false;
      if (rt) sb.removeChannel(rt);
      if (chRef.current === rt) chRef.current = null;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { announce(); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Waiting in the lobby: check now and then whether the buddy said no (e.g. "Decline" on their phone's
  // notification), in case the live "declined" signal was missed.
  useEffect(() => {
    if (phase !== "lobby") return;
    const t = setInterval(async () => {
      const x = await load();
      if (x && x.status !== "open" && !x.me.done && phaseRef.current === "lobby") to("gone");
    }, 6000);
    return () => clearInterval(t);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Safety net: if the other player has finished but the result isn't in yet, check again shortly.
  useEffect(() => {
    if (phase !== "results" || !c || c.status === "done" || !(them.done || c.them.done)) return;
    const t = setTimeout(() => { load(); }, 1500);
    return () => clearTimeout(t);
  }, [phase, c, them.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const free = them.here && (them.state === "start" || them.state === "lobby"); // on the challenge, not playing yet
  const inLobby = them.here && them.state === "lobby";

  // Live: when both players are in the lobby, the challenger sends the start signal. It says "in 3.5 seconds"
  // rather than a clock time, so a phone with a wrong clock still starts together.
  useEffect(() => {
    if (phase === "lobby" && inLobby && c?.i_am === "challenger") {
      chRef.current?.send({ type: "broadcast", event: "start", payload: { in: 3500 } });
      beginCountdown(Date.now() + 3500);
    }
  }, [phase, inLobby, c?.i_am]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only a player waiting in the lobby joins a countdown; anyone already playing or finished ignores it.
  function beginCountdown(at: number) {
    if (phaseRef.current !== "lobby") return;
    setLive(true);
    to("countdown");
    const tick = () => {
      if (!alive.current || phaseRef.current !== "countdown") return;
      const left = Math.ceil((at - Date.now()) / 1000);
      if (left <= 0) { startPlay(); return; }
      setCount(left);
      tickRef.current = setTimeout(tick, 200);
    };
    tick();
  }

  async function startPlay() {
    // Never start the clock for someone who has already left the page.
    if (!alive.current || !["start", "lobby", "countdown"].includes(phaseRef.current)) return;
    started.current = Date.now();
    to("play");
    await fetchQuestions();
  }

  // Starts the server's clock for this player (only the first time counts) and brings the questions.
  async function fetchQuestions() {
    setErr("");
    const { data, error } = await sb.rpc("challenge_start", { p_id: id });
    if (error || !data) { setErr("Couldn't load the questions. Check your connection and try again."); return; }
    const ch = data as C;
    keep(ch);
    // Declined or ran out of time just before you started (or you finished in another tab).
    if (ch.me.done) { to("results"); return; }
    if (ch.status !== "open") { to("gone"); return; }
    right.current = ch.questions.filter((q) => q.correct).length;
    const first = ch.questions.findIndex((q) => q.my_answer == null);
    setI(first < 0 ? ch.questions.length - 1 : first);
  }

  async function answer(val: string) {
    if (!c || fb || busy || !val.trim()) return;
    setBusy(true);
    const q = c.questions[i];
    // The server times each answer itself; p_ms is ignored.
    const { data, error } = await sb.rpc("challenge_answer", { p_id: id, p_idx: q.idx, p_answer: val, p_ms: 0 });
    setBusy(false);
    if (error) {
      // The other player declined or the 12 hours ran out mid-game: save the turn played so far and show it.
      if (/finished/.test(error.message)) { finishTurn(); return; }
      setErr("Couldn't send your answer. Check your connection and try again.");
      return;
    }
    const r = data as { correct: boolean; right_answer: string; explanation: string };
    if (r.correct) right.current += 1;
    buzz(r.correct ? 15 : 40);
    setFb({ correct: r.correct, right: r.right_answer, explanation: r.explanation });
    c.questions[i] = { ...q, my_answer: val, correct: r.correct, right_answer: r.right_answer, explanation: r.explanation };
    chRef.current?.send({ type: "broadcast", event: "progress", payload: { answered: i + 1, right: right.current } });
    // Live races move on by themselves after a moment.
    if (live) setTimeout(() => next(), r.correct ? 900 : 1700);
  }

  async function next() {
    if (!c) return;
    setFb(null); setPick(""); setErr("");
    if (i + 1 < c.questions.length) { setI(i + 1); return; }
    await finishTurn();
  }

  // Ends this player's turn (normally after the last question; also when the challenge ended mid-game).
  async function finishTurn() {
    setBusy(true);
    const res = await fetch("/api/challenge/finish", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, day: ymd(new Date()), seconds: Math.round((Date.now() - (started.current || Date.now())) / 1000) }) }).catch(() => null);
    const d = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok || !d) { setErr("Couldn't save your result. Tap Finish to try again."); return; }
    const ch = d as C;
    keep(ch);
    if (!ch.me.done) { to("gone"); return; } // ended before you'd started: nothing to save
    chRef.current?.send({ type: "broadcast", event: "done", payload: {} });
    to("results");
  }

  if (phase === "loading" || !c) {
    return phase === "gone" && !c
      ? <main className="pgf flex flex-col items-center justify-center text-center"><Kiki mood="worry" size={140} /><p className="h2" style={{ marginTop: 8 }}>Challenge not found</p><Link href="/buddies" className="btn" style={{ marginTop: 18, maxWidth: 240 }}>Back to buddies</Link></main>
      : <main className="pgf"><div className="shim" style={{ height: 120, borderRadius: 22 }} /></main>;
  }

  const Players = ({ big = false }: { big?: boolean }) => (
    <div className="flex items-center justify-between gap-2">
      <div className="flex flex-col items-center" style={{ width: 110 }}>
        <Avatar url={myPic} name={myName} size={big ? 64 : 40} bg="var(--p)" />
        <p className="sm b8" style={{ marginTop: 4 }}>You</p>
      </div>
      <p className="f" style={{ fontSize: big ? 26 : 18, fontWeight: 700, color: "var(--grape)" }}>VS</p>
      <div className="flex flex-col items-center" style={{ width: 110 }}>
        <div style={{ position: "relative" }}>
          <Avatar url={c.them.avatar_url} name={c.them.name} size={big ? 64 : 40} bg="var(--grape)" />
          {(phase === "lobby" || phase === "start") && <span style={{ position: "absolute", right: 0, bottom: 0, width: 14, height: 14, borderRadius: 7, border: "2.5px solid var(--bg)", background: them.here ? "var(--ok)" : "var(--tabi)" }} />}
        </div>
        <p className="sm b8" style={{ marginTop: 4, maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.them.name}</p>
      </div>
    </div>
  );

  // ---- Not playable ----
  if (phase === "gone") {
    return (
      <main className="pgf flex flex-col items-center justify-center text-center">
        <Kiki mood={c.status === "declined" ? "sad" : "sleep"} size={140} />
        <p className="h2" style={{ marginTop: 8 }}>{c.status === "declined" ? `${c.them.name} said no this time` : "This challenge ran out of time"}</p>
        <p className="mu sm" style={{ marginTop: 6 }}>Challenges last 12 hours.</p>
        <Link href={`/challenge/new?buddy=${c.them.id}`} className="btn" style={{ marginTop: 18, maxWidth: 260 }}>Start a new one</Link>
        <Link href="/buddies" className="sm b9" style={{ color: "var(--p)", marginTop: 12 }}>Back to buddies</Link>
      </main>
    );
  }

  // ---- Before playing ----
  if (phase === "start" || phase === "lobby" || phase === "countdown") {
    return (
      <main className="pgf flex flex-col gap-4">
        <div className="flex items-center gap-2"><Link href="/buddies" className="fa tap" aria-label="Close"><Icon name="close" size={26} sw={3} /></Link><p className="h3" style={{ flex: 1 }}>{c.title || "Challenge"}</p></div>
        <div className="card" style={{ padding: 18, background: "linear-gradient(160deg, color-mix(in srgb, var(--grape) 18%, var(--card)), var(--card) 75%)" }}><Players big /></div>
        <p className="sm mu text-center b7">{c.n} {c.qtype === "fill" ? "fill-in-the-gap" : "multiple-choice"} questions · most right answers wins, then fastest</p>
        {phase === "countdown" ? (
          <div className="flex flex-col items-center" style={{ marginTop: 10 }}>
            <p className="f pop" key={count} style={{ fontSize: 88, fontWeight: 700, color: "var(--grape)", lineHeight: 1 }}>{count}</p>
            <p className="mu b8">Get ready...</p>
          </div>
        ) : phase === "lobby" ? (
          <>
            <div className="flex flex-col items-center text-center" style={{ marginTop: 6 }}>
              <div className="bob"><Kiki mood="remind" size={110} /></div>
              <p className="h3" style={{ marginTop: 6 }}>{inLobby ? "Both here! Starting..." : free ? `${c.them.name} is here. Waiting for them to tap "race live"...` : `Waiting for ${c.them.name} to join...`}</p>
              <p className="xs mu b7" style={{ marginTop: 4 }}>The race starts the moment you&apos;re both in.</p>
            </div>
            <button className="btn sec" style={{ marginTop: "auto" }} onClick={() => { setLive(false); startPlay(); }}>Don&apos;t wait: play my turn now</button>
          </>
        ) : (
          <>
            <div className="flex flex-col items-center text-center"><Kiki mood="happy" cap size={120} /></div>
            {c.i_am === "opponent" && <p className="xs mu text-center b8">{hoursLeft(c.expires_at)} left to play</p>}
            {free && <button className="btn grape" onClick={() => { setLive(true); to("lobby"); }}><Icon name="bolt" size={19} />{c.them.name} is here: race live</button>}
            <button className="btn" style={{ marginTop: free ? 0 : "auto" }} onClick={startPlay}>Start</button>
            {c.i_am === "opponent" && !c.me.started && <button className="sm b8" style={{ color: "var(--tail)" }} onClick={async () => { await sb.rpc("challenge_decline", { p_id: id }); await chRef.current?.send({ type: "broadcast", event: "declined", payload: {} }); location.href = "/buddies"; }}>Not now (decline)</button>}
          </>
        )}
      </main>
    );
  }

  // ---- Playing ----
  if (phase === "play") {
    const q = c.questions[i];
    if (!q || q.question_text == null) {
      return (
        <main className="pgf flex flex-col items-center justify-center text-center gap-3">
          {err ? <>
            <Kiki mood="worry" size={120} />
            <p className="sm b8" style={{ color: "var(--tail)" }}>{err}</p>
            <button className="btn" style={{ maxWidth: 240 }} onClick={fetchQuestions}>Try again</button>
          </> : <div className="shim" style={{ height: 160, width: "100%", borderRadius: 22 }} />}
        </main>
      );
    }
    const opts = q.options ? Object.entries(q.options).sort(([a], [b]) => a.localeCompare(b)) : [];
    return (
      <main className="pgf flex flex-col" style={{ paddingBottom: 30 }}>
        <div className="flex items-center gap-3" style={{ height: 44 }}>
          <Link href="/buddies" className="fa" aria-label="Leave (your answers are saved)"><Icon name="close" size={26} sw={3} /></Link>
          <div className="bar gp" style={{ flex: 1 }}><i style={{ width: `${((i + (fb ? 1 : 0)) / c.n) * 100}%` }} /></div>
          <span className="pill" style={{ height: 32, fontSize: 14, padding: "0 10px" }}><Icon name="check" size={14} sw={3} style={{ color: "var(--ok)" }} />{right.current}</span>
        </div>
        {live && (
          <div className="card flat flex items-center gap-2" style={{ padding: "6px 10px", marginTop: 8 }}>
            <Avatar url={c.them.avatar_url} name={c.them.name} size={24} bg="var(--grape)" />
            <span className="xs b8" style={{ flex: 1 }}>{c.them.name}{them.done ? " finished" : ""}</span>
            <div className="bar thin gp" style={{ width: 90 }}><i style={{ width: `${(Math.min(them.answered, c.n) / c.n) * 100}%` }} /></div>
            <span className="xs b9" style={{ color: "var(--ok)" }}>{them.right} right</span>
          </div>
        )}
        <div className="flex gap-2" style={{ marginTop: 14 }}>
          <span className="tag v">Question {i + 1} of {c.n}</span>
          <span className="tag">{q.options ? "Objective" : "Fill in the gap"}</span>
        </div>
        <h1 className="f" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.25, marginTop: 12, whiteSpace: "pre-wrap" }}>{q.question_text}</h1>

        {q.options ? (
          <div className="flex flex-col gap-3" style={{ marginTop: 16 }}>
            {opts.map(([l, t]) => {
              const mine = (fb ? q.my_answer : pick) === l;
              const col = fb ? (l === fb.right ? "var(--ok)" : mine ? "var(--tail)" : undefined) : mine ? "var(--sky)" : undefined;
              return (
                <button key={l} disabled={!!fb || busy} onClick={() => { setPick(l); answer(l); }}
                  className={`card flex items-center gap-3${fb && l === fb.right ? " bounce" : ""}${fb && mine && l !== fb.right ? " shake" : ""}`}
                  style={{ padding: "12px 14px", borderColor: col, background: col ? `color-mix(in srgb, ${col} 12%, var(--card))` : undefined }}>
                  <span className="av f" style={{ width: 30, height: 30, border: `2px solid ${col || "var(--cb)"}`, color: col || "var(--muted)", fontWeight: 700, fontSize: 14 }}>{l}</span>
                  <span className="b8 fx" style={{ flex: 1, fontSize: 15 }}>{t}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); answer(pick); }} className="flex flex-col gap-3" style={{ marginTop: 16 }}>
            <input className="inp f" autoFocus autoCapitalize="none" autoComplete="off" placeholder="Type the missing word" value={fb ? q.my_answer ?? "" : pick}
              onChange={(e) => setPick(e.target.value)} disabled={!!fb || busy}
              style={{ fontSize: 20, textAlign: "center", borderColor: fb ? (fb.correct ? "var(--ok)" : "var(--tail)") : undefined }} />
            {!fb && <button className="btn grape" disabled={busy || !pick.trim()}>Check</button>}
          </form>
        )}

        {fb && (
          <div className="card pop" style={{ marginTop: 16, padding: 14, borderColor: fb.correct ? "var(--ok)" : "var(--tail)", background: `color-mix(in srgb, ${fb.correct ? "var(--ok)" : "var(--tail)"} 12%, var(--card))` }}>
            <p className="f" style={{ fontSize: 19, fontWeight: 700, color: fb.correct ? "var(--ok)" : "var(--tail)" }}>{fb.correct ? "Correct!" : `Answer: ${q.options ? `${fb.right}. ${q.options[fb.right ?? ""] ?? ""}` : fb.right}`}</p>
            {fb.explanation && <p className="sm" style={{ marginTop: 6, lineHeight: 1.45 }}>{fb.explanation}</p>}
          </div>
        )}
        <div style={{ marginTop: "auto", paddingTop: 20 }}>
          {err && <p className="xs b8" style={{ color: "var(--tail)", marginBottom: 8 }}>{err}</p>}
          {fb && !live && <button className="btn" disabled={busy} onClick={next}>{i + 1 < c.n ? "Next" : busy ? "Saving..." : "Finish"}</button>}
          {fb && live && i + 1 >= c.n && busy && <button className="btn" disabled>Saving...</button>}
          {err && !fb && i + 1 >= c.n && c.questions[i].my_answer != null && <button className="btn" onClick={next}>Finish</button>}
        </div>
      </main>
    );
  }

  // ---- Results ----
  const done = c.status === "done";
  const declined = c.status === "declined";
  const expired = c.status === "expired";
  const iWon = done && c.winner === c.me.id;
  const draw = done && !c.winner;
  return (
    <main className="pgf flex flex-col gap-4" style={{ position: "relative", overflow: "hidden" }}>
      {iWon && <Confetti />}
      {done && <NewBadges />}
      <div className="flex items-center gap-2" style={{ position: "relative" }}><Link href="/buddies" className="fa tap" aria-label="Close"><Icon name="close" size={26} sw={3} /></Link><p className="h3" style={{ flex: 1 }}>{c.title || "Challenge"}</p></div>
      <div className="flex flex-col items-center text-center" style={{ position: "relative" }}>
        <Kiki mood={declined ? "sad" : expired ? "sleep" : !done ? "remind" : iWon ? "celebrate" : draw ? "happy" : "worry"} cap={iWon} size={150} />
        <h1 className="h1" style={{ fontSize: 30 }}>
          {declined ? `${c.them.name} said no this time` : expired ? "This challenge ran out of time" : !done ? "Your turn is done!" : iWon ? "You won!" : draw ? "It's a draw!" : `${c.them.name} won`}
        </h1>
        <p className="mu b8 sm" style={{ marginTop: 4 }}>
          {declined || expired ? `You scored ${c.me.score ?? 0}/${c.n}. Try a rematch?`
            : !done ? (them.done ? "Working out the winner..." : `Waiting for ${c.them.name} · ${hoursLeft(c.expires_at)} left`)
            : iWon ? (c.bonus ? "+20 bonus XP for the win" : "Nice win! (Win bonuses: 3 a day per buddy)") : draw ? "Same score, same time. Rematch?" : "So close. Rematch?"}
        </p>
      </div>
      <div className="card" style={{ padding: 16, position: "relative" }}>
        <div className="flex items-center justify-around">
          <div className="flex flex-col items-center">
            <Avatar url={myPic} name={myName} size={52} bg="var(--p)" />
            <p className="f" style={{ fontSize: 30, fontWeight: 700, marginTop: 4 }}>{c.me.score ?? 0}<span className="mu" style={{ fontSize: 16 }}>/{c.n}</span></p>
            <p className="xs mu b8">You{iWon ? " 👑" : ""}</p>
          </div>
          <p className="f mu" style={{ fontSize: 20, fontWeight: 700 }}>VS</p>
          <div className="flex flex-col items-center">
            <Avatar url={c.them.avatar_url} name={c.them.name} size={52} bg="var(--grape)" />
            <p className="f" style={{ fontSize: 30, fontWeight: 700, marginTop: 4 }}>{done ? c.them.score ?? 0 : declined || expired ? "-" : "?"}<span className="mu" style={{ fontSize: 16 }}>/{c.n}</span></p>
            <p className="xs mu b8">{c.them.name}{done && c.winner === c.them.id ? " 👑" : ""}</p>
          </div>
        </div>
        <p className="xs mu b8 flex items-center justify-center gap-1" style={{ marginTop: 10 }}><Bolt size={13} /> You earned {c.earned ?? (c.me.score ?? 0) * 4 + 10}{iWon && c.bonus ? " + 20" : ""} XP</p>
      </div>
      <div className="flex flex-col gap-2" style={{ position: "relative" }}>
        <p className="h3">Your answers</p>
        {c.questions.map((q) => (
          <div key={q.idx} className="card" style={{ padding: "10px 12px", borderBottomWidth: 3, borderColor: q.correct ? "var(--ok)" : "var(--tail)" }}>
            <div className="flex gap-2"><Icon name={q.correct ? "check" : "close"} size={16} sw={3.2} style={{ color: q.correct ? "var(--ok)" : "var(--tail)", marginTop: 2 }} /><p className="sm b8" style={{ flex: 1 }}>{q.question_text}</p></div>
            {!q.correct && <p className="xs" style={{ marginTop: 4, color: "var(--tail)" }}>You: {q.my_answer || "no answer"}</p>}
            {q.right_answer && <p className="xs" style={{ marginTop: 2, color: "var(--ok)" }}>Answer: {q.options ? `${q.right_answer}. ${q.options[q.right_answer] ?? ""}` : q.right_answer}</p>}
          </div>
        ))}
      </div>
      <div className="flex gap-3" style={{ position: "relative" }}>
        <Link href="/buddies" className="btn sec">Done</Link>
        <Link href={`/challenge/new?buddy=${c.them.id}`} className="btn grape">Rematch</Link>
      </div>
    </main>
  );
}
