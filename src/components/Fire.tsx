// The moving flame on Home: three layers that morph between four shapes at different speeds.
// SMIL, not the CSS `d` property, so iPhones animate it too. HomeView pauses it on reduce-motion and off screen.
export const OUT = ["M12 1.8C13.6 5.2 19.2 8.4 19.2 14.2C19.2 18.6 16 22 12 22C8 22 4.8 18.6 4.8 14.4C4.8 11.4 6.2 9.4 8 7.6C8.4 9.2 9 10.2 10.2 10.8C10 7.8 10.6 4.6 12 1.8Z", "M13.5 1.1C14.2 4.9 19.7 8.5 19.4 14.2C19.2 18.8 16 22 12 22C8 22 4.6 18.8 4.7 14.4C4.8 11 6.7 9 8.7 6.9C8.9 8.8 9.5 10 10.7 10.6C10.7 7.4 11.6 4.2 13.5 1.1Z", "M10.7 2.6C13 5.8 18.8 8.2 19 14C19.2 18.6 16 22 12 22C8 22 4.9 18.4 5 14.6C5.1 11.8 5.8 10 7.4 8.2C8 9.8 8.6 10.6 9.8 11C9.4 8.2 9.4 5.2 10.7 2.6Z", "M12.6 .9C14.6 4.6 19 8 19.3 14C19.5 18.6 16 22 12 22C8 22 4.7 18.6 4.8 14.2C4.9 11.2 6.4 9.6 7.6 7.2C8.2 9.4 8.8 10.4 10 11.2C10 7.6 11 4 12.6 .9Z"];
export const MID = ["M12 8.6C13.5 11.2 16.4 13.2 16.4 16.8C16.4 19.8 14.4 21.8 12 21.8C9.6 21.8 7.6 19.8 7.6 17C7.6 14.2 10.6 11.8 12 8.6Z", "M13 7.6C13.9 10.6 16.8 13 16.6 16.8C16.4 19.8 14.4 21.8 12 21.8C9.6 21.8 7.5 19.8 7.5 17C7.5 13.8 11 11.2 13 7.6Z", "M11 9.2C12.8 11.6 16.1 13.4 16.2 16.8C16.3 19.8 14.4 21.8 12 21.8C9.6 21.8 7.8 19.8 7.8 17C7.8 14.4 10 12.2 11 9.2Z", "M12.4 7.2C13.6 10.4 16.5 12.8 16.5 16.6C16.5 19.8 14.4 21.8 12 21.8C9.6 21.8 7.6 19.8 7.6 16.8C7.6 13.6 10.8 11 12.4 7.2Z"];
export const COR = ["M12 13.6C13 15.2 14.3 16.2 14.3 18.2C14.3 20 13.2 21.4 12 21.4C10.8 21.4 9.7 20 9.7 18.2C9.7 16.4 11 15.2 12 13.6Z", "M12.6 12.8C13.3 14.8 14.5 16 14.4 18.2C14.3 20 13.2 21.4 12 21.4C10.8 21.4 9.6 20 9.6 18.2C9.6 16.2 11.4 14.8 12.6 12.8Z", "M11.5 14.2C12.6 15.6 14.1 16.4 14.2 18.2C14.3 20 13.2 21.4 12 21.4C10.8 21.4 9.8 20 9.8 18.2C9.8 16.6 10.9 15.6 11.5 14.2Z", "M12.2 12.4C13.1 14.4 14.4 15.8 14.4 18C14.4 20 13.2 21.4 12 21.4C10.8 21.4 9.7 20 9.7 18C9.7 15.9 11.2 14.4 12.2 12.4Z"];
export const SPLINES = Array(4).fill(".45 .05 .55 .95").join(";");

// Numbers that look random but come out the same on the server and the phone, so the page hydrates cleanly.
const scatter = (n: number) => {
  let seed = (n + 1) * 7;
  return (max: number) => { seed = (seed * 9301 + 49297) % 233280; return (seed / 233280) * max; };
};
const layer = (shapes: string[], dur: number, fill: string, rnd: (m: number) => number) =>
  `<path d="${shapes[0]}" fill="${fill}"><animate attributeName="d" dur="${dur}s" begin="-${rnd(dur).toFixed(2)}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.25;.5;.75;1" keySplines="${SPLINES}" values="${[...shapes, shapes[0]].join(";")}"/></path>`;

// The two gradients every flame uses. Render once per page.
export function FireDefs() {
  return (
    <svg style={{ position: "absolute", width: 0, height: 0 }} aria-hidden>
      <defs>
        <linearGradient id="fire-o" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#FF9F1C" /><stop offset=".55" stopColor="#FF9F1C" /><stop offset="1" stopColor="#F2553D" /></linearGradient>
        <linearGradient id="fire-m" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#FFE17A" /><stop offset="1" stopColor="#FFB020" /></linearGradient>
      </defs>
    </svg>
  );
}

// `n` gives each flame on the page its own timing.
export function Fire({ size, n = 0 }: { size: number; n?: number }) {
  const rnd = scatter(n);
  const html = layer(OUT, 1.3, "url(#fire-o)", rnd) + layer(MID, 1.05, "url(#fire-m)", rnd) + layer(COR, 0.85, "#FFF3C4", rnd);
  return <svg className="hm-fl" viewBox="0 0 24 24" width={size} height={size} aria-hidden dangerouslySetInnerHTML={{ __html: html }} />;
}

// The streak flame: glowing, with embers rising off it.
export function BigFire({ size, embers = 4 }: { size: number; embers?: number }) {
  const rnd = scatter(99);
  return (
    <span className="hm-bf" style={{ width: size, height: size }}>
      {Array.from({ length: embers }, (_, i) => (
        <i key={i} className="hm-em" style={{ left: `${(28 + rnd(44)).toFixed(0)}%`, ["--x" as string]: `${(rnd(36) - 18).toFixed(0)}px`, ["--h" as string]: `${(size * 0.95).toFixed(0)}px`,
          animationDuration: `${(1.6 + rnd(1.4)).toFixed(2)}s`, animationDelay: `-${rnd(2).toFixed(2)}s` }} />
      ))}
      <Fire size={size} n={98} />
    </span>
  );
}
