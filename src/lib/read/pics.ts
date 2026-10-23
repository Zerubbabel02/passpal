"use client";
import { gunzipSync } from "fflate";

// Pictures pulled out of a file (diagrams, drug structures, photos, charts saved as pictures). The readers put a
// mark in the text where each picture sits; finish() opens every picture, drops repeats, logos and tiny icons,
// makes each one a JPEG sized for Kiki, and swaps the marks for "[Picture N]".
export type RawPic = { data: Uint8Array; ext: string; where: string; alt?: string; share?: number };
export type Pic = { blob: Blob; w: number; h: number; label: string };
export type Read = { text: string; pics: Pic[] };
// What a reader gives back: the words with marks, the pictures, and how many pages/slides/sheets there are
// (`units` set when a picture repeated on most of them should count as a logo).
export type Doc = { unit: "page" | "slide" | "sheet" | ""; count: number; text: string; raw: RawPic[]; units?: number };

// A mark is the picture number between two private-use characters (never found in real text).
const OPEN = String.fromCharCode(0xe000), CLOSE = String.fromCharCode(0xe001);
const MARK = new RegExp(OPEN + "([0-9]+)" + CLOSE, "g");
export class Pics {
  list: RawPic[] = [];
  add(p: RawPic) {
    if (!p.data?.length) return "";
    this.list.push(p);
    return `${OPEN}${this.list.length - 1}${CLOSE}`;
  }
}

// Fewer, sharper pictures; or more, a little smaller (about 600 to 1,600 of Kiki's tokens each).
export const edgeFor = (n: number) => (n <= 24 ? 1280 : n <= 48 ? 1100 : n <= 80 ? 960 : 800);
const MAX_PICS = 250;

// `units` is how many slides/pages the file has: a picture on half of them or more is a logo or background.
export async function finish(text: string, raw: RawPic[], o: { units?: number; step?: (s: string) => void } = {}): Promise<Read> {
  const keys = await Promise.all(raw.map((p) => fingerprint(p.data)));
  const seenIn = new Map<string, Set<string>>();
  keys.forEach((k, i) => { if (!seenIn.has(k)) seenIn.set(k, new Set()); seenIn.get(k)!.add(raw[i].where); });
  const units = o.units ?? 0;
  const decorative = (k: string) => units >= 3 && seenIn.get(k)!.size >= Math.max(3, units * 0.5);
  const tiny = (i: number) => raw[i].share !== undefined && raw[i].share! < 0.002;

  // The order pictures appear in the text (pictures with no mark go last).
  const order: number[] = [];
  const firstOf = new Map<string, number>();
  const take = (i: number) => { const k = keys[i]; if (!firstOf.has(k)) { firstOf.set(k, i); order.push(i); } };
  for (const m of text.matchAll(MARK)) { const i = +m[1]; if (raw[i] && !decorative(keys[i]) && !tiny(i)) take(i); }
  const marked = new Set([...text.matchAll(MARK)].map((m) => +m[1]));
  raw.forEach((_, i) => { if (!marked.has(i) && !decorative(keys[i])) take(i); });

  const edge = edgeFor(Math.min(order.length, MAX_PICS));
  const number = new Map<string, number>(), failed = new Set<string>();
  const pics: Pic[] = [];
  for (const i of order) {
    const k = keys[i];
    if (pics.length >= MAX_PICS) { failed.add(k); continue; }
    o.step?.(`Getting picture ${pics.length + 1} of ${Math.min(order.length, MAX_PICS)} ready...`);
    const src = await decode(raw[i], edge).catch(() => null);
    if (!src) { failed.add(k); continue; }
    if (src.w < 24 || src.h < 24 || src.w * src.h < 1600) { src.close?.(); continue; } // an icon or a bullet
    const out = await toJpeg(src, edge).catch(() => null);
    src.close?.();
    if (!out) { failed.add(k); continue; }
    number.set(k, pics.length + 1);
    const p = raw[i];
    // The picture's description from the file, unless it's just a file name or "Picture 3".
    const alt = (p.alt ?? "").replace(/\s+/g, " ").trim();
    const useful = alt && !/\.(png|jpe?g|gif|bmp|emf|wmf|tiff?|svg|webp)$/i.test(alt) && !/^(picture|image|graphic|chart|object|content placeholder)\s*\d*$/i.test(alt);
    const where = [p.where, useful ? alt.slice(0, 80) : ""].filter(Boolean).join(": ");
    pics.push({ ...out, label: `Picture ${pics.length + 1}${where ? ` (${where})` : ""}` });
  }

  const resolve = (s: string) => {
    const k = keys[+s];
    if (k === undefined) return "";
    const n = number.get(k);
    return n ? `[Picture ${n}]` : failed.has(k) ? "[a picture Kiki couldn't open]" : "";
  };
  // A line that held only a dropped picture (a logo, an icon) goes too.
  let t = text.split("\n").filter((line) => {
    if (line.replace(MARK, "").trim()) return true;
    const marks = [...line.matchAll(MARK)];
    return !marks.length || marks.some((m) => resolve(m[1]) !== "");
  }).join("\n").replace(MARK, (_, s: string) => resolve(s));
  const loose = order.filter((i) => !marked.has(i) && number.has(keys[i])).map((i) => `[Picture ${number.get(keys[i])}]`);
  if (loose.length) t = `${t.trimEnd()}\n\nPictures in this file: ${loose.join(" ")}`;
  if (order.length > MAX_PICS) t += `\n\n[This file has ${order.length} pictures; Kiki was given the first ${MAX_PICS}.]`;
  return { text: tidy(t), pics };
}

