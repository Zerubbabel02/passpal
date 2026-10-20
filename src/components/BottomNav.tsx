"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TabIcon } from "./Icon";

const items = [
  ["home", "Home", "/home", "var(--p)"],
  ["lib", "Library", "/library", "var(--sky)"],
  ["kiki", "Kiki", "/kiki", "var(--grape)"],
  ["tutors", "Tutors", "/tutors", "var(--gold-d)"],
  ["me", "Profile", "/me", "var(--tail)"],
] as const;

export default function BottomNav() {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="Main">
      {items.map(([k, label, href, col]) => {
        const on = path === href || path.startsWith(href + "/") || (k === "me" && path.startsWith("/buddies")) || (k === "home" && path.startsWith("/leaderboard"));
        return (
          <Link key={k} href={href} prefetch className={`tab${on ? " on" : ""}`} style={{ ["--tc" as string]: col }} aria-current={on ? "page" : undefined}>
            <div className="fr"><TabIcon name={k} active={on} /></div>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
