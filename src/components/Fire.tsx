// The moving flame on Home: a strip of ready-drawn pictures that slides by (src/app/flame.svg, made by scripts/make-flame.mjs).
// Numbers that look random but come out the same on the server and the phone, so the page hydrates cleanly.
const scatter = (n: number) => {
  let seed = (n + 1) * 7;
  return (max: number) => { seed = (seed * 9301 + 49297) % 233280; return (seed / 233280) * max; };
};

// `n` gives each flame on the page its own timing.
export function Fire({ size, n = 0 }: { size: number; n?: number }) {
  return <span className="hm-fl" style={{ width: size, height: size }} aria-hidden><i style={{ animationDelay: `-${scatter(n)(2.6).toFixed(2)}s` }} /></span>;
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
