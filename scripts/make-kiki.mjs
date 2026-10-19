// Draws Kiki, the PassPal African grey parrot, in every mood and writes public/kiki/*.svg.
// Run with: npm run kiki
import fs from "node:fs";

const C = {
  head: "#8F9DAB", body: "#8693A2", wing: "#6E7C8B", wingD: "#5B6876", belly: "#B9C4CF",
  face: "#F4F6F8", eye: "#FFC83D", pupil: "#1B2733", beak: "#22272D", beakHi: "#3A424B",
  red: "#E2453C", redD: "#B9322A", blush: "#F6A3A0", navy: "#1B2733", gold: "#FFC83D",
  grape: "#8B6CF5", sky: "#4DAEFF", green: "#13AE5C",
};

const shadow = `<ellipse cx="100" cy="218" rx="48" ry="6" fill="#000" opacity=".08"/>`;
const tail = `<path d="M86 196 L100 226 L114 196 Z" fill="${C.red}"/><path d="M95 200 L100 222 L105 200 Z" fill="${C.redD}"/>`;
const body = `<ellipse cx="100" cy="146" rx="56" ry="64" fill="${C.body}"/><ellipse cx="100" cy="160" rx="38" ry="44" fill="${C.belly}"/>
<path d="M82 150 q6 5 12 0 M106 150 q6 5 12 0 M88 168 q6 5 12 0 M100 168 q6 5 12 0 M94 186 q6 5 12 0" stroke="#A3AFBB" stroke-width="2" fill="none" stroke-linecap="round"/>`;
const feet = `<g fill="${C.red}"><rect x="76" y="198" width="20" height="14" rx="7"/><rect x="104" y="198" width="20" height="14" rx="7"/></g>
<g fill="${C.redD}"><circle cx="80" cy="211" r="3"/><circle cx="87" cy="212" r="3"/><circle cx="113" cy="212" r="3"/><circle cx="120" cy="211" r="3"/></g>`;

