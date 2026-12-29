import { useState, type MouseEvent } from "react";

// The five main places, shared by the phone tab bar (BottomNav) and the tablet/computer sidebar (SideNav).
export const NAV_ITEMS = [
  ["home", "Home", "/home", "var(--p)"],
  ["lib", "Library", "/library", "var(--sky)"],
  ["kiki", "Kiki", "/kiki", "var(--grape)"],
  ["tutors", "Tutors", "/tutors", "var(--gold-d)"],
  ["me", "Profile", "/me", "var(--tail)"],
] as const;

// A tab lights up the moment it's tapped, not when its page arrives. Once the page changes, the address decides again.
export function useTapped(path: string) {
  const [tapped, setTapped] = useState<string | null>(null);
  const [seen, setSeen] = useState(path);
  if (seen !== path) { setSeen(path); setTapped(null); }
  const tap = (href: string) => (e: MouseEvent) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) setTapped(href); };
  return [seen === path ? tapped : null, tap] as const;
}

// Which tab lights up for a page. Buddies counts as Profile and the leaderboard as Home (that's where they're opened).
export function navActive(path: string, key: string, href: string) {
  return path === href || path.startsWith(href + "/") || (key === "me" && path.startsWith("/buddies")) || (key === "home" && path.startsWith("/leaderboard"));
}
