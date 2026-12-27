"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { BottomSheet } from "./Sheet";
import { closePdf, openPdf } from "@/lib/pdf";
import { addRecent, updateRecent } from "@/lib/recent";

type Doc = Awaited<ReturnType<typeof openPdf>>;
type Props = {
  blob: Blob; mime: string; title: string; saveName: string;
  memKey: string;                 // remembers where you stopped, per item ("h:<id>")
  quizHref?: string | null;       // "Make a quiz" at the bottom (only when online and there's text)
  onKikiText?: () => void;        // "See what Kiki read" in the menu
  onClose: () => void;
  text?: string;                  // Word, PowerPoint and other files: a clean page of what Kiki read
  canSave?: boolean;
  embedded?: boolean;             // inside SetReader, which owns the phone's back button
  startPage?: number | "last";    // where to open, instead of where the student stopped
  banner?: string;
  before?: React.ReactNode;
  after?: React.ReactNode;
  extraBar?: React.ReactNode;
  onNearEnd?: () => void;         // 3 pages from the end: get the next part ready
  onPastEnd?: () => void;         // scrolled right past the end
  kind?: string;                  // a Library item's kind (handout, past_question, notes): the file joins Recent
};
const MAXZ = 4;
const BUDGET = 6_000_000;  // most pixels one page may use (keeps memory low on cheap phones)
const DPR = 2;             // sharpness cap: 2 pixels per screen point is plenty for text
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const PAGE_KEY = (k: string) => `pp-page-${k}`;
export function lastPage(k: string) { try { return Number(localStorage.getItem(PAGE_KEY(k))) || 1; } catch { return 1; } }