// Wings rotate around their shoulder; 0 = resting at the side.
const wing = (side, angle = 0) => {
  const x = side === "L" ? 50 : 150, sx = side === "L" ? 1 : -1;
  return `<g transform="rotate(${angle} ${x} 112)"><ellipse cx="${x}" cy="148" rx="17" ry="40" fill="${C.wing}" transform="rotate(${sx * 8} ${x} 148)"/>
<path d="M${x - 8 * sx} 168 q${6 * sx} 10 ${14 * sx} 4" stroke="${C.wingD}" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
};

const head = `<circle cx="100" cy="80" r="52" fill="${C.head}"/>
<path d="M58 70 C60 50 76 40 92 40 C80 48 72 58 70 72 Z" fill="#9DAAB7" opacity=".7"/>
<ellipse cx="100" cy="88" rx="40" ry="31" fill="${C.face}"/>`;
const blush = `<ellipse cx="68" cy="104" rx="8" ry="4.5" fill="${C.blush}" opacity=".75"/><ellipse cx="132" cy="104" rx="8" ry="4.5" fill="${C.blush}" opacity=".75"/>`;
const beak = `<path d="M86 94 C90 86 110 86 114 94 C116 108 108 122 100 128 C96 120 88 112 86 94 Z" fill="${C.beak}"/>
<path d="M92 94 C96 90 104 90 108 94" stroke="${C.beakHi}" stroke-width="3" fill="none" stroke-linecap="round"/>`;

const eyesOpen = `<g><circle cx="80" cy="84" r="12" fill="${C.eye}"/><circle cx="120" cy="84" r="12" fill="${C.eye}"/>
<circle cx="81" cy="85" r="6.5" fill="${C.pupil}"/><circle cx="119" cy="85" r="6.5" fill="${C.pupil}"/>
<circle cx="83.5" cy="82" r="2.3" fill="#fff"/><circle cx="121.5" cy="82" r="2.3" fill="#fff"/></g>`;
const eyesHappy = `<path d="M70 88 Q80 76 90 88 M110 88 Q120 76 130 88" stroke="${C.pupil}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
const eyesClosed = `<path d="M70 84 Q80 92 90 84 M110 84 Q120 92 130 84" stroke="${C.pupil}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
const eyesWorry = `${eyesOpen}<path d="M68 70 L90 64 M132 70 L110 64" stroke="#5E6D7C" stroke-width="4" stroke-linecap="round"/>`;
const eyesSad = `<g><circle cx="80" cy="86" r="11" fill="${C.eye}"/><circle cx="120" cy="86" r="11" fill="${C.eye}"/>
<circle cx="80" cy="88" r="6" fill="${C.pupil}"/><circle cx="120" cy="88" r="6" fill="${C.pupil}"/>
<path d="M68 82 Q80 72 92 80 L92 74 L68 74 Z M108 80 Q120 72 132 82 L132 74 L108 74 Z" fill="${C.face}"/></g>
<path d="M68 68 L90 74 M132 68 L110 74" stroke="#5E6D7C" stroke-width="4" stroke-linecap="round"/>`;

const cap = `<g><path d="M66 44 L100 28 L134 44 L100 58 Z" fill="${C.navy}"/><path d="M78 50 L78 62 Q100 72 122 62 L122 50 L100 58 Z" fill="#26364A"/>
<circle cx="100" cy="43" r="3" fill="${C.gold}"/><path d="M100 43 L124 50 L124 64" stroke="${C.gold}" stroke-width="2.5" fill="none"/><circle cx="124" cy="66" r="4" fill="${C.gold}"/></g>`;
const sparkle = (x, y, s, col) => `<path d="M${x} ${y - s} L${x + s * 0.3} ${y - s * 0.3} L${x + s} ${y} L${x + s * 0.3} ${y + s * 0.3} L${x} ${y + s} L${x - s * 0.3} ${y + s * 0.3} L${x - s} ${y} L${x - s * 0.3} ${y - s * 0.3} Z" fill="${col}"/>`;
const sparkles = sparkle(18, 40, 9, C.gold) + sparkle(186, 34, 7, C.green) + sparkle(196, 86, 6, C.gold) + sparkle(6, 96, 5, C.green);
const confetti = [[10, 20, C.gold, 20], [40, 6, C.green, -30], [168, 10, C.grape, 40], [196, 52, C.red, -20], [-4, 64, C.sky, 30], [204, 110, C.green, 10], [24, 120, C.red, -45], [150, -2, C.sky, 15]]
  .map(([x, y, c, r]) => `<rect x="${x}" y="${y}" width="9" height="4" rx="2" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`).join("");
const flame = (x, y, s = 1, col = "#FF9F1C", inner = C.gold) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -26 C10 -14 18 -6 18 6 C18 18 9 26 0 26 C-9 26 -18 18 -18 6 C-18 -4 -10 -8 -6 -18 C-4 -10 0 -8 0 -26 Z" fill="${col}"/><path d="M0 0 C6 6 9 10 9 15 C9 21 5 25 0 25 C-5 25 -9 21 -9 15 C-9 10 -4 6 0 0 Z" fill="${inner}"/></g>`;
const clock = `<g transform="translate(184 36)"><circle r="16" fill="#fff" stroke="${C.navy}" stroke-width="3.5"/><path d="M0 -8 L0 0 L6 4" stroke="${C.navy}" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="-12" cy="-15" r="5" fill="${C.navy}"/><circle cx="12" cy="-15" r="5" fill="${C.navy}"/></g>`;
const zzz = `<g fill="${C.grape}" font-family="Fredoka,Arial,sans-serif" font-weight="700"><text x="150" y="38" font-size="22">Z</text><text x="172" y="20" font-size="15">z</text><text x="186" y="6" font-size="11">z</text></g>`;
const drop = `<path d="M150 46 C150 46 158 58 158 64 A8 8 0 0 1 142 64 C142 58 150 46 150 46 Z" fill="${C.sky}"/>`;
const tear = `<path d="M74 98 C74 98 79 106 79 110 A5 5 0 0 1 69 110 C69 106 74 98 74 98 Z" fill="${C.sky}" opacity=".85"/>`;

function parrot({ eyes = eyesOpen, lw = 0, rw = 0, extraBack = "", extraFront = "", hat = "", cheeks = true }) {
  return `${extraBack}${shadow}${tail}${wing("L", lw)}${wing("R", rw)}${body}${feet}${head}${cheeks ? blush : ""}${eyes}${beak}${hat}${extraFront}`;
}

const moods = {
  happy: parrot({}),
  "happy-cap": parrot({ hat: cap }),
  wave: parrot({ rw: -150 }),
  cheer: parrot({ eyes: eyesHappy, lw: 130, rw: -130, extraBack: sparkles }),
  celebrate: parrot({ eyes: eyesHappy, lw: 135, rw: -135, extraBack: confetti + sparkles }),
  "celebrate-cap": parrot({ eyes: eyesHappy, lw: 135, rw: -135, extraBack: confetti + sparkles, hat: cap }),
  streak: parrot({ rw: -110, extraFront: flame(186, 52, 1) }),
  remind: parrot({ rw: -110, extraFront: clock }),
  worry: parrot({ eyes: eyesWorry, extraFront: drop }),
  sad: parrot({ eyes: eyesSad, lw: 10, rw: -10, extraFront: tear + flame(-6, 180, 0.7, "#B7C2CD", "#DCE3EA") }),
  sleep: parrot({ eyes: eyesClosed, extraFront: zzz }),
};

const wrap = (inner, vb = "-40 -6 280 240") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><g transform="translate(0 0)">${inner}</g></svg>\n`;

fs.mkdirSync("public/kiki", { recursive: true });
for (const [name, inner] of Object.entries(moods)) fs.writeFileSync(`public/kiki/${name}.svg`, wrap(inner));
// Head only, for avatars and the centre tab.
fs.writeFileSync("public/kiki/face.svg", wrap(`${head}${blush}${eyesOpen}${beak}`, "42 24 116 116"));
console.log(Object.keys(moods).length + 1 + " Kiki files written");
