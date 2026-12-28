"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Avatar, KikiFace } from "@/components/Kiki";
import FireScene from "@/components/FireScene";
import { sceneOf } from "@/lib/fireScenes";
import { slowMotion } from "@/lib/slowMotion";
import { BigFire, Fire, FireDefs } from "@/components/Fire";
import { Bolt, Flame, Icon } from "@/components/Icon";
import { bucket, ymd } from "@/lib/greetings";
import { shortCode } from "@/lib/courses";
import PasskeyTip from "./PasskeyTip";
import ChallengeTip from "./ChallengeTip";
import { InstallTip } from "@/components/InstallApp";
import NotifyTip from "./NotifyTip";
import FirstSteps, { StepsPanel, stepsDone, type Steps } from "./FirstSteps";
import { formatMins } from "@/lib/goals";
import { flushStudy, pendingToday } from "@/lib/studyTime";
import { createClient, localUser } from "@/lib/supabase/client";
import { homeSignals, type HomeSignals } from "@/lib/homeSignals";

type Props = {
  now: string; // today in Nigeria, for the first drawing, before the phone's own date is known
  name: string; avatar: string | null; streak: number; xp: number; last: string | null; goal: number; steps: Steps | null; signals: HomeSignals; needSchool?: boolean; rep?: { id: string; title: string; sub: string } | null;
  days: { day: string; seconds: number }[]; study: { day: string; seconds: number }[]; courses: { id: string; code: string; name: string; pct: number | null; exam: string | null }[];
};
// Changes every Monday, so a dismissed offer can come back next week.
const weekKey = (d: Date) => ymd(new Date(d.getTime() - ((d.getDay() + 6) % 7) * 86400000));
const HI = { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Up late" } as const;
const TONES = [["var(--p)", "var(--pd)", "var(--onp)"], ["var(--sky)", "var(--sky-d)", "var(--onc)"], ["var(--grape)", "var(--grape-d)", "var(--onc)"], ["var(--gold)", "var(--gold-d)", "var(--ink-on-gold)"], ["var(--tail)", "var(--tail-d)", "var(--onc)"]];
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => Math.round(x * t + b[i] * (1 - t)));

