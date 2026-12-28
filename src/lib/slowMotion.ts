// Left alone, the browser redraws every moving part of Home 60 times a second, which kept a cheap phone's processor almost
// fully busy. A cartoon looks right at 20 drawings a second, so this holds all the movement and steps it by hand: Kiki's scene
// 20 times a second, the little flames 10 times. Nothing moves while the page is being scrolled, so scrolling stays smooth.
const STEP = 50;

/** Moves everything inside `el` slowly but surely. Returns a function that stops it. */
export function slowMotion(el: HTMLElement) {
  const svgs = Array.from(el.querySelectorAll<SVGSVGElement>("svg.ks, svg.hm-fl"));
  const scene = el.querySelector("svg.ks");
  if (!el.getAnimations || typeof CSSAnimation === "undefined") { svgs.forEach((s) => s.unpauseAnimations()); return () => {}; }
  svgs.forEach((s) => s.pauseAnimations());
  let moving: Animation[] = [], look: string | null = null, last = performance.now(), scrolled = 0, n = 0;
  const onScroll = () => { scrolled = performance.now(); };
  addEventListener("scroll", onScroll, { passive: true });
  const timer = setInterval(() => {
    const now = performance.now(), dt = Math.min(100, now - last);
    last = now;
    if (now - scrolled < 150) return;
    // The fire changed, so there are new movements to hold. Fades and turns between states are left to run by themselves.
    const cls = scene?.getAttribute("class") ?? "";
    if (cls !== look) {
      look = cls;
      moving = el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation);
      moving.forEach((a) => a.pause());
    }
    n++;
    for (const a of moving) a.currentTime = Number(a.currentTime ?? 0) + dt;
    for (const s of svgs) if (s === scene || n % 2) s.setCurrentTime(s.getCurrentTime() + (s === scene ? dt : dt * 2) / 1000);
  }, STEP);
  return () => { clearInterval(timer); removeEventListener("scroll", onScroll); };
}
