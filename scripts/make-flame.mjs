// Draws the moving flame of Home (src/app/flame.svg): `node scripts/make-flame.mjs`.
// Three layers that melt between four shapes, drawn ahead of time as 42 pictures side by side. The page only slides the strip
// (.hm-fl in globals.css), which the phone's graphics chip does by itself. Melting the shapes on the phone kept its processor busy.
import { writeFileSync } from "node:fs";
const OUT = ["M12 1.8C13.6 5.2 19.2 8.4 19.2 14.2C19.2 18.6 16 22 12 22C8 22 4.8 18.6 4.8 14.4C4.8 11.4 6.2 9.4 8 7.6C8.4 9.2 9 10.2 10.2 10.8C10 7.8 10.6 4.6 12 1.8Z", "M13.5 1.1C14.2 4.9 19.7 8.5 19.4 14.2C19.2 18.8 16 22 12 22C8 22 4.6 18.8 4.7 14.4C4.8 11 6.7 9 8.7 6.9C8.9 8.8 9.5 10 10.7 10.6C10.7 7.4 11.6 4.2 13.5 1.1Z", "M10.7 2.6C13 5.8 18.8 8.2 19 14C19.2 18.6 16 22 12 22C8 22 4.9 18.4 5 14.6C5.1 11.8 5.8 10 7.4 8.2C8 9.8 8.6 10.6 9.8 11C9.4 8.2 9.4 5.2 10.7 2.6Z", "M12.6 .9C14.6 4.6 19 8 19.3 14C19.5 18.6 16 22 12 22C8 22 4.7 18.6 4.8 14.2C4.9 11.2 6.4 9.6 7.6 7.2C8.2 9.4 8.8 10.4 10 11.2C10 7.6 11 4 12.6 .9Z"];
const MID = ["M12 8.6C13.5 11.2 16.4 13.2 16.4 16.8C16.4 19.8 14.4 21.8 12 21.8C9.6 21.8 7.6 19.8 7.6 17C7.6 14.2 10.6 11.8 12 8.6Z", "M13 7.6C13.9 10.6 16.8 13 16.6 16.8C16.4 19.8 14.4 21.8 12 21.8C9.6 21.8 7.5 19.8 7.5 17C7.5 13.8 11 11.2 13 7.6Z", "M11 9.2C12.8 11.6 16.1 13.4 16.2 16.8C16.3 19.8 14.4 21.8 12 21.8C9.6 21.8 7.8 19.8 7.8 17C7.8 14.4 10 12.2 11 9.2Z", "M12.4 7.2C13.6 10.4 16.5 12.8 16.5 16.6C16.5 19.8 14.4 21.8 12 21.8C9.6 21.8 7.6 19.8 7.6 16.8C7.6 13.6 10.8 11 12.4 7.2Z"];
const COR = ["M12 13.6C13 15.2 14.3 16.2 14.3 18.2C14.3 20 13.2 21.4 12 21.4C10.8 21.4 9.7 20 9.7 18.2C9.7 16.4 11 15.2 12 13.6Z", "M12.6 12.8C13.3 14.8 14.5 16 14.4 18.2C14.3 20 13.2 21.4 12 21.4C10.8 21.4 9.6 20 9.6 18.2C9.6 16.2 11.4 14.8 12.6 12.8Z", "M11.5 14.2C12.6 15.6 14.1 16.4 14.2 18.2C14.3 20 13.2 21.4 12 21.4C10.8 21.4 9.8 20 9.8 18.2C9.8 16.6 10.9 15.6 11.5 14.2Z", "M12.2 12.4C13.1 14.4 14.4 15.8 14.4 18C14.4 20 13.2 21.4 12 21.4C10.8 21.4 9.7 20 9.7 18C9.7 15.9 11.2 14.4 12.2 12.4Z"];

const FRAMES = 42; // 2.6 seconds, 16 pictures a second
// How far along a gentle start-and-stop move is: the curve .45 .05 .55 .95.
const ease = (t) => { let u = t; const at = (v, a, b) => 3 * (1 - v) ** 2 * v * a + 3 * (1 - v) * v * v * b + v ** 3; for (let i = 0; i < 30; i++) u -= (at(u, 0.45, 0.55) - t) * 0.6; return at(u, 0.05, 0.95); };
const num = /-?\d*\.?\d+/g;
const shape = (list, turn) => { // turn: 0 to 1, once through the four shapes
  const p = (((turn % 1) + 1) % 1) * 4, i = Math.floor(p), k = ease(p - i), b = list[(i + 1) % 4].match(num);
  let n = 0;
  return list[i % 4].replace(num, (a) => { const v = +a + (+b[n++] - +a) * k; return String(Math.round(v * 10) / 10); }).replace(/([a-zA-Z]) /g, "$1");
};
// Every layer goes round a whole number of times in the strip, so the end meets the start.
const frame = (i) => { const t = i / FRAMES; return `<g transform="translate(${i * 24})"><path fill="url(#o)" d="${shape(OUT, t * 2)}"/><path fill="url(#m)" d="${shape(MID, t * 2 + 0.37)}"/><path fill="#FFF3C4" d="${shape(COR, t * 3 + 0.2)}"/></g>`; };
writeFileSync(new URL("../src/app/flame.svg", import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FRAMES * 24} 24" preserveAspectRatio="none"><defs><linearGradient id="o" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF9F1C"/><stop offset=".55" stop-color="#FF9F1C"/><stop offset="1" stop-color="#F2553D"/></linearGradient><linearGradient id="m" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FFE17A"/><stop offset="1" stop-color="#FFB020"/></linearGradient></defs>${Array.from({ length: FRAMES }, (_, i) => frame(i)).join("")}</svg>\n`);
