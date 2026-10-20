// Builds the PWA icons from public/kiki/face.svg: Kiki's head on a green gradient with a soft glow.
// Run with: npm run icons (after npm run kiki)
import fs from "node:fs";
import sharp from "sharp";

const face = fs.readFileSync("public/kiki/face.svg", "utf8")
  .replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

function iconSvg(size, padded) {
  // Maskable icons need the art inside the middle 80%, so the padded version shrinks Kiki.
  const k = padded ? 0.56 : 0.66;
  const s = (size * k) / 116;
  const off = (size - 116 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#27D07A"/><stop offset="1" stop-color="#0A7A40"/></linearGradient>
<radialGradient id="w"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
<rect width="${size}" height="${size}" fill="url(#g)"/>
<circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.42}" fill="url(#w)"/>
<g transform="translate(${off - 42 * s} ${off - 24 * s}) scale(${s})">${face}</g></svg>`;
}

const out = [
  ["public/icon-192.png", 192, false],
  ["public/icon-512.png", 512, false],
  ["public/icon-maskable-512.png", 512, true],
  ["public/apple-touch-icon.png", 180, false],
  ["public/favicon.png", 48, false],
];
for (const [file, size, padded] of out) await sharp(Buffer.from(iconSvg(size, padded))).png().toFile(file);

// Notification badge: Android shows it in the status bar as a plain white shape, so it's a white
// silhouette of Kiki's head (round head, an eye cut out, hooked beak) on a transparent background.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
<path fill="#fff" fill-rule="evenodd" d="M42 14a32 32 0 1 0 0.01 0z M54 33a7 7 0 1 0 0.01 0z"/>
<path fill="#fff" d="M62 42c10-2 20 4 21 14 1 7-3 13-9 15 2-4 2-8-1-11-3-3-7-3-11-2z"/>
<path fill="#fff" d="M30 12c2-7 9-10 14-8-3 2-4 5-3 9z"/></svg>`;
await sharp(Buffer.from(badge)).png().toFile("public/badge-96.png");
console.log(out.length + 1 + " icons written");
