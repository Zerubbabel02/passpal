import type { CSSProperties } from "react";

// Line icons on a 24px grid (blueprint p.7). Stroke uses the current text colour.
const P: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="3.5"/><circle cx="12" cy="13.5" r="3.6"/><path d="M8.5 7l1.4-2.5h4.2L15.5 7"/>',
  pencil: '<path d="M4 20l4.2-1L19 8.2 15.8 5 5 15.8z"/><path d="M14 6.8l3.2 3.2"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  chevl: '<path d="M15 5l-7 7 7 7"/>',
  chevd: '<path d="M5 9l7 7 7-7"/>',
  chevu: '<path d="M5 15l7-7 7 7"/>',
  bell: '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21a2 2 0 004 0"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  palette: '<path d="M12 3a9 9 0 100 18c1.6 0 2.2-1.1 1.6-2.2-.6-1.2 0-2.3 1.4-2.3H17a4 4 0 004-4c0-5.2-4-9.5-9-9.5z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7.5" r="1.2"/><circle cx="15" cy="8" r="1.2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
  bolt: '<path d="M13 2.5L4.5 13.8H11l-1 7.7 8.5-11.3H12z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.6"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 016.5 3H19v15.5H6.5A2.5 2.5 0 004 21z"/><path d="M4 18.5V21M8 7.5h7"/>',
  send: '<path d="M3.5 11.2L20.5 3.5 12.8 20.5l-2.3-7z"/><path d="M10.5 13.5l4-4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/>',
  clip: '<path d="M20 11.5l-8 8a5 5 0 01-7-7l8.5-8.5a3.3 3.3 0 014.7 4.7L9.5 17a1.7 1.7 0 01-2.4-2.4L15 6.7"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3.5"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M21 16l-5-5-9 9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M4 7.5l8 6 8-6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  spark: '<path d="M12 3l2 5.8 5.8 2.2-5.8 2.2L12 21l-2-7.8L4.2 11 10 8.8z"/>',
  dots: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4.5 20h15"/>',
  history: '<path d="M4 12a8 8 0 108-8 8.3 8.3 0 00-6 2.6L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l3 2"/>',
  edit: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 15.5l.7-2.6 5.6-5.6 1.9 1.9-5.6 5.6z"/>',
  share: '<circle cx="6" cy="12" r="2.4"/><circle cx="17" cy="6" r="2.4"/><circle cx="17" cy="18" r="2.4"/><path d="M8.2 10.9l6.6-3.7M8.2 13.1l6.6 3.7"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 01-10 0z"/><path d="M7 6H4.5a2.5 2.5 0 002.8 3.6M17 6h2.5a2.5 2.5 0 01-2.8 3.6M12 14v3.5M8.5 20.5h7M9.5 17.5h5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.8c2.2.6 3.5 2.4 3.5 5.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.2 4.3 4.3 0 0119.5 10c0 5.4-7.5 10-7.5 10z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.7"/><path d="M12 17.3v.01"/>',
  logout: '<path d="M14 4h3.5A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5H14"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4.5V11h-6.5"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-4.5"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  wifi: '<path d="M2.5 9a14 14 0 0119 0M5.5 12.5a9.5 9.5 0 0113 0M8.7 16a5 5 0 016.6 0"/><circle cx="12" cy="19.5" r="1.2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  text: '<path d="M5 6.5V5h14v1.5M12 5v14M9 19h6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  grad: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.5c3 2.5 8 2.5 11 0v-4.5M21.5 9.5v5"/>',
  fingerprint: '<path d="M6.8 5.6A8 8 0 0120 12v1.5"/><path d="M4 9.5A8 8 0 004 12c0 2 .5 3.8 1.3 5.4"/><path d="M8.3 19.7A11.5 11.5 0 017.5 12a4.5 4.5 0 019 0c0 1.2 0 2.4-.2 3.5"/><path d="M12 11.5c0 3.5.6 6.4 2 8.9"/><path d="M15.8 19.4c.4-1 .7-2.1.9-3.2"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8L20 3M16.5 6.5l2.5 2.5M14 9l2 2"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  call: '<path d="M5.2 3.5h3.3l1.7 4.3-2.2 1.4a11 11 0 006.8 6.8l1.4-2.2 4.3 1.7v3.3a1.8 1.8 0 01-1.9 1.8A16.5 16.5 0 013.4 5.4a1.8 1.8 0 011.8-1.9z"/>',
  wa: '<path d="M3.6 20.4l1.2-4.1a8.6 8.6 0 113.4 3.2z"/><path fill="currentColor" stroke="none" d="M9.3 7.6c.3 0 .5 0 .6.4l.7 1.6c.1.3 0 .5-.1.7l-.5.6c-.1.1-.2.3 0 .5a6 6 0 002.9 2.6c.2.1.4.1.5-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.3.1.4.3.3.6-.2.9-1 1.6-2 1.6-2.9-.3-5.8-3.2-6.1-6 0-.9.6-1.8 1.4-1.8z"/>',
  tg: '<path d="M21 4.2L2.8 11.3l5.7 2.1L19 6.6l-8.4 8.1-.3 5 3.3-3.4 4.6 3.4z"/>',
  ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="3.9"/><circle cx="17.1" cy="6.9" r=".5" fill="currentColor"/>',
  link: '<path d="M10.2 13.8a4.2 4.2 0 006 .1l3-3a4.2 4.2 0 00-6-6l-1.3 1.3"/><path d="M13.8 10.2a4.2 4.2 0 00-6-.1l-3 3a4.2 4.2 0 006 6l1.3-1.3"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  expand: '<path d="M4 9.5V4h5.5M20 9.5V4h-5.5M4 14.5V20h5.5M20 14.5V20h-5.5"/>',
  newchat: '<path d="M20.5 11.5a8.5 8.5 0 01-12.4 7.6L3.5 20.5l1.4-4.3A8.5 8.5 0 1120.5 11.5z"/><path d="M12 8v7M8.5 11.5h7"/>',
};

