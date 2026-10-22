// The Kiki tab's greeting backdrop, from the blueprint (p.12): in light mode a soft white glow and cloudy haze
// around Kiki, a pale leaf, a pale blue shape near the top buttons, small green dots and two dotted arcs passing
// at Kiki's feet (green and blue); in dark mode a green glow behind Kiki and the same arcs, fainter, under the
// night-sky stars. Everything is placed around Kiki's centre, so it follows him wherever the greeting sits.
// Drawn behind the greeting (the page is its own layer), never catches taps.
const DOTS: [number, number, number][] = [ // x, y from Kiki's centre (px at size 170), radius
  [0, -118, 3], [-72, -88, 3.4], [128, -176, 2.8], [-176, -36, 1.6], [66, -132, 1.6], [-100, 238, 3.4],
  [28, 242, 1.6], [-236, 46, 1.6], [196, 20, 2.2], [150, 190, 1.8], [-150, 150, 1.4], [230, -80, 1.4],
];

export default function KikiBackdrop({ size }: { size: number }) {
  const s = size / 170;
  const at = (x: number, y: number): React.CSSProperties => ({ left: x * s, top: y * s });
  return (
    <div className="kdeco" style={{ top: size / 2 }} aria-hidden>
      {/* The two dotted arcs run edge to edge, passing just under Kiki's feet. */}
      <svg className="kdeco-arcs" style={{ top: 52 * s - 24 }} viewBox="0 0 400 100" preserveAspectRatio="none">
        <path className="kdeco-arc1" d="M0 56 Q200 -16 400 56" />
        <path className="kdeco-arc2" d="M0 96 Q190 34 400 62" />
      </svg>
      <span className="kdeco-glow" style={{ width: 360 * s, height: 300 * s }} />
      <span className="kdeco-haze" style={{ ...at(-70, -70), width: 280 * s, height: 170 * s }} />
      <span className="kdeco-haze" style={{ ...at(150, -60), width: 150 * s, height: 120 * s }} />
      <span className="kdeco-haze blue" style={{ ...at(-120, 190), width: 220 * s, height: 120 * s }} />
      <svg className="kdeco-leaf" style={{ ...at(-158, -92), width: 44 * s, height: 26 * s }} viewBox="0 0 44 26">
        <path d="M2 20C10 4 30 0 42 4 34 18 16 26 2 20Z" /><path d="M4 19 36 6" className="vein" />
      </svg>
      <svg className="kdeco-moon" style={{ ...at(124, -118), width: 40 * s, height: 40 * s }} viewBox="0 0 40 40">
        <path d="M30 6a16 16 0 1 0 4 26A13 13 0 1 1 30 6Z" />
      </svg>
      {DOTS.map(([x, y, r], i) => (
        <span key={i} className="kdeco-dot" style={{ ...at(x, y), width: 2 * r * s, height: 2 * r * s }} />
      ))}
    </div>
  );
}
