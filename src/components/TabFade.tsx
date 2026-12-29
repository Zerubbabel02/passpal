"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const useSafeLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// The page beside the tab bar. A new tab fades in quickly instead of jumping in. Only the see-through changes, which the
// phone's graphics chip does by itself: moving the page would also move the bars fixed inside it.
export default function TabFade({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(path);
  useSafeLayoutEffect(() => {
    if (shown.current === path) return;
    shown.current = path;
    if (document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.current?.animate?.([{ opacity: 0.3 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
  }, [path]);
  return <div className="withnav" ref={box}>{children}</div>;
}
