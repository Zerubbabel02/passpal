import type { PushState } from "@/lib/pushClient";

// The Profile tab's settings (Smart List, 3 Nov 2026): eight groups, each on its own screen.
// Every icon is used once on the tab's lower half, so pick a new one for any new group.
export const SETTINGS_GROUPS = [
  { key: "study", title: "Study", icon: "grad", col: "var(--sky)", about: "Your daily target, and class rep tools." },
  { key: "notifications", title: "Notifications", icon: "bell", col: "var(--gold-d)", about: "What PassPal can alert you about on this phone." },
  { key: "privacy", title: "Privacy", icon: "eye", col: "var(--grape)", about: "What other students can see about you." },
  { key: "kiki", title: "Kiki", icon: "spark", col: "var(--p)", about: "How Kiki talks to you." },
  { key: "look", title: "Look and feel", icon: "palette", col: "var(--sky)", about: "" },
  { key: "phone", title: "This phone", icon: "phone", col: "var(--muted)", about: "The app on this phone, and the files it keeps for offline use." },
  { key: "account", title: "Account", icon: "user", col: "var(--grape)", about: "Your email and how you sign in." },
  { key: "help", title: "Help", icon: "help", col: "var(--p)", about: "Get help, read the rules, or leave PassPal." },
] as const;
// Look and feel keeps its own page with the live preview.
export const groupHref = (key: string) => (key === "look" ? "/me/appearance" : `/me/settings/${key}`);

export const TONES: [string, string, string][] = [["chill", "Chill", "Friendly and relaxed (default)"], ["focused", "Focused", "Short and straight to the point"], ["naija", "Naija flavour", "How far? Small pidgin warmth"]];
export const ACCENT_NAMES: Record<string, string> = { green: "Kiki Green", ocean: "Ocean", sunset: "Sunset", grape: "Grape", rose: "Rose" };
export const PUSH_LABEL: Record<PushState, string> = { on: "On", off: "Turn on", blocked: "Blocked", "needs-install": "Install the app first", unsupported: "Not on this browser" };
