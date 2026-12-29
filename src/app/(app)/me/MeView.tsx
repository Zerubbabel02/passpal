"use client";
import Link from "next/link";
import { Avatar } from "@/components/Kiki";
import { Bolt, Flame, Icon } from "@/components/Icon";
import Badges from "./Badges";
import MeSettings from "./MeSettings";
import { roleName } from "@/lib/classRep";
import { levelLabel } from "@/lib/levels";
import { graceEnds, premiumDate } from "@/lib/premium";
import { useFresh } from "@/lib/useFresh";
import type { MeData } from "@/lib/meData";

// Profile (blueprint p.20): photo, name, stats and badges, then MeSettings (Needs attention, My study, settings, Sign out).
export default function MeView({ first }: { first: MeData }) {
  const d = useFresh(first, "/api/me");
  const { p, roles, premiumTill } = d;
  const name = p.full_name || p.display_name || "Student";
  const tags = [p.level ? levelLabel(p.level) : null, p.department, p.school].filter(Boolean) as string[];
  const tiles: [React.ReactNode, string | number, string][] = [
    [<Flame key="f" size={20} />, d.streak, "Streak"],
    [<Icon key="t" name="trophy" size={20} style={{ color: "var(--gold-t)" }} />, p.streak_best ?? 0, "Best"],
    [<Bolt key="b" size={20} />, (p.xp ?? 0).toLocaleString(), "XP"],
    [<Icon key="q" name="target" size={20} style={{ color: "var(--p)" }} />, d.quizzes, "Quizzes"],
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

        <Badges badges={d.badges} />

        <MeSettings goal={p.daily_goal_minutes} rep={roles[0] ? `${roleName(roles[0])} · ${levelLabel(roles[0].level)}` : ""} email={p.email ?? ""}
          courses={d.courses ? `${d.courses}${d.avg === null ? "" : ` · ${d.avg}% ready`}` : "Add yours"} buddies={d.buddies}
          alerts={[p.notify_challenges, p.notify_buddies, p.reminder_on].filter((x) => x ?? true).length}
          lb={p.show_on_leaderboard ?? true} online={p.share_online ?? true} tone={p.kiki_tone || "chill"}
          greetings={p.greetings_on ?? true} sound={!!p.sound_on} theme={p.theme || "auto"} accent={p.accent || "green"}
          premium={d.pay ? (premiumTill ? (Date.parse(premiumTill) > Date.now() ? `Until ${premiumDate(premiumTill)}` : `Renew by ${premiumDate(graceEnds(premiumTill))}`) : "Go Premium") : null} />
      </div>
    </main>
  );
}
