"use client";
import { memo, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { drawScene, type FireState } from "@/lib/fireScenes";
import "@/app/kiki-fire.css";

const noop = () => () => {};
const useSafeLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;
const calm = () => document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;

// The drawing only changes with the day. React must not touch it when the fire changes, or every movement would start again.
const Drawing = memo(function Drawing({ scene, look }: { scene: string; look: string }) {
  const html = useMemo(() => drawScene(scene), [scene]);
  return <svg className={`ks k-${scene} ${look}`} viewBox="0 0 390 440" aria-hidden dangerouslySetInnerHTML={{ __html: html }} />;
});

/** Kiki and the fire on Home. `before` is how the fire looked before today's practice. */
export default function FireScene({ scene, state, before, day }: { scene: string; state: FireState; before: FireState; day: string }) {
  // The first time Home opens after today's practice, the fire catches in front of the student. Coming from a quiz they
  // see it out (or dying) for a moment first. On a freshly loaded page it's already drawn burning, so it only flares up.
  const inApp = useSyncExternalStore(noop, () => true, () => false);
  const [fromApp] = useState(inApp);
  const [show, setShow] = useState<"" | "wait" | "boom">("");
  useSafeLayoutEffect(() => {
    if (state !== "lit") return;
    try { if (localStorage.getItem("pp-lit") === day) return; } catch { return; }
    const keep = () => { try { localStorage.setItem("pp-lit", day); } catch {} };
    if (calm()) { keep(); return; }
    setShow(fromApp ? "wait" : "");
    const a = setTimeout(() => { keep(); setShow("boom"); }, fromApp ? 1100 : 600);
    const b = setTimeout(() => setShow(""), fromApp ? 2700 : 2200);
    return () => { clearTimeout(a); clearTimeout(b); setShow(""); };
  }, [state, day, fromApp]);
  return <Drawing scene={scene} look={show === "wait" ? before : show === "boom" ? "lit boom" : state} />;
}