// Blank lines and stray spaces left behind by removed marks.
export const tidy = (t: string) => t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

async function fingerprint(b: Uint8Array) {
  const h = await crypto.subtle.digest("SHA-1", b.slice().buffer as ArrayBuffer);
  return Array.from(new Uint8Array(h).slice(0, 10), (x) => x.toString(16).padStart(2, "0")).join("");
}

type Src = { img: CanvasImageSource; w: number; h: number; close?: () => void };
const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jpe: "image/jpeg", jfif: "image/jpeg", gif: "image/gif",
  bmp: "image/bmp", webp: "image/webp", ico: "image/x-icon", tif: "image/tiff", tiff: "image/tiff", avif: "image/avif",
};

async function decode(p: RawPic, edge: number): Promise<Src | null> {
  const e = p.ext.toLowerCase().replace(/^\./, "");
  if (TYPES[e]) {
    const bmp = await createImageBitmap(new Blob([p.data.slice()], { type: TYPES[e] }));
    return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  }
  if (e === "dib") return decode({ ...p, data: dibToBmp(p.data), ext: "bmp" }, edge);
  if (e === "emz" || e === "wmz") return decode({ ...p, data: gunzipSync(p.data), ext: e === "emz" ? "emf" : "wmf" }, edge);
  if (e === "emf") { const { drawEmf } = await import("./emf"); return drawEmf(p.data, edge); }
  if (e === "wmf") return metafile(p.data, e, edge);
  if (e === "svg") return svgImage(new TextDecoder().decode(p.data), 0, 0);
  // Anything else: try it as a picture anyway (some files store PNGs with odd endings).
  const sniff = sniffType(p.data);
  if (sniff) return decode({ ...p, ext: sniff }, edge);
  if (isEmf(p.data)) return decode({ ...p, ext: "emf" }, edge);
  if (isWmf(p.data)) return metafile(p.data, "wmf", edge);
  return null;
}

export function sniffType(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "gif";
  if (b[0] === 0x42 && b[1] === 0x4d) return "bmp";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "webp";
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)) return "tiff";
  return null;
}
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
export const isEmf = (b: Uint8Array) => b.length > 88 && u32(b, 0) === 1 && u32(b, 40) === 0x464d4520;
export const isWmf = (b: Uint8Array) => b.length > 22 && (u32(b, 0) === 0x9ac6cdd7 || ((b[0] === 1 || b[0] === 2) && b[1] === 0 && b[2] === 9 && b[3] === 0));