// Google's multi-colour "G", as required on "Continue with Google" buttons.
export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} style={{ flex: "none" }} aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
      <path fill="#FBBC05" d="M10.6 28.5c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.8-4.5l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function Icon({ name, size = 22, sw = 2.3, className, style }: { name: string; size?: number; sw?: number; className?: string; style?: CSSProperties }) {
  if (name === "flame") return <Flame size={size} />;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round"
      strokeLinejoin="round" className={className} style={{ flex: "none", ...style }} aria-hidden dangerouslySetInnerHTML={{ __html: P[name] ?? P.dots }} />
  );
}

export function Flame({ size = 22, muted = false }: { size?: number; muted?: boolean }) {
  const [a, b] = muted ? ["var(--tabi)", "var(--tabi2)"] : ["#FF9F1C", "#FFC83D"];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ flex: "none" }} aria-hidden>
      <path d="M12 2.5c3.5 3.6 7 6.5 7 11.2A7 7 0 015 13.7c0-2.8 1.5-4.5 3-6 .3 1.7 1 2.8 2.2 3.4C10.4 8 10.8 5.2 12 2.5z" fill={a} />
      <path d="M12 11.5c1.8 1.8 3.4 3.2 3.4 5.4a3.4 3.4 0 01-6.8 0c0-1.9 1.6-3.4 3.4-5.4z" fill={b} />
    </svg>
  );
}

export function Bolt({ size = 22, color = "var(--sky)" }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ flex: "none" }} aria-hidden>
      <path d="M13.5 2L4.5 13.6H11l-1.2 8.4 9.2-12H12.6z" fill={color} />
    </svg>
  );
}