// Full-screen reader for a PDF or photo, like a phone's PDF app: scroll through the pages, pinch or double-tap
// to zoom, "3 of 12" with a jump to any page, tap the page to hide the bars, night mode, and it reopens where
// you stopped. Pages are drawn on the phone (pdf.js) only when they're near the screen, so big PDFs stay light,
// and it all works offline. Phone back button closes it.
export default function Reader({ blob, mime, title, saveName, memKey, quizHref, onKikiText, onClose, text, canSave = true, embedded, startPage, banner, before, after, extraBar, onNearEnd, onPastEnd, kind }: Props) {
  const router = useRouter();
  const isPdf = mime === "application/pdf";
  const isText = !isPdf && !mime.startsWith("image/");
  const past = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const els = useRef<(HTMLDivElement | null)[]>([]);
  const doc = useRef<Doc | null>(null);
  const [n, setN] = useState(0);              // pages (1 for a photo)
  const [ratio, setRatio] = useState(1.414);  // height / width of page 1 (used for every page until drawn)
  const [fitW, setFitW] = useState(0);        // page width at 100%
  const [zoom, setZoom] = useState(1);
  const [cur, setCur] = useState(1);
  const [bars, setBars] = useState(true);
  const [night, setNight] = useState(false);
  const [menu, setMenu] = useState(false);
  const [jump, setJump] = useState(false);
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");
  const [url, setUrl] = useState("");
  const zoomRef = useRef(1), fitRef = useRef(0), curRef = useRef(1);
  const near = useRef(new Set<number>());           // pages close to the screen
  const drawn = useRef(new Map<number, string>());  // page -> the size it was drawn at
  const pumping = useRef(false);
  const pending = useRef<{ fx: number; fy: number; cx: number; cy: number } | null>(null);
  const pinching = useRef(false);
  const closing = useRef(false);

  // Open: night mode as last time (or as the app's theme), lock the page behind, phone back closes.
  useEffect(() => {
    try { const v = localStorage.getItem("pp-reader-night"); setNight(v ? v === "1" : document.documentElement.dataset.theme === "dark"); } catch {}
    const html = document.documentElement, was = html.style.overflow;
    html.style.overflow = "hidden";
    if (!embedded) history.pushState({ ppReader: 1 }, "");
    const pop = () => { closing.current = true; onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".sheet")) close(); }; // a sheet closes itself first
    if (!embedded) addEventListener("popstate", pop);
    addEventListener("keydown", key);
    return () => { html.style.overflow = was; removeEventListener("popstate", pop); removeEventListener("keydown", key); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function close() { if (embedded) { onClose(); return; } if (closing.current) return; closing.current = true; history.back(); }

  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  // Recent: the file goes to the front of the Library's Recent row, and keeps its page count there.
  useEffect(() => {
    if (startPage === 1) remember(1);
    if (kind) addRecent({ key: memKey, title, type: kind, mime, page: startPage === 1 ? 1 : lastPage(memKey), pages: isPdf ? 0 : 1 });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (kind && n) updateRecent(memKey, { pages: isPdf ? n : 1 }); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  function remember(p: number) {
    try { localStorage.setItem(PAGE_KEY(memKey), String(p)); } catch {}
    if (kind) updateRecent(memKey, { page: p });
  }

  useEffect(() => { if (isText) setN(1); }, [isText]);
  useEffect(() => { if (banner) flash(banner); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (n && n < 4) onNearEnd?.(); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open the PDF and learn the page size.
  useEffect(() => {
    if (!isPdf) return;
    let dead = false;
    openPdf(blob).then(async (d) => {
      if (dead) { closePdf(d); return; }
      doc.current = d;
      const v = (await d.getPage(1)).getViewport({ scale: 1 });
      setRatio(v.height / v.width);
      setN(d.numPages);
    }).catch((e) => { console.error("PDF open failed:", e); setErr("Couldn't open this PDF here. Use Download a copy (the ⋯ menu) to open it in another app."); });
    return () => { dead = true; if (doc.current) closePdf(doc.current); doc.current = null; };
  }, [blob, isPdf]);

  // Page width follows the screen (rotate the phone and pages redraw to fit).
  useEffect(() => {
    const s = scroller.current;
    if (!s) return;
    const fit = () => { const w = Math.round(Math.min(s.clientWidth - 16, 900)); if (w > 0 && w !== fitRef.current) { fitRef.current = w; setFitW(w); } };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(s);
    return () => ro.disconnect();
  }, []);

  // Draw the pages near the screen, nearest first; drop the far ones so memory stays low.
  async function pump() {
    if (pumping.current) return;
    pumping.current = true;
    try {
      for (;;) {
        const d = doc.current, fw = fitRef.current, z = zoomRef.current;
        if (!d || !fw) break;
        const key = `${z}:${fw}`;
        const next = [...near.current].filter((p) => drawn.current.get(p) !== key).sort((a, b) => Math.abs(a - curRef.current) - Math.abs(b - curRef.current))[0];
        if (!next) break;
        try {
          if (await draw(d, next, z, fw)) drawn.current.set(next, key);
          else near.current.delete(next);
        } catch (e) {
          if (!doc.current) break; // closed while drawing
          console.error(`PDF page ${next} failed:`, e);
          drawn.current.set(next, key); // leave that page blank and carry on with the others
        }
      }
    } finally { pumping.current = false; }
  }
  async function draw(d: Doc, p: number, z: number, fw: number) {
    const el = els.current[p - 1];
    if (!el) return false;
    const page = await d.getPage(p);
    const v1 = page.getViewport({ scale: 1 });
    if (Math.abs(v1.height / v1.width - ratio) > 0.01) el.style.aspectRatio = `${v1.width} / ${v1.height}`;
    let scale = ((fw * z) / v1.width) * Math.min(window.devicePixelRatio || 1, DPR);
    const px = v1.width * v1.height * scale * scale;
    if (px > BUDGET) scale *= Math.sqrt(BUDGET / px);
    const v = page.getViewport({ scale });
    const c = document.createElement("canvas");
    c.width = Math.floor(v.width); c.height = Math.floor(v.height);
    c.setAttribute("aria-label", `Page ${p}`);
    await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: v }).promise;
    if (!near.current.has(p) || !doc.current) { c.width = 0; return false; }
    const old = el.querySelector("canvas");
    el.appendChild(c);
    if (old) { old.remove(); old.width = 0; }
    return true;
  }
  useEffect(() => {
    if (!n || !isPdf || !scroller.current) return;
    const io = new IntersectionObserver((ents) => {
      for (const e of ents) {
        const p = Number((e.target as HTMLElement).dataset.p);
        if (e.isIntersecting) near.current.add(p);
        else {
          near.current.delete(p); drawn.current.delete(p);
          const c = e.target.querySelector("canvas");
          if (c) { c.remove(); c.width = 0; }
        }
      }
      pump();
    }, { root: scroller.current, rootMargin: "100% 0px" });
    els.current.slice(0, n).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [n, isPdf]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    zoomRef.current = zoom;
    const t = setTimeout(pump, 160);
    return () => clearTimeout(t);
  }, [zoom, fitW]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back where you stopped last time.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !n || !fitW) return;
    restored.current = true;
    const p = startPage === "last" ? n : startPage ?? lastPage(memKey);
    if (p > 1 && p <= n) {
      requestAnimationFrame(() => scrollToPage(p));
      curRef.current = p; setCur(p);
      if (startPage === undefined) flash(`Back where you stopped: page ${p}`);
    }
  }, [n, fitW]); // eslint-disable-line react-hooks/exhaustive-deps

  function flash(t: string) { setToast(t); setTimeout(() => setToast((x) => (x === t ? "" : x)), 2200); }

  // Which page is on screen ("3 of 12"), remembered for next time.
  const raf = useRef(0);
  function onScroll() {
    const sc = scroller.current;
    if (onPastEnd && sc && !past.current && sc.scrollTop > 0 && sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) { past.current = true; onPastEnd(); return; }
    if (raf.current || n < 2) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const s = scroller.current, c = content.current;
      if (!s || !c) return;
      const y = s.scrollTop - c.offsetTop + s.clientHeight * 0.4;
      let lo = 0, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if ((els.current[mid]?.offsetTop ?? 0) <= y) lo = mid; else hi = mid - 1; }
      const p = lo + 1;
      if (p >= n - 3) onNearEnd?.();
      if (p !== curRef.current) {
        curRef.current = p; setCur(p);
        remember(p);
      }
    });
  }
  // Puts a page's top just under the top bar. (Sets the reader's own scroll, so the page behind never moves.)
  function scrollToPage(p: number) {
    const s = scroller.current, el = els.current[p - 1];
    if (s && el) s.scrollTop = el.offsetTop;
  }
  function goTo(p: number) {
    const q = clamp(Math.round(p) || 1, 1, n);
    scrollToPage(q);
    curRef.current = q; setCur(q);
    remember(q);
  }

  // Zoom around a point on the screen (pinch centre, double-tap spot, or the mouse with Ctrl + wheel).
  function zoomAt(target: number, cx: number, cy: number) {
    const s = scroller.current, c = content.current;
    if (!s || !c) return;
    const z0 = zoomRef.current, z1 = clamp(target, 1, MAXZ);
    if (Math.abs(z1 - z0) < 0.001) return;
    const r = s.getBoundingClientRect(), k = z1 / z0;
    const fx = s.scrollLeft + (cx - r.left) - c.offsetLeft, fy = s.scrollTop + (cy - r.top) - c.offsetTop;
    pending.current = { fx: fx * k, fy: fy * k, cx: cx - r.left, cy: cy - r.top };
    zoomRef.current = z1;
    setZoom(z1);
  }
  useLayoutEffect(() => {
    const p = pending.current, s = scroller.current, c = content.current;
    if (!p || !s || !c) return;
    pending.current = null;
    s.scrollLeft = c.offsetLeft + p.fx - p.cx;
    s.scrollTop = c.offsetTop + p.fy - p.cy;
  }, [zoom]);

  // Pinch (two fingers) scales the pages live, then settles at the new size.
  useEffect(() => {
    const s = scroller.current;
    if (!s) return;
    let p: { d0: number; z0: number; cx: number; cy: number } | null = null;
    let k = 1;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !content.current) return;
      const c = content.current, r = s.getBoundingClientRect();
      const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      p = { d0: dist(e.touches) || 1, z0: zoomRef.current, cx, cy };
      c.style.transformOrigin = `${s.scrollLeft + cx - r.left - c.offsetLeft}px ${s.scrollTop + cy - r.top - c.offsetTop}px`;
      pinching.current = true;
    };
    const move = (e: TouchEvent) => {
      if (!p || e.touches.length !== 2 || !content.current) return;
      e.preventDefault();
      k = clamp((p.z0 * dist(e.touches)) / p.d0, 0.85, MAXZ) / p.z0;
      content.current.style.transform = `scale(${k})`;
    };
    const end = (e: TouchEvent) => {
      if (!p || e.touches.length >= 2) return;
      if (content.current) content.current.style.transform = "";
      const q = p; p = null;
      if (Math.abs(k - 1) > 0.01) zoomAt(q.z0 * k, q.cx, q.cy);
      k = 1;
      setTimeout(() => { pinching.current = false; }, 350);
    };
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); zoomAt(zoomRef.current * Math.exp(-e.deltaY / 250), e.clientX, e.clientY); };
    const noGesture = (e: Event) => e.preventDefault(); // iPhone: stop Safari zooming the whole app
    s.addEventListener("touchstart", start, { passive: true });
    s.addEventListener("touchmove", move, { passive: false });
    s.addEventListener("touchend", end);
    s.addEventListener("touchcancel", end);
    s.addEventListener("wheel", wheel, { passive: false });
    document.addEventListener("gesturestart", noGesture);
    document.addEventListener("gesturechange", noGesture);
    return () => {
      s.removeEventListener("touchstart", start); s.removeEventListener("touchmove", move);
      s.removeEventListener("touchend", end); s.removeEventListener("touchcancel", end); s.removeEventListener("wheel", wheel);
      document.removeEventListener("gesturestart", noGesture); document.removeEventListener("gesturechange", noGesture);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // One tap shows or hides the bars; a double tap zooms in (or back out).
  const lastTap = useRef(0), tapTimer = useRef(0);
  function onTap(e: React.MouseEvent) {
    if (pinching.current) return;
    const now = Date.now();
    if (now - lastTap.current < 300) {
      clearTimeout(tapTimer.current); lastTap.current = 0;
      zoomAt(zoomRef.current > 1.05 ? 1 : 2.2, e.clientX, e.clientY);
      return;
    }
    lastTap.current = now;
    tapTimer.current = window.setTimeout(() => { setBars((b) => !b); setMenu(false); }, 300);
  }

  function toggleNight() {
    setNight((v) => { try { localStorage.setItem("pp-reader-night", v ? "0" : "1"); } catch {} return !v; });
  }
  function quiz() { if (quizHref) { closing.current = true; router.replace(quizHref); } }

  const w = fitW ? fitW * zoom : 0;
  return (
    <div className={`rdr${night ? " night" : ""}${bars ? "" : " hide"}`} role="dialog" aria-modal="true" aria-label={title}>
      <div ref={scroller} className="rdr-scroll" onScroll={onScroll} onClick={onTap}>
        <div ref={content} className="rdr-pages" style={{ width: w || "calc(100% - 16px)", gap: 10 * zoom }}>
          {before}
          {isText ? (
            <div className="rdr-text" style={{ fontSize: 16 * zoom }}>
              <p className="xs b7" style={{ opacity: 0.7, marginBottom: 14 }}>This is what Kiki read from the file, with pictures described in words.{canSave ? " For the original, use Download a copy in the ⋯ menu." : ""}</p>
              {text}
            </div>
          ) : isPdf ? (
            n ? Array.from({ length: n }, (_, i) => (
              <div key={i} ref={(el) => { els.current[i] = el; }} data-p={i + 1} className="rdr-page" style={{ aspectRatio: `1 / ${ratio}` }} />
            )) : !err && <div className="rdr-page shim" style={{ aspectRatio: "1 / 1.414" }} />
          ) : url && (
            <div ref={(el) => { els.current[0] = el; }} className="rdr-page" style={{ aspectRatio: `1 / ${ratio}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={title} onLoad={(e) => { const im = e.currentTarget; if (im.naturalWidth) setRatio(im.naturalHeight / im.naturalWidth); setN(1); }} />
            </div>
          )}
          {err && <p className="rdr-err">{err}</p>}
          {after}
        </div>
      </div>

      <div className="rdr-bar rdr-top">
        <button className="ib" style={{ width: 40, height: 40 }} onClick={close} aria-label="Close"><Icon name="close" size={20} sw={3} /></button>
        <p className="b9 fx" style={{ flex: 1, minWidth: 0, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</p>
        <button className="ib" style={{ width: 40, height: 40 }} onClick={toggleNight} aria-label={night ? "Day mode" : "Night mode"} aria-pressed={night}>
          <Icon name={night ? "sun" : "moon"} size={19} />
        </button>
        <button className="ib" style={{ width: 40, height: 40 }} onClick={() => setMenu((m) => !m)} aria-label="More" aria-expanded={menu}><Icon name="dots" size={19} /></button>
      </div>
      {menu && (
        <>
          <div className="rdr-catch" onClick={() => setMenu(false)} />
          <div className="rdr-menu card flat">
            {onKikiText && <button className="lrow" onClick={() => { setMenu(false); onKikiText(); }}><Icon name="eye" size={19} />See what Kiki read</button>}
            {url && canSave && <a className="lrow" href={url} download={saveName} onClick={() => setMenu(false)}><Icon name="download" size={19} />Download a copy</a>}
            <button className="lrow" onClick={() => { toggleNight(); setMenu(false); }}><Icon name={night ? "sun" : "moon"} size={19} />{night ? "Day mode" : "Night mode"}</button>
          </div>
        </>
      )}

      <div className="rdr-bar rdr-bot">
        {isPdf && n > 1 && <span className="rdr-prog" aria-hidden="true"><i style={{ width: `${Math.round((cur / n) * 100)}%` }} /></span>}
        {isPdf && n > 0 ? (
          <button className="rdr-pill" onClick={() => setJump(true)} aria-label={`Page ${cur} of ${n}. Go to another page`}>
            <span className="fx">{cur}</span><span className="mu" style={{ fontWeight: 700 }}>of {n}</span><Icon name="chevu" size={14} sw={3} />
          </button>
        ) : <span />}
        <div className="flex items-center gap-2">
          {extraBar}
          {zoom > 1.05 && <button className="rdr-pill" onClick={() => { const s = scroller.current!.getBoundingClientRect(); zoomAt(1, s.left + s.width / 2, s.top + s.height / 2); }}>{Math.round(zoom * 100)}%</button>}
          {quizHref && <button className="btn sm2" style={{ width: "auto", padding: "0 16px" }} onClick={quiz}><Icon name="target" size={18} />Make a quiz</button>}
        </div>
      </div>
      {toast && <div className="rdr-toast" role="status">{toast}</div>}

      <JumpSheet open={jump} n={n} cur={cur} onClose={() => setJump(false)} onGo={(p) => { setJump(false); goTo(p); }} />
    </div>
  );
}

function JumpSheet({ open, n, cur, onClose, onGo }: { open: boolean; n: number; cur: number; onClose: () => void; onGo: (p: number) => void }) {
  const [v, setV] = useState(String(cur));
  useEffect(() => { if (open) setV(String(cur)); }, [open, cur]);
  const p = Number(v);
  const ok = Number.isInteger(p) && p >= 1 && p <= n;
  return (
    <BottomSheet open={open} onClose={onClose}>
      <p className="h2">Go to page</p>
      <p className="xs mu b7" style={{ marginTop: 4 }}>1 to {n}</p>
      <form className="flex flex-col gap-3" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (ok) onGo(p); }}>
        <div className="flex gap-2 items-center">
          <input className="inp" type="number" inputMode="numeric" min={1} max={n} value={v} onChange={(e) => setV(e.target.value)} style={{ flex: 1 }} autoFocus />
          <button className="btn" style={{ width: "auto", padding: "0 22px" }} disabled={!ok}>Go</button>
        </div>
        <input type="range" min={1} max={Math.max(n, 1)} value={ok ? p : cur} onChange={(e) => setV(e.target.value)} style={{ width: "100%", accentColor: "var(--p)" }} aria-label="Page" />
        <div className="flex gap-2">
          <button type="button" className="chip" onClick={() => onGo(1)}>First page</button>
          <button type="button" className="chip" onClick={() => onGo(n)}>Last page</button>
        </div>
      </form>
    </BottomSheet>
  );
}
