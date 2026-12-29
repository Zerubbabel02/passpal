"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, TabIcon } from "./Icon";
import { Avatar, KikiFace } from "./Kiki";
import { NAV_ITEMS, navActive, useTapped } from "./nav";
import { useInstall } from "./InstallApp";

const EXTRA = [
  ["users", "Study buddies", "Buddies", "/buddies", "var(--grape)"],
  ["trophy", "Leaderboard", "Ranks", "/leaderboard", "var(--gold-d)"],
  ["gear", "Settings", "Settings", "/me#settings", "var(--muted)"],
] as const;

// Left-hand navigation on tablets (an icon rail) and computers (a full sidebar). Hidden on phones, which use
// the bottom tab bar. Same five places as the tab bar, plus quick links that sit inside Profile on phones.
export default function SideNav({ name, avatar }: { name: string; avatar: string | null }) {
  const path = usePathname();
  const [tapped, tap] = useTapped(path);
  const app = useInstall();
  return (
    <>
    <nav className="sidenav" aria-label="Main">
      <Link href="/home" className="snav-logo" aria-label="PassPal home">
        <KikiFace size={40} ring="var(--p)" />
        <span className="word f" style={{ fontSize: 24, fontWeight: 700 }}>PassPal</span>
      </Link>
      {NAV_ITEMS.map(([k, label, href, col]) => {
        const on = tapped ? tapped === href : navActive(path, k, href) && !EXTRA.some((e) => path.startsWith(e[3]));
        return (
          <Link key={k} href={href} prefetch onClick={tap(href)} className={`snav${on ? " on" : ""}`} style={{ ["--tc" as string]: col }} aria-current={on ? "page" : undefined}>
            <TabIcon name={k} active={on} size={30} />
            <span className="lbl-short">{label}</span><span className="lbl-full">{label}</span>
          </Link>
        );
      })}
      <div className="snav-sep" />
      {EXTRA.map(([ic, full, short, href, col]) => {
        const on = tapped ? false : path === href || path.startsWith(href + "/");
        return (
          <Link key={href} href={href} className={`snav${on ? " on" : ""}`} style={{ ["--tc" as string]: col }} aria-current={on ? "page" : undefined} title={full}>
            <span style={{ width: 30, height: 30, display: "grid", placeItems: "center" }}><Icon name={ic} size={22} /></span>
            <span className="lbl-short">{short}</span><span className="lbl-full">{full}</span>
          </Link>
        );
      })}
      <div style={{ flex: 1, minHeight: 12 }} />
      {!app.installed && (app.ready || app.os !== "other") && (
        <button className="snav" onClick={app.install} style={{ ["--tc" as string]: "var(--p)" }} title="Install the PassPal app">
          <span style={{ width: 30, height: 30, display: "grid", placeItems: "center", color: "var(--p)" }}><Icon name="phone" size={22} /></span>
          <span className="lbl-short">Install</span><span className="lbl-full">Install the app</span>
        </button>
      )}
      <Link href="/me" className="snav" title={name}>
        <Avatar url={avatar} name={name} size={32} />
        <span className="lbl-short" style={{ maxWidth: 68, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Me</span>
        <span className="lbl-full" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text)" }}>{name}</span>
      </Link>
    </nav>
    {app.sheet}
    </>
  );
}
