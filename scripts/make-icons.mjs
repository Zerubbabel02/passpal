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
console.log(out.length + " icons written");
