"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TabIcon } from "./Icon";
import { NAV_ITEMS, navActive, useTapped } from "./nav";

// Phone tab bar. On tablets and computers it hides and SideNav takes over (see globals.css).
export default function BottomNav() {
  const path = usePathname();
  const [tapped, tap] = useTapped(path);
  return (
    <nav className="tabbar" aria-label="Main">
      {NAV_ITEMS.map(([k, label, href, col]) => {
        const on = tapped ? tapped === href : navActive(path, k, href);
        return (
          <Link key={k} href={href} prefetch onClick={tap(href)} className={`tab${on ? " on" : ""}`} style={{ ["--tc" as string]: col }} aria-current={on ? "page" : undefined}>
            <div className="fr"><TabIcon name={k} active={on} /></div>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
