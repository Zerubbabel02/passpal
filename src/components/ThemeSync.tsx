"use client";
import { useEffect } from "react";

// Applies light/dark/auto and the accent colour to <html>, and mirrors them to localStorage
// so the inline script in layout.tsx can apply them before the first paint next time.
export function applyTheme(theme: string, accent: string) {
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
    applyTheme(theme, accent);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => applyTheme(theme, accent);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [theme, accent]);
  return null;
}