// The phone's clock and battery strip takes the colour of the glass behind the greeting: the panel's top colour with the glass's tint over it.
// The panel is tonight's sky, or the student's own colour while a new student has only the first steps.
function paintStatusBar(sky: string | null) {
  const meta = document.querySelector('meta[name="theme-color"]');
  const pd = sky ?? getComputedStyle(document.documentElement).getPropertyValue("--pd").trim();
  if (!meta || !/^#[0-9a-f]{6}$/i.test(pd)) return;
  const c = mix([255, 255, 255], sky ? mix(hex(pd), [2, 8, 7], 0.62) : mix(hex(pd), [3, 20, 12], 0.38), 0.17);
  meta.setAttribute("content", `#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}`);
}

function keepSteps(how: "skip" | "done") {
  try { localStorage.setItem("pp-first", how); } catch {}
  document.cookie = `pp-first=${how}; path=/; max-age=${30 * 86400}; samesite=lax`;
}

export default function HomeView(p: Props) {
  // Dates depend on the phone's clock, so they are worked out in the browser after the first render.
  const [today, setToday] = useState("");
  const [yesterday, setYesterday] = useState("");
  const [hi, setHi] = useState("Hello");
  const [resume, setResume] = useState<{ href: string; label: string } | null>(null);
  // A new class rep sees this card until they open their class rep page or dismiss it.
  const [repNew, setRepNew] = useState(false);
  // Pick your school comes back a week after it's dismissed, because the class and courses depend on it.
  const [noSchoolTip, setNoSchoolTip] = useState(true);
  // Study time still on its way from this phone, and whether the smaller-goal offer was dismissed this week.
  const [unsent, setUnsent] = useState(0);
  const [noOffer, setNoOffer] = useState(true);
  // The right-hand box and the buddies count. Tab links can open a saved copy of this page, so they are asked for again from the phone.
  const [sig, setSig] = useState(p.signals);
  const [check, setCheck] = useState(0);
  const [steps, setSteps] = useState(p.steps);
  const panel = useRef<HTMLDivElement>(null);
  const notices = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dates = () => {
      const n = new Date();
      setToday(ymd(n));
      setYesterday(ymd(new Date(n.getTime() - 86400000)));
      setHi(HI[bucket(n.getHours())]);
      try { setNoOffer(localStorage.getItem("pp-goal-offer") === weekKey(n)); setNoSchoolTip(localStorage.getItem("pp-school-tip") === weekKey(n)); } catch {}
    };
    dates();
    setUnsent(pendingToday());
    flushStudy();
    try { const r = JSON.parse(localStorage.getItem("pp-resume") || "null"); if (r?.href) setResume(r); } catch {}
    try { if (p.rep && !localStorage.getItem(`pp-rep-seen-${p.rep.id}`)) setRepNew(true); } catch {}

    // Checks when Home opens and whenever someone comes back. A failed check leaves the screen as it is. Not router.refresh():
    // when that fails on a weak signal, Next moves the whole browser to a new page, which lands on the offline screen.
    const sb = createClient();
    let latest = 0, lastAt = 0;
    const ask = async () => {
      const mine = ++latest;
      try {
        const me = await localUser(sb);
        const s = me && await homeSignals(sb, me.id);
        if (s && mine === latest) setSig(s);
      } catch {}
    };
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastAt < 1500) return; // Coming back fires several of these at once.
      lastAt = Date.now();
      dates();
      setCheck((c) => c + 1);
      ask();
    };
    const restored = (e: PageTransitionEvent) => { if (e.persisted) back(); };
    ask();
    document.addEventListener("visibilitychange", back);
    addEventListener("focus", back);
    addEventListener("pageshow", restored);
    return () => {
      latest = -1;
      document.removeEventListener("visibilitychange", back);
      removeEventListener("focus", back);
      removeEventListener("pageshow", restored);
    };
  }, []);

  // Notices load one by one, and the swipe row would stay on whichever came first. Always start from the first one.
  useEffect(() => {
    const row = notices.current;
    if (!row) return;
    const watch = new MutationObserver(() => { row.scrollLeft = 0; });
    watch.observe(row, { childList: true });
    return () => watch.disconnect();
  }, []);

  // Kiki's place for the day, and how the fire is doing: out with no streak, small until today is done, then burning.
  const day = today || p.now;
  const panes = !steps || steps.quiz;
  const scene = sceneOf(day);
  const sky = panes ? scene.sky[0] : null;

  useEffect(() => {
    if (!matchMedia("(max-width: 767px)").matches) return;
    const h = document.documentElement;
    const paint = () => paintStatusBar(sky);
    paint();
    const watch = new MutationObserver(paint);
    watch.observe(h, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });
    return () => {
      watch.disconnect();
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", h.dataset.theme === "dark" ? "#0D151B" : "#F2F5F8");
    };
  }, [sky]);

  // The scene and the flames only move while they're on screen, and never with reduce-motion.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const still = document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stop = () => {};
    const run = (on: boolean) => {
      stop();
      stop = () => {};
      el.classList.toggle("hm-off", !on);
      if (on) stop = slowMotion(el);
      else el.querySelectorAll<SVGSVGElement>("svg.hm-fl, svg.ks").forEach((s) => s.pauseAnimations());
    };
    if (still || !("IntersectionObserver" in window)) { run(!still); return () => stop(); }
    const io = new IntersectionObserver(([e]) => run(e.isIntersecting));
    io.observe(el);
    return () => { io.disconnect(); stop(); };
  }, [today, p.last, p.days, scene.key, panes]);

  // Skipping or finishing the first steps is remembered on this phone, and in a cookie so the server doesn't draw them again.
  // "You're all set!" counts as finished the moment it shows, so it's seen once: the next time Home opens, it's gone.
  const cheering = useRef(false);
  useEffect(() => {
    let over = false;
    try { over = !!localStorage.getItem("pp-first"); } catch {}
    if (over && !cheering.current) { setSteps(null); return; }
    setSteps(p.steps);
    if (p.steps && stepsDone(p.steps) === 3) { cheering.current = true; keepSteps("done"); }
  }, [p.steps]);
  const endSteps = (how: "skip" | "done") => {
    cheering.current = false;
    keepSteps(how);
    setSteps(null);
    window.scrollTo({ top: 0 });
  };

  const alive = !!today && (p.last === today || p.last === yesterday);
  // Before the phone's date is known, trust the saved streak, so nobody sees "first flame" for a moment.
  const streak = alive || !today ? p.streak : 0;
  const dayTotal = (d: string) => (p.days.find((x) => x.day === d)?.seconds ?? 0) + p.study.filter((x) => x.day === d).reduce((n, x) => n + x.seconds, 0);
  const secs = dayTotal(today) + unsent;
  const mins = Math.floor(secs / 60);
  const pct = Math.min(100, Math.round((mins / Math.max(1, p.goal)) * 100));
  const done = new Set(p.days.map((d) => d.day)); // every saved day counts, also one kept by reading or the study timer, which adds no quiz seconds
  if (p.last) done.add(p.last);

  // Monday to Sunday of the current week.
  const week = (() => {
    if (!today) return [] as string[];
    const n = new Date(today + "T12:00:00");
    const dow = (n.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => ymd(new Date(n.getTime() + (i - dow) * 86400000)));
  })();
  const weekDone = week.filter((d) => done.has(d)).length;
  const dayBefore = ymd(new Date(new Date(day + "T12:00:00").getTime() - 86400000));
  const lit = done.has(day);
  const fire = lit ? "lit" : p.streak > 0 && p.last === dayBefore ? "low" : "cold";

  // A big goal missed by a long way for a week: offer a smaller one. Streaks never depend on the goal.
  const lastWeek = !today ? [] : Array.from({ length: 7 }, (_, i) => ymd(new Date(new Date(today + "T12:00:00").getTime() - (i + 1) * 86400000)));
  const usedLongEnough = !!today && [...p.days, ...p.study].some((d) => d.day <= lastWeek[6]);
  const offerSmaller = !noOffer && p.goal >= 50 && usedLongEnough && lastWeek.reduce((n, d) => n + dayTotal(d), 0) < 7 * p.goal * 60 * 0.25;

  const examIn = (exam: string | null) => {
    if (!exam || !today) return "";
    const n = Math.round((new Date(exam.slice(0, 10) + "T12:00:00").getTime() - new Date(today + "T12:00:00").getTime()) / 86400000);
    return n < 0 ? "" : n === 0 ? " · Exam today" : n === 1 ? " · Exam tomorrow" : ` · Exam in ${n} days`;
  };

  const tiles: [string, string, string, string, string, string][] = [
    ["/practice/generate", "target", "Make a quiz", "Notes or a topic", "var(--p)", "var(--onp)"],
    ["/practice/essay", "pencil", "Essay marking", "Kiki grades you", "var(--grape)", "var(--onc)"],
    ["/library?tab=school", "book", "Past questions", "By your class rep", "var(--sky)", "var(--onc)"],
    ["/tutors", "user", "Find a tutor", "Book a session", "var(--gold)", "var(--ink-on-gold)"],
  ];

  // One thing at a time: students waiting, then a session that's over, then a new tutor message, then the Leaderboard.
  const right = sig.asks > 0
    ? { href: "/tutors/sessions", c: "var(--gold)", ink: "var(--ink-on-gold)", icon: "calendar", badge: sig.asks,
        t: sig.asks === 1 ? "A student is waiting for you" : `${sig.asks} students are waiting for you`,
        s: `Reply in the chat, or decline ${sig.asks === 1 ? "their request" : "their requests"}.` }
    : sig.ended?.length
    ? { href: sig.ended.length === 1 ? `/tutors/sessions/${sig.ended[0]}` : "/tutors/sessions", c: "var(--gold)", ink: "var(--ink-on-gold)", icon: "calendar", badge: sig.ended.length > 1 ? sig.ended.length : 0,
        t: sig.ended.length === 1 ? "Did it happen?" : `Did ${sig.ended.length} sessions happen?`, s: sig.ended.length === 1 ? "Tell us how your tutor session went." : "Tell us how each one went." }
    : sig.unread > 0
    ? { href: "/tutors/sessions", c: "var(--p)", ink: "var(--onp)", icon: "send", badge: 0,
        t: sig.unread === 1 ? "New message in a tutor chat" : `New messages in ${sig.unread} tutor chats`,
        s: "Open My sessions to reply." }
    : { href: "/leaderboard", c: "var(--sky)", ink: "var(--onc)", icon: "trophy", badge: 0, t: "Leaderboard", s: "See who's on top this week" };

  return (
    <main className="hm" style={sky ? { "--deep": `color-mix(in srgb, ${sky} 62%, #020807)` } as CSSProperties : undefined}>
      <FireDefs />
      {/* On phones this stays at the top while everything else slides under its glass. */}
      <div className="hm-hd">
        <Link href="/me" className="hm-who">
          {p.avatar ? <Avatar url={p.avatar} name={p.name} size={40} /> : <KikiFace size={40} ring="#fff" />}
          <span style={{ minWidth: 0 }}>
            <span className="xs b8" style={{ display: "block", opacity: 0.85, fontSize: 11.5, lineHeight: 1.2 }}>{steps && stepsDone(steps) < 3 ? "Welcome" : hi}</span>
            <span className="h2" style={{ display: "block", fontSize: 19, lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{steps && stepsDone(steps) < 3 ? `Hi ${p.name}` : p.name}</span>
          </span>
        </Link>
        <Link href="/leaderboard" className="pill hm-xp" aria-label={`${p.xp} XP, open the leaderboard`}><Bolt size={19} color="#7CC4FF" />{p.xp.toLocaleString("en-US")}</Link>
      </div>
      <div className={`hm-camp${panes ? " sky" : ""}`} ref={panel} style={panes ? { background: `linear-gradient(178deg, ${scene.sky[0]} 12%, ${scene.sky[1]} 66%)` } : undefined}>
        {steps && stepsDone(steps) < 3 && <StepsPanel steps={steps} />}

        {/* Daily goal and this week: stacked on phones, side by side on wide screens. They come in once the first quiz is done. */}
        {panes && <div className="hm-panes">
          <div className="hm-m">
            <FireScene scene={scene.key} state={fire} before={streak > 1 ? "low" : "cold"} day={day} />
            <div className="hm-l">
              {streak > 0 ? (
                <Link href="/me" className="hm-s" aria-label={`${streak} day streak`}>
                  <BigFire size={56} />
                  <span><span className="f hm-n">{streak}</span><span className="xs b8" style={{ display: "block", opacity: 0.85 }}>day streak</span></span>
                </Link>
              ) : (
                <Link href="/me" className="hm-s" style={{ minHeight: 56 }}>
                  <Flame size={56} muted />
                  <span className="f hm-first">Light your first flame today</span>
                </Link>
              )}
              <p className="xs b9" style={{ marginTop: 7, opacity: 0.85 }}>Daily goal</p>
              <p className="f hm-g">{pct >= 100 ? "Goal smashed!" : mins < 60 && p.goal < 60 ? `${mins} of ${p.goal} min` : `${formatMins(mins)} of ${formatMins(p.goal)}`}</p>
              <div className="bar" style={{ height: 12, marginTop: 6, background: "rgba(255,255,255,.18)" }}><i style={{ width: `${pct}%`, background: "#FFC83D" }} /></div>
              <Link href={resume?.href || "/practice/generate"} className="btn white hm-go">
                {resume ? "Resume quiz" : fire === "lit" ? "Keep going" : fire === "low" ? "Keep it burning" : "Light the fire"}
              </Link>
            </div>
            <div className="hm-r">
              <Link href="/study" className="hm-timer"><Icon name="clock" size={16} sw={2.6} />Study timer</Link>
            </div>
          </div>

          <div className="hm-w">
            <div className="flex items-center justify-between">
              <p className="h3" style={{ fontSize: 14.5 }}>This week</p>
              <p className="xs b8" style={{ opacity: 0.85 }}>{weekDone ? `${weekDone} day${weekDone === 1 ? "" : "s"} strong` : "Start your week"}</p>
            </div>
            <div className="hm-wk">
              {week.map((d, i) => {
                const ok = done.has(d), isT = d === today;
                const letter = "SMTWTFS"[new Date(d + "T12:00:00").getDay()];
                // A moving flame = practised. Today, not yet practised = an unlit flame in a dashed ring.
                return (
                  <div key={d} className={`hm-dy${isT ? " now" : ""}`}>
                    <span>{letter}</span>
                    <i className={`hm-o ${ok ? "lit" : isT ? "due" : "off"}`} aria-label={`${letter}: ${ok ? "practised" : isT ? "today, not practised yet" : "not practised"}`}>
                      {ok ? <Fire size={24} n={i} /> : isT ? <Flame size={17} muted /> : null}
                    </i>
                  </div>
                );
              })}
            </div>
            {today && !done.has(today) && (
              <p className="xs b7 hm-tip">Finish a quiz, an essay or 3 Kiki questions today.</p>
            )}
          </div>
        </div>}
      </div>

      <div className="hm-body">
        {steps && <FirstSteps steps={steps} school={!p.needSchool} course={p.courses[0]?.name ?? null} streak={streak} onSkip={() => endSteps("skip")} onDone={() => endSteps("done")} />}
        <div className="hm-two">
          <Link href="/buddies" className="card hm-bx">
            <span className="hm-bx-t"><span className="ico-t" style={{ background: "var(--grape)", color: "var(--onc)" }}><Icon name="users" size={20} /></span><span className="h3">Study buddies</span></span>
            {sig.pending > 0 && <span className="hm-bdg">{sig.pending}</span>}
            <span className="xs mu">{sig.pending ? "Someone wants to study with you" : "Keep each other's streaks alive"}</span>
          </Link>
          {/* Tutors see waiting requests here too, because most haven't turned on phone notifications. */}
          <Link href={right.href} className="card hm-bx hm-tint" style={{ ["--c" as string]: right.c }}>
            <span className="hm-bx-t"><span className="ico-t" style={{ background: right.c, color: right.ink }}><Icon name={right.icon} size={20} /></span><span className="h3">{right.t}</span></span>
            {right.badge > 0 && <span className="hm-bdg">{right.badge}</span>}
            <span className="xs mu">{right.s}</span>
          </Link>
        </div>

        {/* The notices share one swipe row, and the row goes away when there are none. */}
        <div className="hm-ns noscroll" ref={notices}>
          <ChallengeTip check={check} />
          {offerSmaller && (
            <div className="card hm-nt" style={{ ["--c" as string]: "var(--p)" }}>
              <span className="ico-t" style={{ background: "var(--p)", color: "var(--onp)" }}><Icon name="target" size={19} /></span>
              <span className="hm-nt-t"><span className="h3">Kiki says</span><span className="xs mu b7">Want a smaller goal?</span></span>
              <span className="hm-mini">
                <button onClick={() => { try { localStorage.setItem("pp-goal-offer", weekKey(new Date())); } catch {} setNoOffer(true); }}>Keep it</button>
                <Link href="/me/settings/study?goal=1" className="on">Change</Link>
              </span>
            </div>
          )}
          {repNew && p.rep && (
            <div className="card hm-nt" style={{ ["--c" as string]: "var(--p)" }}>
              <span className="ico-t" style={{ background: "var(--p)", color: "var(--onp)" }}><Icon name="shield" size={19} /></span>
              <Link href="/me/class-rep" className="hm-nt-t"><span className="h3">{p.rep.title}</span><span className="xs mu b7">{p.rep.sub}</span></Link>
              <button className="hm-x fa" aria-label="Not now" onClick={() => { try { localStorage.setItem(`pp-rep-seen-${p.rep!.id}`, "1"); } catch {} setRepNew(false); }}><Icon name="close" size={15} sw={3} /></button>
            </div>
          )}
          {/* Students who signed up before the school list (or skipped it) pick their school once. */}
          {p.needSchool && !noSchoolTip && (
            <div className="card hm-nt" style={{ ["--c" as string]: "var(--sky)" }}>
              <span className="ico-t" style={{ background: "var(--sky)", color: "var(--onc)" }}><Icon name="grad" size={19} /></span>
              <Link href="/me/edit?pick=school" className="hm-nt-t"><span className="h3">Pick your school</span><span className="xs mu b7">So your class and courses match</span></Link>
              <button className="hm-x fa" aria-label="Not now" onClick={() => { try { localStorage.setItem("pp-school-tip", weekKey(new Date())); } catch {} setNoSchoolTip(true); }}><Icon name="close" size={15} sw={3} /></button>
            </div>
          )}
          <InstallTip />
          <NotifyTip />
          <PasskeyTip />
        </div>

        <h2 className="h2">Practice</h2>
        <div className="hm-tiles">
          {tiles.map(([href, ic, t, s, col, ink]) => (
            <Link key={t} href={href} className="hm-pc" style={{ ["--c" as string]: col }}>
              <span className="ico-t" style={{ background: col, color: ink }}><Icon name={ic} size={24} /></span>
              <span style={{ minWidth: 0 }}>
                <span className="h3">{t}</span>
                <span className="xs mu b7">{s}</span>
              </span>
            </Link>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <h2 className="h2">Your courses</h2>
          <Link href="/me/courses" className="sm b9 tap" style={{ color: "var(--p)" }}>See all</Link>
        </div>
        {p.courses.length === 0 ? (
          <Link href="/me/courses" className="card flat flex items-center gap-3" style={{ padding: 14, borderStyle: "dashed" }}>
            <Icon name="plus" size={20} sw={3} className="mu" /><p className="mu sm b8">Add your courses so Kiki and your quizzes match your class</p>
          </Link>
        ) : (
          <div className="card hm-lst">
            {p.courses.map((c, i) => {
              const [col, deep, ink] = TONES[i % TONES.length];
              return (
                <Link key={c.id} href={`/me/courses/${c.id}`} className="hm-li">
                  <span className="hm-lb" style={{ background: `linear-gradient(150deg, ${col}, ${deep})`, color: ink }}>{shortCode(c.code)}</span>
                  <span className="hm-li-m">
                    <span className="h3">{c.name || c.code}</span>
                    <span className="xs mu b7">{c.code}{examIn(c.exam)}</span>
                    <span className="bar thin" style={{ display: "block", height: 9 }}><i style={{ width: `${c.pct ?? 0}%`, background: col }} /></span>
                  </span>
                  {/* No quiz yet means no score, not 0%. */}
                  <span className={`f hm-li-p${c.pct === null ? " fa" : ""}`} aria-label={c.pct === null ? "No score yet" : `${c.pct}% ready`}>{c.pct === null ? "–" : `${c.pct}%`}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