// Two-tone tab icons: slate when idle, full colour when active.
const TC: Record<string, [string, string]> = {
  home: ["var(--p)", "var(--pd)"], lib: ["var(--sky)", "var(--sky-d)"], kiki: ["var(--grape)", "var(--grape-d)"],
  tutors: ["var(--gold)", "var(--gold-d)"], me: ["var(--tail)", "var(--tail-d)"],
};

export function TabIcon({ name, active, size = 30 }: { name: string; active: boolean; size?: number }) {
  const [m, d] = active ? TC[name] : ["var(--tabi)", "var(--tabi2)"];
  const light = active ? "#fff" : "var(--card)";
  let s = "";
  if (name === "home") {
    s = `<path d="M5 15.2L16 6l11 9.2V25a3 3 0 01-3 3H8a3 3 0 01-3-3z" fill="${m}"/><path d="M3.4 15.6L16 5l12.6 10.6" stroke="${d}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="13" y="19" width="6" height="9" rx="2" fill="${light}"/>`;
  } else if (name === "lib") {
    s = `<rect x="4" y="6" width="7.4" height="22" rx="2.2" fill="${m}"/><rect x="12.6" y="9" width="7.4" height="19" rx="2.2" fill="${d}"/><rect x="21" y="7.5" width="7" height="20.5" rx="2.2" fill="${m}" transform="rotate(12 24.5 17.7)"/><rect x="5.6" y="10" width="4.2" height="2.4" rx="1" fill="${light}" opacity=".85"/>`;
  } else if (name === "kiki") {
    const hd = active ? "#8F9DAB" : m, fc = active ? "#fff" : "var(--card)", ey = active ? "#FFC83D" : d;
    s = `<circle cx="16" cy="16" r="13.4" fill="${hd}"/><ellipse cx="16" cy="17.6" rx="10" ry="8" fill="${fc}"/><circle cx="11.6" cy="16.2" r="3" fill="${ey}"/><circle cx="20.4" cy="16.2" r="3" fill="${ey}"/><circle cx="11.8" cy="16.4" r="1.5" fill="#1B2733"/><circle cx="20.2" cy="16.4" r="1.5" fill="#1B2733"/><path d="M13 19.2c1-2 5-2 6 0-.4 3-1.8 5-3 6.2-1.2-1.2-2.6-3.2-3-6.2z" fill="#22272D"/>`;
  } else if (name === "tutors") {
    s = `<path d="M8 15.6v5.6c0 3.4 16 3.4 16 0v-5.6L16 19.6z" fill="${d}"/><path d="M2.5 12.2L16 5.5l13.5 6.7L16 19z" fill="${m}"/><path d="M27 13.2v8" stroke="${d}" stroke-width="2.4" stroke-linecap="round"/><circle cx="27" cy="22.4" r="2" fill="${m}"/>`;
  } else {
    s = `<path d="M4.5 28c0-6.2 5-9.2 11.5-9.2S27.5 21.8 27.5 28z" fill="${d}"/><circle cx="16" cy="10.5" r="6.6" fill="${m}"/><circle cx="13.6" cy="8.4" r="1.8" fill="${light}" opacity=".7"/>`;
  }
  return <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden dangerouslySetInnerHTML={{ __html: s }} />;
}

// The "verified" seal, like the blue tick on social networks: a bold blue scalloped badge with a white tick.
// Used for School library items added by class reps (or PassPal) and for verified tutors. Same colours in
// light and dark mode, so it always reads as the same mark.
const SEAL = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, r = 10.2 + 1.25 * Math.cos(8 * a);
    pts.push(`${(12 + r * Math.sin(a)).toFixed(2)} ${(12 - r * Math.cos(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
})();
export function Verified({ size = 16, label }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ flex: "none" }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {label && <title>{label}</title>}
      <path d={SEAL} fill="#1D8CF0" />
      <path d="M7.7 12.3l2.9 2.9 5.7-6.1" fill="none" stroke="#fff" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
