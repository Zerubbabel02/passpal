// Renders every Kiki mood side by side into .shots/kiki-sheet.png so the art can be checked by eye.
import fs from "node:fs";
import sharp from "sharp";

fs.mkdirSync(".shots", { recursive: true });
const files = fs.readdirSync("public/kiki").filter((f) => f.endsWith(".svg"));
const W = 200, H = 172;
const tiles = await Promise.all(files.map((f) => sharp("public/kiki/" + f, { density: 200 }).resize(W, H, { fit: "contain", background: "#fff" }).png().toBuffer()));
const cols = 4, rows = Math.ceil(files.length / cols);
await sharp({ create: { width: cols * W, height: rows * H, channels: 4, background: "#ffffff" } })
  .composite(tiles.map((input, i) => ({ input, left: (i % cols) * W, top: Math.floor(i / cols) * H })))
  .png().toFile(".shots/kiki-sheet.png");
console.log(files.join(", "));
