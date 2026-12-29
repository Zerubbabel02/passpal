// Turns a scene, written as one drawing (fireScenes.ts), into layers the phone's graphics chip can move by itself.
// Inside one drawing, any movement makes the processor redraw everything: about 40 ms each time on a cheap phone, so Home
// lagged and the tabs opened slowly. Here every moving part becomes its own <div>, and what stands still between them is
// drawn once. The words, classes and order stay the same, so kiki-fire.css reads as if it were still one drawing.
type Node = { tag: string; at: Record<string, string>; kids: Node[] };

// The parts with a movement in kiki-fire.css. A part that only fades or turns when the fire changes can stay in a drawing.
const MOVES = new Set("k-glow k-em k-pf k-breathe k-shiver k-hop k-head k-wi k-eo k-eh k-blink k-pup k-beak k-br k-tw k-fy k-sway k-tails k-au k-bolt k-ring k-tilt k-palm k-frog k-blade k-tumble k-roll k-peek k-peekp k-shadowk k-page k-growl k-envelope k-lift k-cloudrow k-coal k-flame k-air".split(" "));
const PAINT = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]; // passed down from a group to what's in it

function parse(s: string): Node[] {
  const root: Node = { tag: "", at: {}, kids: [] }, open = [root];
  for (const [, end, tag, words, self] of s.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    if (end) { open.pop(); continue; }
    const n: Node = { tag, at: Object.fromEntries([...words.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])), kids: [] };
    open[open.length - 1].kids.push(n);
    if (!self) open.push(n);
  }
  return root.kids;
}

const words = (at: Record<string, string>) => Object.entries(at).map(([k, v]) => ` ${k}="${v}"`).join("");
const draw = (n: Node): string => `<${n.tag}${words(n.at)}${n.kids.length ? `>${n.kids.map(draw).join("")}</${n.tag}>` : "/>"}`;
const moves = (n: Node) => (n.at.class ?? "").split(" ").some((c) => MOVES.has(c));
const live = (n: Node): boolean => moves(n) || n.kids.some(live);

// "translate(3 4) scale(2) rotate(9 1 1)" in a drawing is the same thing with units on a <div>.
const turn = (t: string) => t.replace(/(\w+)\(([^)]*)\)/g, (_, f: string, list: string) => {
  const [a, b = 0, c = 0] = list.trim().split(/[\s,]+/).map(Number);
  if (f === "translate") return `translate(${a}px,${b}px)`;
  if (f === "rotate") return b || c ? `translate(${b}px,${c}px) rotate(${a}deg) translate(${-b}px,${-c}px)` : `rotate(${a}deg)`;
  return `${f}(${list})`;
});

function layer(kids: Node[], paint: Record<string, string>): string {
  let out = "", still = "";
  const drawn = () => { if (still) out += `<svg width="1" height="1"${words(paint)}>${still}</svg>`; still = ""; };
  for (const n of kids) {
    if (!live(n)) { still += draw(n); continue; }
    drawn();
    const { class: cls, style = "", transform, opacity, ...rest } = n.at;
    if (n.tag === "air") { // falling and blowing things: one tile as a picture, repeated. Drawn again on every side, so nothing is cut at the edges.
      const pic = `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="440"${words({ ...rest, ...(opacity ? { opacity } : {}) })}><g id="a">${n.kids.map(draw).join("")}</g>${[[390, 0], [-390, 0], [0, 440], [0, -440]].map(([x, y]) => `<use href="#a" x="${x}" y="${y}"/>`).join("")}</svg>`;
      out += `<div class="${cls}" style="background-image:url('data:image/svg+xml,${encodeURIComponent(pic)}')"></div>`;
      continue;
    }
    const group = n.tag === "g";
    if (n.tag === "flame") { out += `<div class="${cls}" style="${style}"><span class="hm-fl"><i style="animation-delay:-${n.at.wait}s"></i></span></div>`; continue; }
    const css = [style, group && transform ? `transform:${turn(transform)}` : "", group && opacity ? `opacity:${opacity}` : ""].filter(Boolean).join(";");
    const down = { ...paint };
    if (group) for (const k of PAINT) if (rest[k]) down[k] = rest[k];
    const inside = group ? layer(n.kids, down) : `<svg width="1" height="1"${words(paint)}>${draw({ tag: n.tag, at: { ...rest, ...(transform ? { transform } : {}), ...(opacity ? { opacity } : {}) }, kids: n.kids })}</svg>`;
    out += `<div${cls ? ` class="${cls}"` : ""}${css ? ` style="${css}"` : ""}>${inside}</div>`;
  }
  drawn();
  return out;
}

export const toLayers = (scene: string) => layer(parse(scene), {});
