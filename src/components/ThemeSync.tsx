"use client";
import { useEffect } from "react";

// Applies light/dark/auto and the accent colour to <html>, and mirrors them to localStorage
// so the inline script in layout.tsx can apply them before the first paint next time.
export function applyTheme(theme: string, accent: string, chosenNow = false) {
  // Picked on the Appearance page: that choice wins for the rest of this visit, even if an older saved
  // copy of a page (from before the change) tries to re-apply the previous colours.
  if (chosenNow) { try { sessionStorage.setItem("pp-theme-chosen", "1"); } catch {} }
  const dark = theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const h = document.documentElement;
  h.dataset.theme = dark ? "dark" : "light";
  h.dataset.accent = accent;
  try {
    localStorage.setItem("pp-theme", theme);
    localStorage.setItem("pp-accent", accent);
  } catch {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#0D151B" : "#F2F5F8");
}

// Comfort options are stored on this device only.
export function applyComfort(motion: boolean, bigText: boolean) {
  const h = document.documentElement;
  if (motion) h.dataset.motion = "reduce"; else delete h.dataset.motion;
  if (bigText) h.dataset.text = "lg"; else delete h.dataset.text;
  try {
    localStorage.setItem("pp-motion", motion ? "1" : "");
    localStorage.setItem("pp-text", bigText ? "1" : "");
  } catch {}
}

export default function ThemeSync({ theme, accent }: { theme: string; accent: string }) {
  useEffect(() => {
    // Use the profile's saved choice, unless the student changed it during this visit.
    const pick = () => {
      try {
        if (sessionStorage.getItem("pp-theme-chosen")) {
          return [localStorage.getItem("pp-theme") || theme, localStorage.getItem("pp-accent") || accent];
        }
      } catch {}
      return [theme, accent];
    };
    const [t, a] = pick();
    applyTheme(t, a);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => { const [t2, a2] = pick(); applyTheme(t2, a2); };
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [theme, accent]);
  return null;
}
