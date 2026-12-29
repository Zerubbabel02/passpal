"use client";
import { useEffect } from "react";
import { isInstalled, osOf } from "@/lib/install";

// The installed app opens full screen (manifest.json), but Android can bring it back with its own bars showing. When that
// happens, the next tap hides them again. Browsers only allow this during a tap, and a tap can only be used for one such thing,
// so taps on buttons and boxes are left alone (they may need it to open the file picker or a payment page).
// Once per visit: if the student brings the bars back themselves, they stay.
const BUSY = "button, label, input, textarea, select, summary, iframe, video, [role=button], [contenteditable=true], a[target], a[download]";

export default function KeepFullScreen() {
  useEffect(() => {
    const page = document.documentElement;
    if (osOf() !== "android" || !isInstalled() || !page.requestFullscreen) return;
    let tried = false;
    const barsShow = () => {
      const gap = screen.height - innerHeight; // the status bar and the phone's own buttons; more than that is a split screen
      return !document.fullscreenElement && gap > 20 && gap < 170;
    };
    const tap = (e: MouseEvent) => {
      const on = e.target as Element | null;
      if (tried || !barsShow() || on?.closest?.(BUSY)) return;
      const link = on?.closest?.("a");
      if (link && link.origin !== location.origin) return;
      if (document.activeElement?.matches("input, textarea, [contenteditable=true]")) return;
      tried = true;
      page.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    };
    const back = () => { if (document.visibilityState === "visible") tried = false; };
    addEventListener("click", tap);
    document.addEventListener("visibilitychange", back);
    return () => { removeEventListener("click", tap); document.removeEventListener("visibilitychange", back); };
  }, []);
  return null;
}
