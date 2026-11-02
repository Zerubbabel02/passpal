import Link from "next/link";
import { getMe } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import { badgesFor } from "@/lib/badges";
import { liveStreak, lagosHour } from "@/lib/time";
import { Avatar } from "@/components/Kiki";
import { Bolt, Flame, Icon } from "@/components/Icon";
import Badges from "./Badges";
import { myRoles, roleName } from "@/lib/classRep";
import { levelLabel } from "@/lib/levels";

// Profile (blueprint p.20): photo, name, stats, badges, then courses, buddies and settings.
export default async function Me() {
  const { supabase, user, profile: p } = await getMe();
  const [attempts, essays, buddies, courses, roles] = await Promise.all([
    supabase.from("cbt_attempts").select("completed_at").eq("user_id", user.id).not("completed_at", "is", null),
    supabase.from("essay_submissions").select("marks_awarded, essay_questions(max_marks)").eq("user_id", user.id),
    supabase.from("friendships").select("id", { count: "exact", head: true }).eq("status", "accepted").or(`requester.eq.${user.id},addressee.eq.${user.id}`),
    myCourses(supabase, user.id),
    myRoles(supabase, user.id),
  ]);
  const stats = await courseStats(supabase, user.id, courses);
  const done = (attempts.data ?? []) as { completed_at: string }[];
  const bestEssayPct = Math.max(0, ...((essays.data ?? []) as { marks_awarded: number | null; essay_questions: { max_marks: number } | { max_marks: number }[] | null }[])
    .map((e) => { const q = Array.isArray(e.essay_questions) ? e.essay_questions[0] : e.essay_questions; return q?.max_marks ? ((e.marks_awarded ?? 0) / q.max_marks) * 100 : 0; }));
  const badges = badgesFor({
    quizzes: done.length, streakBest: p.streak_best ?? 0, bestEssayPct, buddies: buddies.count ?? 0, xp: p.xp ?? 0,
    nightOwl: done.some((a) => { const h = lagosHour(a.completed_at); return h >= 21 || h < 4; }),
  });
  const name = p.full_name || p.display_name || (p.email || "").split("@")[0] || "Student";
  const avg = stats.length ? Math.round(stats.reduce((s, c) => s + c.readiness, 0) / stats.length) : 0;
  const tags = [p.level ? levelLabel(p.level) : null, p.department, p.school].filter(Boolean) as string[];
  const tiles: [React.ReactNode, string | number, string][] = [
    [<Flame key="f" size={20} />, liveStreak(p.streak_count, p.last_practiced_date), "Streak"],
    [<Icon key="t" name="trophy" size={20} style={{ color: "var(--gold-d)" }} />, p.streak_best ?? 0, "Best"],
    [<Bolt key="b" size={20} />, (p.xp ?? 0).toLocaleString(), "XP"],
    [<Icon key="q" name="target" size={20} style={{ color: "var(--p)" }} />, done.length, "Quizzes"],
  ];

  return (
    <main className="mepage">
      <div className="mehead" style={{ height: 150, position: "relative", overflow: "hidden", background: "linear-gradient(140deg, var(--p), color-mix(in srgb, var(--p) 55%, var(--sky)))",
        padding: "calc(env(safe-area-inset-top,0px) + 14px) 20px 0" }}>
        <div style={{ position: "absolute", right: -40, top: -30, width: 170, height: 170, borderRadius: "50%", background: "rgba(255,255,255,.12)" }} />
        <div className="flex justify-end" style={{ position: "relative" }}>
          <Link href="/me/settings" className="ib" aria-label="Settings" style={{ width: 42, height: 42, background: "rgba(255,255,255,.2)", borderColor: "rgba(255,255,255,.35)", color: "#fff" }}>
            <Icon name="gear" size={21} />
          </Link>
        </div>
      </div>
      <div style={{ padding: "0 20px" }}>
        <div className="flex items-end justify-between" style={{ marginTop: -52 }}>
          <Link href="/me/edit" style={{ position: "relative", border: "4px solid var(--bg)", borderRadius: "50%" }} aria-label="Change photo">
            <Avatar url={p.avatar_url} name={name} size={96} bg="linear-gradient(135deg, var(--grape), var(--sky))" />
            <span className="av" style={{ position: "absolute", right: -2, bottom: 2, width: 30, height: 30, background: "var(--p)", color: "var(--onp)", border: "3px solid var(--bg)" }}>
              <Icon name="camera" size={15} sw={2.6} />
            </span>
          </Link>
          <Link href="/me/edit" className="chip" style={{ height: 38, color: "var(--p)" }}><Icon name="pencil" size={15} sw={2.6} />Edit profile</Link>
        </div>
        <h1 className="h1" style={{ fontSize: 26, marginTop: 10 }}>{name}</h1>
        {p.username && <p className="xs mu b8" style={{ marginTop: 2 }}>@{p.username}</p>}
        {(tags.length > 0 || roles.length > 0) && <div className="flex gap-2 flex-wrap" style={{ marginTop: 8 }}>
          {roles.map((r) => <Link key={r.id} href="/me/class-rep" className="tag g"><Icon name="shield" size={12} sw={2.6} />{roleName(r)} · {levelLabel(r.level)}</Link>)}
          {tags.map((t, i) => <span key={t} className={`tag${i === 0 && !roles.length ? " g" : ""}`}>{t}</span>)}
        </div>}

        <div className="grid grid-cols-4 gap-2" style={{ marginTop: 16 }}>
          {tiles.map(([ic, v, l]) => (
            <div key={l} className="card flex flex-col items-center" style={{ padding: "10px 2px" }}>
              {ic}<p className="f" style={{ fontSize: 19, fontWeight: 700, marginTop: 4 }}>{v}</p><p className="xs mu b8">{l}</p>
            </div>
          ))}
        </div>

        <Badges badges={badges} />

        <Link href="/me/courses" className="card flex items-center gap-3" style={{ marginTop: 16, padding: "12px 14px" }}>
          <div className="ico-t f" style={{ background: "var(--p)", color: "var(--onp)", fontWeight: 700, fontSize: 13 }}>{stats[0] ? (stats[0].code.match(/\d+/)?.[0] ?? "").slice(0, 3) || "CS" : <Icon name="book" size={20} />}</div>
          <div style={{ flex: 1 }}>
            <p className="h3" style={{ fontSize: 16 }}>My courses</p>
            <p className="xs mu">{stats.length ? `${stats.length} course${stats.length === 1 ? "" : "s"}, ${avg}% average readiness` : "Add the courses you're taking"}</p>
          </div>
          <Icon name="chev" size={18} sw={3} className="fa" />
        </Link>

        <div className="card" style={{ marginTop: 12, padding: 0, overflow: "hidden" }}>
          {[["/leaderboard", "trophy", "Leaderboard", "var(--gold-d)"], ["/buddies", "users", "Study buddies", "var(--grape)"], ["/tutors/sessions", "calendar", "Tutor sessions", "var(--gold-d)"],
            ["/me/appearance", "palette", "Appearance", "var(--sky)"], ["/me/settings", "gear", "Settings", "var(--muted)"]].map(([href, ic, label, col], i) => (
            <div key={href}>
              {i > 0 && <div className="sep" />}
              <Link href={href} className="lrow">
                <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: `color-mix(in srgb, ${col} 15%, var(--card))`, color: col, boxShadow: "none" }}><Icon name={ic} size={19} /></span>
                <span className="b8" style={{ flex: 1 }}>{label}</span><Icon name="chev" size={18} sw={3} className="fa" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
