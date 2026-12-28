import Link from "next/link";
import { getMe } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import { badgesFor } from "@/lib/badges";
import { badgeStats } from "@/lib/badgeStats";
import { liveStreak } from "@/lib/time";
import { Avatar } from "@/components/Kiki";
import { Bolt, Flame, Icon } from "@/components/Icon";
import Badges from "./Badges";
import MeSettings from "./MeSettings";
import { myRoles, roleName } from "@/lib/classRep";
import { levelLabel } from "@/lib/levels";
import { paymentsOpen, premiumUntil } from "@/lib/plan";
import { graceEnds, premiumDate } from "@/lib/premium";

// Profile (blueprint p.20): photo, name, stats and badges, then MeSettings (Needs attention, My study, settings, Sign out).
export default async function Me() {
  const { supabase, user, profile: p } = await getMe();
  const [did, courses, roles, premiumTill] = await Promise.all([
    badgeStats(supabase, user.id, p),
    myCourses(supabase, user.id),
    myRoles(supabase, user.id),
    paymentsOpen(user.id) ? premiumUntil(user.id).catch(() => null) : null,
  ]);
  const pay = paymentsOpen(user.id);
  const stats = await courseStats(supabase, user.id, courses);
  const badges = badgesFor(did);
  const name = p.full_name || p.display_name || "Student";
  const scored = stats.filter((c) => c.attempts); // a course with no quiz yet has no score, which is not 0%
  const avg = scored.length ? Math.round(scored.reduce((s, c) => s + c.readiness, 0) / scored.length) : null;
  const tags = [p.level ? levelLabel(p.level) : null, p.department, p.school].filter(Boolean) as string[];
  const tiles: [React.ReactNode, string | number, string][] = [
    [<Flame key="f" size={20} />, liveStreak(p.streak_count, p.last_practiced_date), "Streak"],
    [<Icon key="t" name="trophy" size={20} style={{ color: "var(--gold-t)" }} />, p.streak_best ?? 0, "Best"],
    [<Bolt key="b" size={20} />, (p.xp ?? 0).toLocaleString(), "XP"],
    [<Icon key="q" name="target" size={20} style={{ color: "var(--p)" }} />, did.quizzes, "Quizzes"],
  ];

  return (
    <main className="mepage">
      <div className="mehead" style={{ height: 150, position: "relative", overflow: "hidden", background: "linear-gradient(140deg, var(--p), color-mix(in srgb, var(--p) 55%, var(--sky)))",
        padding: "calc(env(safe-area-inset-top,0px) + 14px) 20px 0" }}>
        <div style={{ position: "absolute", right: -40, top: -30, width: 170, height: 170, borderRadius: "50%", background: "rgba(255,255,255,.12)" }} />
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
        {(tags.length > 0 || roles.length > 0 || premiumTill) && <div className="flex gap-2 flex-wrap" style={{ marginTop: 8 }}>
          {premiumTill && <Link href="/me/premium" className="tag y"><Icon name="star" size={12} sw={2.6} />Premium</Link>}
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

        <MeSettings goal={p.daily_goal_minutes} rep={roles[0] ? `${roleName(roles[0])} · ${levelLabel(roles[0].level)}` : ""} email={p.email ?? ""}
          courses={stats.length ? `${stats.length}${avg === null ? "" : ` · ${avg}% ready`}` : "Add yours"} buddies={did.buddies}
          alerts={[p.notify_challenges, p.notify_buddies, p.reminder_on].filter((x) => x ?? true).length}
          lb={p.show_on_leaderboard ?? true} online={p.share_online ?? true} tone={p.kiki_tone || "chill"}
          greetings={p.greetings_on ?? true} sound={!!p.sound_on} theme={p.theme || "auto"} accent={p.accent || "green"}
          premium={pay ? (premiumTill ? (Date.parse(premiumTill) > Date.now() ? `Until ${premiumDate(premiumTill)}` : `Renew by ${premiumDate(graceEnds(premiumTill))}`) : "Go Premium") : null} />
      </div>
    </main>
  );
}
