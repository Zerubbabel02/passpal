"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Flame, Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";

// The four slides on the welcome screen, like WhatsApp Status: one bar per slide fills up over 3 seconds,
// then the next slide comes in. Press and hold to pause, swipe or tap the sides to move, tap a bar to jump.
// Each slide shows a small, moving piece of the real app (no video, so almost no data).
// The picture in each slide is drawn at 290 x 230 and scaled to whatever space the phone has left once the
// title and the buttons are placed, so nothing overlaps on small phones.
const MS = 3000;
const W = 290, H = 230;
const SLIDES = [
  { t: "Your notes become a quiz", p: "Upload a handout and Kiki writes the questions in seconds." },
  { t: "Keep your streak alive", p: "A quiz, an essay or a chat with Kiki, every day." },
  { t: "Challenge your buddies", p: "Race live, or take turns within 12 hours." },
  { t: "Your school's library", p: "Handouts and past questions checked by your class rep." },
];

const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";

export default function WelcomeSlides() {
  const [i, setI] = useState(0);
  const [was, setWas] = useState(-1);
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [scale, setScale] = useState<number[]>([0, 0, 0, 0]);
  const iRef = useRef(0);
  const elapsed = useRef(0);
  const paused = useRef({ held: false, hover: false, focus: false, stopped: false });
  const fills = useRef<(HTMLElement | null)[]>([]);
  const arts = useRef<(HTMLDivElement | null)[]>([]);
  const ptr = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const holdTimer = useRef(0);

  const go = useCallback((k: number) => {
    const n = (k + SLIDES.length) % SLIDES.length;
    setWas(iRef.current === n ? -1 : iRef.current);
    iRef.current = n;
    elapsed.current = 0;
    setI(n);
  }, []);

  // The clock: fills the current bar and moves on after 3 seconds. Stops while held, while a mouse is over the
  // slides, while the keyboard is on them, while the pause button is on, and while the tab is hidden. With
  // "reduce motion" it never moves on by itself; the student swipes or taps instead.
  useEffect(() => {
    const still = reducedMotion();
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const p = paused.current;
      if (!still && !p.held && !p.hover && !p.focus && !p.stopped && document.visibilityState === "visible") elapsed.current += dt;
      if (elapsed.current >= MS) go(iRef.current + 1);
      const cur = iRef.current, f = still ? 1 : Math.min(elapsed.current / MS, 1);
      fills.current.forEach((el, k) => { if (el) el.style.transform = `scaleX(${k < cur ? 1 : k > cur ? 0 : f})`; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [go]);

  // Fit each picture into the space its slide has left.
  useEffect(() => {
    const ro = new ResizeObserver((entries) => {
      setScale((old) => {
        const next = [...old];
        for (const e of entries) {
          const k = arts.current.indexOf(e.target as HTMLDivElement);
          const { width, height } = e.contentRect;
          if (k >= 0) next[k] = Math.max(0.3, Math.min(width / W, height / H, 1.3));
        }
        return next;
      });
    });
    arts.current.forEach((a) => a && ro.observe(a));
    return () => ro.disconnect();
  }, []);

  function hold(on: boolean) {
    paused.current.held = on;
    setHeld(on);
  }

  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    ptr.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => hold(true), 200);
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const p = ptr.current;
    if (p && (Math.abs(e.clientX - p.x) > 12 || Math.abs(e.clientY - p.y) > 12)) p.moved = true;
  }
  function up(e: React.PointerEvent<HTMLDivElement>) {
    const p = ptr.current;
    ptr.current = null;
    clearTimeout(holdTimer.current);
    hold(false);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(iRef.current + (dx < 0 ? 1 : -1)); return; }
    // A quick tap: the left third goes back, the rest goes forward.
    if (!p.moved && performance.now() - p.t < 200) {
      const r = e.currentTarget.getBoundingClientRect();
      go(iRef.current + (e.clientX - r.left < r.width / 3 ? -1 : 1));
    }
  }
  // The pause button: stops the slides moving until it's pressed again (screen-reader and touch users too).
  function toggleStop() {
    paused.current.stopped = !paused.current.stopped;
    setStopped(paused.current.stopped);
  }
  function cancel() {
    ptr.current = null;
    clearTimeout(holdTimer.current);
    hold(false);
  }

  return (
    <div className="wl-car" role="region" aria-roledescription="carousel" aria-label="What PassPal does"
      onFocus={(e) => { paused.current.focus = e.target.matches(":focus-visible"); }}
      onBlur={() => { paused.current.focus = false; }}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") paused.current.hover = true; }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") paused.current.hover = false; }}>
      <div className="wl-bars">
        {SLIDES.map((s, k) => (
          <button key={k} type="button" onClick={() => go(k)} aria-label={`Slide ${k + 1} of 4: ${s.t}`} aria-current={k === i ? "true" : undefined}>
            <span><i ref={(el) => { fills.current[k] = el; }} /></span>
          </button>
        ))}
        <button type="button" className="wl-stop" onClick={toggleStop} aria-pressed={stopped} aria-label={stopped ? "Play the slides" : "Pause the slides"}>
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden fill="currentColor">
            {stopped ? <path d="M4 2.5v11l9-5.5z" /> : <><rect x="3" y="2.5" width="3.5" height="11" rx="1" /><rect x="9.5" y="2.5" width="3.5" height="11" rx="1" /></>}
          </svg>
        </button>
      </div>
      <div className="wl-track" role="group" tabIndex={0} aria-label="Slides. Use the left and right arrow keys to move."
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); go(iRef.current + 1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); go(iRef.current - 1); }
        }}>
        <span className={`wl-held${held ? " show" : ""}`} aria-hidden>Paused</span>
        {SLIDES.map((s, k) => (
          <div key={k} className={`wl-slide${k === i ? " on" : ""}${k === was ? " was" : ""}`} role="group" aria-roledescription="slide"
            aria-label={`${k + 1} of 4`} aria-hidden={k !== i}>
            <div className="wl-art" ref={(el) => { arts.current[k] = el; }}>
              {scale[k] > 0 && (
                <div className="wl-stage" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale[k]})` }} aria-hidden>
                  {k === 0 ? <QuizArt /> : k === 1 ? <StreakArt on={k === i} /> : k === 2 ? <CallArt /> : <LibraryArt />}
                </div>
              )}
            </div>
            <div className="wl-txt">
              <h2>{s.t}</h2>
              <p>{s.p}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// 1. A handout is scanned by Kiki's green line, a quiz card rises in front of it, the right answer turns green.
function QuizArt() {
  return (
    <>
      <div className="wa-paper">
        <i style={{ width: "80%" }} /><i /><i className="hi" style={{ width: "62%" }} /><i /><i style={{ width: "70%" }} />
        <i className="hi" style={{ width: "48%" }} /><i /><i style={{ width: "86%" }} /><i style={{ width: "54%" }} />
        <span className="wa-scan" />
      </div>
      <div className="card wa-quiz">
        <span className="wa-xp">+4 XP</span>
        <p className="wa-q">What does the pumping lemma help you prove?</p>
        <div className="wa-opt"><b>A</b>That a language is regular</div>
        <div className="wa-opt ok"><b>B</b>That it is not regular</div>
      </div>
    </>
  );
}

// 2. The flame flickers, the count climbs to 12, the week fills in gold.
function StreakArt({ on }: { on: boolean }) {
  const [n, setN] = useState(12);
  useEffect(() => {
    if (!on || reducedMotion()) return;
    let v = 1;
    setN(1);
    const t = setInterval(() => { v += 1; setN(v); if (v >= 12) clearInterval(t); }, 70);
    return () => clearInterval(t);
  }, [on]);
  return (
    <div className="wa-c" style={{ flexDirection: "column", gap: 16 }}>
      <div className="flex items-center" style={{ gap: 6 }}>
        <Kiki mood="cheer" size={112} />
        <span className="wa-fl"><Flame size={66} /></span>
        <span className="flex flex-col">
          <span className="wa-num">{n}</span>
          <span className="wa-days">day streak</span>
        </span>
      </div>
      <div className="wa-week">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, k) => (
          <span key={k}><i className={k < 5 ? "d" : ""} style={{ animationDelay: `${0.25 + k * 0.12}s` }}>{k < 5 && <Icon name="check" size={14} sw={3.2} />}</i>{d}</span>
        ))}
      </div>
    </div>
  );
}

// 3. A buddy's live challenge rings like an incoming call, with the same buttons as in the app.
function CallArt() {
  return (
    <div className="wa-c">
      <div className="wa-call">
        <small>⚡ LIVE CHALLENGE</small>
        <span className="ringwrap wa-av">A</span>
        <span className="wa-nm">Ada</span>
        <span className="wa-sub">CS 324 · quiz race</span>
        <div className="wa-btns">
          <span style={{ background: "#F2553D" }}><Icon name="close" size={20} sw={3} /></span>
          <span className="yes" style={{ background: "#13AE5C" }}><Icon name="bolt" size={20} sw={2.6} /></span>
        </div>
      </div>
    </div>
  );
}

// 4. The school library: official items carry the class rep's tick.
function LibraryArt() {
  const rows: [string, string, string][] = [
    ["PQ", "CS 324 past questions 2024", "var(--sky)"],
    ["H", "Finite automata handout", "var(--grape)"],
    ["N", "MTH 201 lecture notes", "var(--gold-d)"],
  ];
  return (
    <div className="wa-c">
      <div className="wa-lib">
        <span className="wa-hd">ATBU · Computer Science · 300L</span>
        {rows.map(([ic, t, col], k) => (
          <div key={t} className="card wa-row" style={{ animationDelay: `${0.1 + k * 0.15}s` }}>
            <span className="wa-ic" style={{ background: col }}>{ic}</span>
            <span style={{ minWidth: 0 }}>
              <b>{t}</b>
              <span className="tag g" style={{ marginTop: 3, height: 20, fontSize: 10.5 }}><Icon name="check" size={11} sw={3.2} />Verified by class rep</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
