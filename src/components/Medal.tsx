import { Icon } from "@/components/Icon";
import { BADGES, type BadgeKey } from "@/lib/badges";

// A badge: the kind's own colour and picture in the middle, the tier's metal around it. Tier 0 is grey (not earned yet).
const METAL = [["var(--track)", "var(--cb)"], ["#D9935A", "#A8652F"], ["#C3CEDA", "#8595A5"], ["#FFD25A", "#D39A12"], ["#8DE6F7", "#7C6BEE"]];
const EDGE = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * 2 * Math.PI, r = i % 2 ? 45 : 49.5; return `${(50 + r * Math.sin(a)).toFixed(2)},${(50 - r * Math.cos(a)).toFixed(2)}`; }).join(" ");

export default function Medal({ k, tier, size = 62 }: { k: BadgeKey; tier: number; size?: number }) {
  const [light, dark] = METAL[tier], id = `medal-${tier}`;
  return (
    <span style={{ position: "relative", width: size, height: size, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }} aria-hidden>
      <svg viewBox="0 0 100 100" width={size} height={size} style={{ position: "absolute", inset: 0 }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={light} /><stop offset="1" stopColor={dark} /></linearGradient></defs>
        <polygon points={EDGE} fill={tier ? `url(#${id})` : light} stroke={tier ? `url(#${id})` : light} strokeWidth={4} strokeLinejoin="round" transform="translate(50 50) scale(.96) translate(-50 -50)" />
        <circle cx="50" cy="50" r="35" fill={tier ? BADGES[k].color : "var(--card)"} stroke={tier ? "rgba(255,255,255,.75)" : dark} strokeWidth={tier ? 3 : 2} />
      </svg>
      <span style={{ position: "relative", display: "flex", color: tier ? "#fff" : "var(--faint)", opacity: tier ? 1 : 0.75, filter: tier || BADGES[k].icon !== "flame" ? undefined : "grayscale(1)" }}><Icon name={BADGES[k].icon} size={Math.round(size * 0.38)} sw={2.6} /></span>
    </span>
  );
}