// A device-independent bitmap (no file header, as Office stores them) made into a .bmp file.
function dibToBmp(dib: Uint8Array) {
  const headerSize = u32(dib, 0), bits = dib[14] | (dib[15] << 8), used = u32(dib, 32);
  const colors = bits <= 8 ? (used || 1 << bits) : 0;
  const masks = u32(dib, 16) === 3 && headerSize === 40 ? 12 : 0;
  const out = new Uint8Array(14 + dib.length);
  out.set([0x42, 0x4d]);
  new DataView(out.buffer).setUint32(2, out.length, true);
  new DataView(out.buffer).setUint32(10, 14 + headerSize + masks + colors * 4, true);
  out.set(dib, 14);
  return out;
}

// Old Windows metafiles (WMF): drawings and old equations in Office files. Browsers can't show them, so they
// are drawn with rtf.js (loaded only when a file has one). EMF pictures are drawn by ./emf.
type MetaLib = { Renderer: new (b: ArrayBuffer) => { render(s: Record<string, unknown>): SVGElement }; loggingEnabled?: (on: boolean) => void };
let wmfLib: Promise<MetaLib> | null = null;
const unwrap = (m: unknown) => ((m as { default?: MetaLib }).default ?? m) as MetaLib;
async function metafile(b: Uint8Array, kind: "wmf", edge: number): Promise<Src | null> {
  const lib = await (wmfLib ||= import("rtf.js/dist/WMFJS.bundle.min.js").then(unwrap));
  lib.loggingEnabled?.(false);
  // The renderer draws in the metafile's own coordinates (Office files set their own), so draw it without any
  // clipping, measure where the drawing actually is, and frame the picture around that.
  const r = new lib.Renderer(b.slice().buffer as ArrayBuffer);
  const svg = r.render({ width: "1000px", height: "1000px", wExt: 1000, hExt: 1000, xExt: 1000, yExt: 1000, mapMode: 8 });
  svg.setAttribute("overflow", "visible");
  svg.querySelectorAll("svg").forEach((s) => s.setAttribute("overflow", "visible"));
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden";
  host.appendChild(svg);
  document.body.appendChild(host);
  let bb: DOMRect | null = null;
  try { bb = (svg as unknown as SVGGraphicsElement).getBBox(); } finally { host.remove(); }
  if (!bb || !(bb.width >= 1 && bb.height >= 1)) return null;
  // Big enough to read the labels: at least 600 px on the long side.
  const long = Math.max(bb.width, bb.height), s = Math.max(600, Math.min(edge, long)) / long;
  const w = Math.max(1, Math.round(bb.width * s)), h = Math.max(1, Math.round(bb.height * s));
  svg.setAttribute("viewBox", `${bb.x} ${bb.y} ${bb.width} ${bb.height}`);
  svg.setAttribute("width", `${w}`); svg.setAttribute("height", `${h}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  return svgImage(new XMLSerializer().serializeToString(svg), w, h);
}

async function svgImage(svg: string, w: number, h: number): Promise<Src | null> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const iw = w || img.naturalWidth || 800, ih = h || img.naturalHeight || 600;
    // Draw it once here, so the picture is finished before the link is let go.
    const c = document.createElement("canvas");
    c.width = iw; c.height = ih;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, iw, ih);
    g.drawImage(img, 0, 0, iw, ih);
    return { img: c, w: iw, h: ih };
  } finally { URL.revokeObjectURL(url); }
}

// The picture as a JPEG: at most `edge` px on the long side, and small ones made at least 400 px so Kiki can
// make them out. A white background, since many diagrams are drawn on see-through.
export async function toJpeg(src: Src, edge: number, quality = 0.85) {
  const long = Math.max(src.w, src.h);
  const s = long > edge ? edge / long : long < 400 ? Math.min(3, 400 / long) : 1;
  const w = Math.max(1, Math.round(src.w * s)), h = Math.max(1, Math.round(src.h * s));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = "high";
  g.drawImage(src.img, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
  c.width = c.height = 0;
  if (!blob) throw new Error("encode");
  return { blob, w, h };
}
