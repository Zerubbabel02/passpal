"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, Kiki, KikiFace } from "@/components/Kiki";
import { Bolt, Flame, Icon } from "@/components/Icon";
import { bucket, ymd } from "@/lib/greetings";
import { courseColor } from "@/lib/courses";
import PasskeyTip from "./PasskeyTip";
import ChallengeTip from "./ChallengeTip";
import { InstallTip } from "@/components/InstallApp";
import NotifyTip from "./NotifyTip";
import { formatMins } from "@/lib/goals";
import { flushStudy, pendingToday } from "@/lib/studyTime";

type Props = {
  name: string; avatar: string | null; streak: number; xp: number; last: string | null; goal: number; pending: number; asks: number; unread: number; needSchool?: boolean; rep?: { id: string; title: string; sub: string } | null;
  days: { day: string; seconds: number }[]; study: { day: string; seconds: number }[]; courses: { id: string; code: string; name: string; pct: number; exam: string | null }[];
};
// Changes every Monday, so a dismissed offer can come back next week.
const weekKey = (d: Date) => ymd(new Date(d.getTime() - ((d.getDay() + 6) % 7) * 86400000));
const HI = { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Up late" } as const;

export default function HomeView(p: Props) {
  // Dates depend on the phone's clock, so they are worked out in the browser after the first render.
  const [today, setToday] = useState("");
  const [yesterday, setYesterday] = useState("");
  const [hi, setHi] = useState("Hello");
  const [resume, setResume] = useState<{ href: string; label: string } | null>(null);
  // A new class rep sees this card until they open their class rep page once.
  const [repNew, setRepNew] = useState(false);
  // Study time still on its way from this phone, and whether the smaller-goal offer was dismissed this week.
  const [unsent, setUnsent] = useState(0);
  const [noOffer, setNoOffer] = useState(true);
  useEffect(() => {
    const n = new Date();
    setToday(ymd(n));
    setUnsent(pendingToday());
    flushStudy();
    try { setNoOffer(localStorage.getItem("pp-goal-offer") === weekKey(n)); } catch {}
    setYesterday(ymd(new Date(n.getTime() - 86400000)));
    setHi(HI[bucket(n.getHours())]);
    try { const r = JSON.parse(localStorage.getItem("pp-resume") || "null"); if (r?.href) setResume(r); } catch {}
    try { if (p.rep && !localStorage.getItem(`pp-rep-seen-${p.rep.id}`)) setRepNew(true); } catch {}
  }, []);

  const alive = !!today && (p.last === today || p.last === yesterday);
  const streak = alive ? p.streak : 0;
  const dayTotal = (d: string) => (p.days.find((x) => x.day === d)?.seconds ?? 0) + p.study.filter((x) => x.day === d).reduce((n, x) => n + x.seconds, 0);
  const secs = dayTotal(today) + unsent;
  const mins = Math.floor(secs / 60);
  const pct = Math.min(100, Math.round((mins / Math.max(1, p.goal)) * 100));
  const done = new Set(p.days.filter((d) => d.seconds > 0).map((d) => d.day));
  if (p.last) done.add(p.last);

  // Monday to Sunday of the current week.
  const week = (() => {
    if (!today) return [] as string[];
    const n = new Date(today + "T12:00:00");
    const dow = (n.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => ymd(new Date(n.getTime() + (i - dow) * 86400000)));
  })();
  const weekDone = week.filter((d) => done.has(d)).length;

  // A big goal missed by a long way for a week: offer a smaller one. Streaks never depend on the goal.
  const lastWeek = !today ? [] : Array.from({ length: 7 }, (_, i) => ymd(new Date(new Date(today + "T12:00:00").getTime() - (i + 1) * 86400000)));
  const usedLongEnough = !!today && [...p.days, ...p.study].some((d) => d.day <= lastWeek[6]);
  const offerSmaller = !noOffer && p.goal >= 50 && usedLongEnough && lastWeek.reduce((n, d) => n + dayTotal(d), 0) < 7 * p.goal * 60 * 0.25;

  const tiles: [string, string, string, string, string][] = [
    ["/practice/generate", "target", "Make a quiz", "Your notes or any topic", "var(--p)"],
    ["/practice/essay", "pencil", "Essay marking", "Kiki grades you", "var(--grape)"],
    ["/library?tab=school", "book", "Past questions", "From your class rep", "var(--sky)"],
    ["/tutors", "user", "Find a tutor", "Book a session", "var(--gold)"],
  ];

  return (
    <main className="pg">
      <div className="flex items-center justify-between" style={{ gap: 8 }}>
        <Link href="/me" className="flex items-center gap-3" style={{ minWidth: 0 }}>
          {p.avatar ? <Avatar url={p.avatar} name={p.name} size={46} /> : <KikiFace size={46} ring="var(--p)" />}
          <div style={{ minWidth: 0 }}>
            <p className="xs mu b8">{hi}</p>
            <p className="h2" style={{ fontSize: 22, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</p>
          </div>
        </Link>
        <div className="flex gap-2">
          <Link href="/me" className="pill" aria-label={`${streak} day streak`}><Flame muted={!streak} />{streak}</Link>
          <Link href="/leaderboard" className="pill" aria-label={`${p.xp} XP, open the leaderboard`}><Bolt />{p.xp}</Link>
        </div>
      </div>

      {/* Daily goal and this week: stacked on phones, side by side on wide screens. */}
      <div className="grid gap-[14px] lg:grid-cols-2" style={{ marginTop: 14 }}>
      <div style={{ borderRadius: 28, background: "linear-gradient(160deg, var(--p), var(--pd))", color: "var(--onp)",
        padding: "18px 18px 16px", position: "relative", overflow: "hidden", boxShadow: "0 5px 0 color-mix(in srgb, var(--pd) 70%, #000)" }}>
        <div style={{ position: "absolute", right: -16, bottom: -6 }}><Kiki mood={pct >= 100 ? "cheer" : "wave"} size={128} /></div>
        <p className="xs b9" style={{ opacity: 0.85 }}>Daily goal</p>
        <p className="f" style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.05, marginTop: 2 }}>
          {pct >= 100 ? "Goal smashed!" : mins < 60 && p.goal < 60 ? `${mins} of ${p.goal} min` : `${formatMins(mins)} of ${formatMins(p.goal)}`}
        </p>
        <div className="bar" style={{ width: 170, marginTop: 12, background: "rgba(0,0,0,.18)" }}><i style={{ width: `${pct}%`, background: "#fff" }} /></div>
        <Link href={resume?.href || "/practice/generate"} className="btn white sm2" style={{ width: 150, marginTop: 14, marginBottom: 2 }}>
          {resume ? "Resume quiz" : mins > 0 ? "Keep going" : "Start practising"}
        </Link>
      </div>

      <Link href="/study" className="card flat flex items-center gap-3" style={{ marginTop: 10, padding: "10px 14px" }}>
        <span className="ico-t" style={{ width: 36, height: 36, borderRadius: 12, background: "var(--sky)", color: "#fff" }}><Icon name="clock" size={18} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="sm b9" style={{ display: "block" }}>Study timer</span>
          <span className="xs mu b7">Paper notes and textbooks count too</span>
        </span>
        <Icon name="chev" size={18} className="fa" />
      </Link>
      {offerSmaller && (
        <div className="card flex items-center gap-3" style={{ marginTop: 10, padding: "10px 14px" }}>
          <p className="xs b8" style={{ flex: 1 }}>Kiki says: {formatMins(p.goal)} a day has been a stretch this week. Want a smaller goal for now?</p>
          <button className="xs b8 mu" onClick={() => { try { localStorage.setItem("pp-goal-offer", weekKey(new Date())); } catch {} setNoOffer(true); }}>Keep it</button>
          <Link href="/me/settings?goal=1" className="chip on" style={{ height: 34 }}>Change</Link>
        </div>
      )}

      <div className="card" style={{ padding: "12px 14px 14px", borderRadius: 24 }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <p className="h3" style={{ fontSize: 16 }}>This week</p>
          <p className="xs mu b8">{weekDone ? `${weekDone} day${weekDone === 1 ? "" : "s"} strong` : "Start your week"}</p>
        </div>
        <div className="flex justify-between">
          {week.map((d) => {
            const ok = done.has(d), isT = d === today;
            const letter = "SMTWTFS"[new Date(d + "T12:00:00").getDay()];
            // Gold tick = practised. Today, not yet practised = an empty dashed ring (nothing lit yet).
            return (
              <div key={d} className="flex flex-col items-center gap-1">
                <span className="xs b8" style={{ color: isT ? "var(--p)" : "var(--muted)" }}>{letter}</span>
                <div className="av" aria-label={`${letter}: ${ok ? "practised" : isT ? "today, not practised yet" : "not practised"}`}
                  style={{ width: 34, height: 34, color: "#fff",
                    background: ok ? "linear-gradient(180deg,#FFC83D,#FF9F1C)" : isT ? "transparent" : "var(--track)",
                    border: isT ? `2.5px ${ok ? "solid" : "dashed"} var(--p)` : undefined, boxShadow: ok ? "inset 0 -3px 0 rgba(0,0,0,.12)" : undefined }}>
                  {ok ? <Icon name="check" size={18} sw={3.2} /> : null}
                </div>
              </div>
            );
          })}
        </div>
        {today && !done.has(today) && (
          <p className="xs mu b7" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6 }}>
            <Flame size={15} muted />
            {streak ? `Finish a quiz, an essay or 3 questions with Kiki today to keep your ${streak} day streak.` : "Finish a quiz, an essay or 3 questions with Kiki to start your streak."}
          </p>
        )}
      </div>
      </div>

      {repNew && p.rep && (
        <Link href="/me/class-rep" className="card flex items-center gap-3" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))",
          background: "linear-gradient(135deg, color-mix(in srgb, var(--p) 16%, var(--card)), var(--card) 70%)" }}>
          <span className="ico-t" style={{ background: "var(--p)", color: "var(--onp)" }}><Icon name="shield" size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="h3" style={{ display: "block" }}>{p.rep.title}</span>
            <span className="xs mu b7">{p.rep.sub}. See what you can do.</span>
          </span>
          <Icon name="chev" size={18} className="fa" />
        </Link>
      )}
      {/* Tutors see waiting requests here too, because most haven't turned on phone notifications. */}
      {p.asks === 0 && p.unread > 0 && (
        <Link href="/tutors/sessions" className="card flex items-center gap-3" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))" }}>
          <span className="ico-t" style={{ background: "var(--p)", color: "var(--onp)" }}><Icon name="send" size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="h3" style={{ display: "block" }}>{p.unread === 1 ? "New message in a tutor chat" : `New messages in ${p.unread} tutor chats`}</span>
            <span className="xs mu b7">Open My sessions to reply.</span>
          </span>
          <Icon name="chev" size={18} sw={3} className="fa" />
        </Link>
      )}
      {p.asks > 0 && (
        <Link href="/tutors/sessions" className="card flex items-center gap-3" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--gold) 55%, var(--cb))",
          background: "linear-gradient(135deg, color-mix(in srgb, var(--gold) 18%, var(--card)), var(--card) 70%)" }}>
          <span className="ico-t" style={{ background: "var(--gold)", color: "var(--ink-on-gold)" }}><Icon name="calendar" size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="h3" style={{ display: "block" }}>{p.asks === 1 ? "A student is waiting for you" : `${p.asks} students are waiting for you`}</span>
            <span className="xs mu b7">Reply in the chat, or decline {p.asks === 1 ? "their request" : "their requests"}.</span>
          </span>
          <span className="av b9 xs" style={{ width: 24, height: 24, background: "var(--tail)", color: "#fff" }}>{p.asks}</span>
          <Icon name="chev" size={18} sw={3} className="fa" />
        </Link>
      )}
      {/* Students who signed up before the school list (or skipped it) pick their school once. */}
      {p.needSchool && (
        <Link href="/me/edit?pick=school" className="card flex items-center gap-3" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--sky) 40%, var(--cb))" }}>
          <span className="ico-t" style={{ background: "var(--sky)", color: "#fff" }}><Icon name="grad" size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="h3" style={{ display: "block" }}>Pick your school</span>
            <span className="xs mu b7">Choose it from the list once, so your class and courses match.</span>
          </span>
          <Icon name="chev" size={18} className="fa" />
        </Link>
      )}
      <InstallTip />
      <NotifyTip />
      <ChallengeTip />
      <PasskeyTip />

      <Link href="/buddies" className="card flex items-center gap-3" style={{ marginTop: 14, padding: "12px 14px" }}>
        <div className="ico-t" style={{ background: "var(--grape)", color: "#fff" }}><Icon name="users" size={22} /></div>
        <div style={{ flex: 1 }}>
          <p className="h3" style={{ fontSize: 16 }}>Study buddies</p>
          <p className="xs mu">{p.pending ? "Someone wants to study with you" : "Keep each other's streaks alive"}</p>
        </div>
        {p.pending > 0 && <span className="av b9 xs" style={{ width: 24, height: 24, background: "var(--tail)", color: "#fff" }}>{p.pending}</span>}
        <Icon name="chev" size={18} sw={3} className="fa" />
      </Link>

      <h2 className="h2" style={{ margin: "18px 0 10px" }}>Practice</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {tiles.map(([href, ic, t, s, col]) => (
          <Link key={t} href={href} className="card" style={{ padding: 14, minHeight: 112 }}>
            <div className="ico-t" style={{ background: col, color: col === "var(--gold)" ? "var(--ink-on-gold)" : "#fff" }}><Icon name={ic} size={22} /></div>
            <p className="h3" style={{ marginTop: 12 }}>{t}</p>
            <p className="xs mu" style={{ marginTop: 2 }}>{s}</p>
          </Link>
        ))}
      </div>

      <div className="flex items-baseline justify-between" style={{ margin: "18px 0 10px" }}>
        <h2 className="h2">Your courses</h2>
        <Link href="/me/courses" className="sm b9" style={{ color: "var(--p)" }}>See all</Link>
      </div>
      {p.courses.length === 0 ? (
        <Link href="/me/courses" className="card flat flex items-center gap-3" style={{ padding: 14, borderStyle: "dashed" }}>
          <Icon name="plus" size={20} sw={3} className="mu" /><p className="mu sm b8">Add your courses so Kiki and your quizzes match your class</p>
        </Link>
      ) : (
        <div className="flex gap-3 noscroll bleed md:flex-wrap" style={{ overflowX: "auto", paddingBottom: 6 }}>
          {p.courses.map((c, i) => (
            <Link key={c.id} href={`/me/courses/${c.id}`} className="card" style={{ width: 128, flex: "none", padding: 12 }}>
              <p className="xs b8 mu">{c.code}</p>
              <p className="f" style={{ fontSize: 26, fontWeight: 700, marginTop: 2 }}>{c.pct}%</p>
              <div className="bar thin" style={{ marginTop: 8 }}><i style={{ width: `${c.pct}%`, background: courseColor(i) }} /></div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
