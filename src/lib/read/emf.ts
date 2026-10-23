"use client";
import { symbolText } from "./office";

// Draws a Windows EMF picture (drawings, ChemDraw structures, clip art and equations in Office files) onto a
// canvas: lines, shapes, curves, text and the bitmaps inside. Browsers can't show EMF, and the records that
// matter most here (text for atom labels and equation symbols) aren't drawn by rtf.js. EMF+ data (the newer
// layer some apps add) is skipped: those files also carry the classic records, which are drawn.
type M = [number, number, number, number, number, number]; // a b c d e f, like canvas
const mul = (p: M, q: M): M => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const ID: M = [1, 0, 0, 1, 0, 0];
type Pen = { kind: "pen"; style: number; width: number; color: string };
type Brush = { kind: "brush"; style: number; color: string };
type Font = { kind: "font"; height: number; weight: number; italic: boolean; face: string; escapement: number };
type Obj = Pen | Brush | Font;
type DC = {
  mapMode: number; winOrg: [number, number]; winExt: [number, number]; vpOrg: [number, number]; vpExt: [number, number]; world: M;
  pen: Pen; brush: Brush; font: Font; textColor: string; textAlign: number; fillRule: CanvasFillRule; pos: [number, number];
};
const rgb = (c: number) => `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`;
const STOCK: Record<number, Obj> = {
  0: { kind: "brush", style: 0, color: "#fff" }, 1: { kind: "brush", style: 0, color: "#c0c0c0" }, 2: { kind: "brush", style: 0, color: "#808080" },
  3: { kind: "brush", style: 0, color: "#404040" }, 4: { kind: "brush", style: 0, color: "#000" }, 5: { kind: "brush", style: 1, color: "#000" },
  6: { kind: "pen", style: 0, width: 0, color: "#fff" }, 7: { kind: "pen", style: 0, width: 0, color: "#000" }, 8: { kind: "pen", style: 5, width: 0, color: "#000" },
};
const DEFAULT_FONT: Font = { kind: "font", height: -12, weight: 400, italic: false, face: "Arial", escapement: 0 };

export async function drawEmf(b: Uint8Array, edge: number): Promise<{ img: HTMLCanvasElement; w: number; h: number } | null> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const i32 = (o: number) => v.getInt32(o, true), u32 = (o: number) => v.getUint32(o, true), i16 = (o: number) => v.getInt16(o, true), f32 = (o: number) => v.getFloat32(o, true);
  if (b.length < 88 || u32(0) !== 1 || u32(40) !== 0x464d4520) return null;
  // The picture's box in the reference device's pixels; the frame (0.01 mm) if that's missing.
  const devPx = [i32(72), i32(76)], devMm = [i32(80), i32(84)];
  let L = i32(8), T = i32(12), R = i32(16), B = i32(20);
  if (R - L < 2 || B - T < 2) {
    const sx = devPx[0] / (devMm[0] * 100 || 1), sy = devPx[1] / (devMm[1] * 100 || 1);
    L = i32(24) * sx; T = i32(28) * sy; R = i32(32) * sx; B = i32(36) * sy;
  }
  const bw = R - L + 1, bh = B - T + 1;
  if (!(bw > 2 && bh > 2) || bw * bh > 4e8) return null;
  const long = Math.max(bw, bh), s = Math.max(600, Math.min(edge, long)) / long;
  const W = Math.max(1, Math.round(bw * s)), H = Math.max(1, Math.round(bh * s));
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  const toCanvas: M = [s, 0, 0, s, -L * s, -T * s];

  let dc: DC = { mapMode: 1, winOrg: [0, 0], winExt: [1, 1], vpOrg: [0, 0], vpExt: [1, 1], world: ID, pen: STOCK[7] as Pen, brush: STOCK[0] as Brush,
    font: DEFAULT_FONT, textColor: "#000", textAlign: 0, fillRule: "evenodd", pos: [0, 0] };
  const saved: DC[] = [];
  const objs = new Map<number, Obj>();
  let inPath = false, drawn = 0;

  // Logical units -> device pixels, for each mapping mode (the metric ones count y upwards).
  const page = (): M => {
    const mm = (units: number) => [devPx[0] / (devMm[0] * units), devPx[1] / (devMm[1] * units)];
    let sx = 1, sy = 1;
    switch (dc.mapMode) {
      case 2: [sx, sy] = mm(10); sy = -sy; break; // 0.1 mm
      case 3: [sx, sy] = mm(100); sy = -sy; break; // 0.01 mm
      case 4: [sx, sy] = mm(1 / 0.254); sy = -sy; break; // 0.01 inch
      case 5: [sx, sy] = mm(1 / 0.0254); sy = -sy; break; // 0.001 inch
      case 6: [sx, sy] = mm(1440 / 25.4); sy = -sy; break; // twips
      case 7: case 8: {
        sx = dc.vpExt[0] / (dc.winExt[0] || 1); sy = dc.vpExt[1] / (dc.winExt[1] || 1);
        if (dc.mapMode === 7) { const k = Math.min(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx) * k; sy = Math.sign(sy) * k; }
        break;
      }
    }
    return [sx, 0, 0, sy, dc.vpOrg[0] - dc.winOrg[0] * sx, dc.vpOrg[1] - dc.winOrg[1] * sy];
  };
  let total: M = ID;
  const apply = () => { total = mul(mul(toCanvas, page()), dc.world); g.setTransform(...total); };
  const pxScale = () => Math.sqrt(Math.abs(total[0] * total[3] - total[1] * total[2])) || 1;
  const stroke = () => {
    if (dc.pen.style === 5) return;
    g.strokeStyle = dc.pen.color;
    g.lineWidth = dc.pen.width > 0 ? dc.pen.width : 1 / pxScale();
    g.lineJoin = "round"; g.lineCap = "round";
    g.stroke(); drawn++;
  };
  const fill = () => { if (dc.brush.style === 1) return; g.fillStyle = dc.brush.color; g.fill(dc.fillRule); drawn++; };
  const shape = () => { if (inPath) return; fill(); stroke(); };
  const pts16 = (o: number, n: number) => Array.from({ length: n }, (_, k) => [i16(o + k * 4), i16(o + k * 4 + 2)] as [number, number]);
  const pts32 = (o: number, n: number) => Array.from({ length: n }, (_, k) => [i32(o + k * 8), i32(o + k * 8 + 4)] as [number, number]);
  const poly = (p: [number, number][], close: boolean) => {
    if (!inPath) g.beginPath();
    p.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (close) g.closePath();
  };
  const beziers = (p: [number, number][], from?: [number, number]) => {
    if (!inPath) g.beginPath();
    let k = 0;
    if (from) g.moveTo(...from); else { g.moveTo(...p[0]); k = 1; }
    for (; k + 2 < p.length + 0; k += 3) g.bezierCurveTo(p[k][0], p[k][1], p[k + 1][0], p[k + 1][1], p[k + 2][0], p[k + 2][1]);
  };
  // A device-independent bitmap inside the EMF, drawn into a box.
  const bitmap = async (rec: number, offBmi: number, cbBmi: number, offBits: number, cbBits: number, box: [number, number, number, number]) => {
    if (!cbBmi || !cbBits) return;
    const hdr = b.subarray(rec + offBmi, rec + offBmi + cbBmi), bits = b.subarray(rec + offBits, rec + offBits + cbBits);
    const file = new Uint8Array(14 + hdr.length + bits.length), dv = new DataView(file.buffer);
    file[0] = 0x42; file[1] = 0x4d; dv.setUint32(2, file.length, true); dv.setUint32(10, 14 + hdr.length, true);
    file.set(hdr, 14); file.set(bits, 14 + hdr.length);
    try {
      const bmp = await createImageBitmap(new Blob([file], { type: "image/bmp" }));
      g.drawImage(bmp, box[0], box[1], box[2], box[3]); bmp.close(); drawn++;
    } catch { /* a bitmap kind the browser can't open */ }
  };
  // A block transfer with no bitmap paints a box: with the brush (PATCOPY), white or black. Other raster
  // operations (like "leave it as it is") paint nothing here.
  const paint = (rop: number, box: [number, number, number, number]) => {
    const color = rop === 0x00f00021 ? (dc.brush.style === 1 ? null : dc.brush.color) : rop === 0x00ff0062 ? "#fff" : rop === 0x00000042 ? "#000" : null;
    if (color) { g.fillStyle = color; g.fillRect(...box); }
  };
  const text = (x: number, y: number, str: string) => {
    if (!str.trim()) return;
    const f = dc.font;
    const size = Math.max(4, Math.abs(f.height || 12) * (f.height > 0 ? 0.8 : 1) * pxScale());
    const [px, py] = [total[0] * x + total[2] * y + total[4], total[1] * x + total[3] * y + total[5]];
    g.save();
    g.setTransform(1, 0, 0, 1, px, py);
    if (f.escapement) g.rotate((-f.escapement / 10) * (Math.PI / 180));
    const face = /symbol/i.test(f.face) ? "serif" : `"${f.face}", Arial, sans-serif`;
    g.font = `${f.italic ? "italic " : ""}${f.weight >= 600 ? "bold " : ""}${size}px ${face}`;
    g.fillStyle = dc.textColor;
    const a = dc.textAlign;
    g.textAlign = (a & 6) === 6 ? "center" : a & 2 ? "right" : "left";
    g.textBaseline = (a & 24) === 24 ? "alphabetic" : a & 8 ? "bottom" : "top";
    g.fillText(symbolText(str, f.face), 0, 0);
    g.restore();
    drawn++;
  };

  apply();
  for (let o = 0, guard = 0; o + 8 <= b.length && guard < 2_000_000; guard++) {
    const type = u32(o), size = u32(o + 4);
    if (size < 8 || o + size > b.length) break;
    const p = o + 8;
    switch (type) {
      case 14: o = b.length; continue; // end of file
      case 9: dc.winExt = [i32(p), i32(p + 4)]; apply(); break;
      case 10: dc.winOrg = [i32(p), i32(p + 4)]; apply(); break;
      case 11: dc.vpExt = [i32(p), i32(p + 4)]; apply(); break;
      case 12: dc.vpOrg = [i32(p), i32(p + 4)]; apply(); break;
      case 17: dc.mapMode = u32(p); apply(); break;
      case 35: dc.world = [f32(p), f32(p + 4), f32(p + 8), f32(p + 12), f32(p + 16), f32(p + 20)]; apply(); break;
      case 36: { // modify the world transform
        const x: M = [f32(p), f32(p + 4), f32(p + 8), f32(p + 12), f32(p + 16), f32(p + 20)], mode = u32(p + 24);
        dc.world = mode === 1 ? ID : mode === 2 ? mul(dc.world, x) : mode === 3 ? mul(x, dc.world) : x;
        apply(); break;
      }
      case 33: saved.push({ ...dc }); break;
      case 34: { const n = i32(p); const k = n < 0 ? saved.length + n : n - 1; if (k >= 0 && k < saved.length) { dc = { ...saved[k] }; saved.length = k; apply(); } break; }
      case 19: dc.fillRule = u32(p) === 2 ? "nonzero" : "evenodd"; break;
      case 22: dc.textAlign = u32(p); break;
      case 24: dc.textColor = rgb(u32(p)); break;
      case 38: objs.set(u32(p), { kind: "pen", style: u32(p + 4) & 0xf, width: i32(p + 8), color: rgb(u32(p + 16)) }); break;
      case 95: objs.set(u32(p), { kind: "pen", style: u32(p + 20) & 0xf, width: u32(p + 20) & 0x10000 ? u32(p + 24) : 0, color: rgb(u32(p + 32)) }); break; // a cosmetic pen is 1 pixel
      case 39: objs.set(u32(p), { kind: "brush", style: u32(p + 4), color: rgb(u32(p + 8)) }); break;
      case 93: case 94: objs.set(u32(p), { kind: "brush", style: 0, color: "#888" }); break; // pattern brushes: a grey
      case 82: {
        let face = "";
        for (let k = 0; k < 32; k++) { const ch = v.getUint16(p + 32 + k * 2, true); if (!ch) break; face += String.fromCharCode(ch); }
        objs.set(u32(p), { kind: "font", height: i32(p + 4), weight: i32(p + 20), italic: b[p + 24] !== 0, face, escapement: i32(p + 12) });
        break;
      }
      case 37: {
        const ih = u32(p);
        const k = ih & 0x7fffffff, ob = ih & 0x80000000 ? STOCK[k] ?? (k >= 10 && k <= 17 ? DEFAULT_FONT : undefined) : objs.get(ih);
        if (ob?.kind === "pen") dc.pen = ob; else if (ob?.kind === "brush") dc.brush = ob; else if (ob?.kind === "font") dc.font = ob;
        break;
      }
      case 40: objs.delete(u32(p)); break;
      case 27: dc.pos = [i32(p), i32(p + 4)]; if (inPath) g.moveTo(...dc.pos); break;
      case 54: {
        const to: [number, number] = [i32(p), i32(p + 4)];
        if (inPath) g.lineTo(...to); else { g.beginPath(); g.moveTo(...dc.pos); g.lineTo(...to); stroke(); }
        dc.pos = to; break;
      }
      case 86: case 3: { const n = u32(p + 16); poly(type === 86 ? pts16(p + 20, n) : pts32(p + 20, n), true); shape(); break; }
      case 87: case 4: { const n = u32(p + 16); poly(type === 87 ? pts16(p + 20, n) : pts32(p + 20, n), false); if (!inPath) stroke(); break; }
      case 89: case 6: { // polyline from the current position
        const n = u32(p + 16), q = type === 89 ? pts16(p + 20, n) : pts32(p + 20, n);
        if (!inPath) { g.beginPath(); g.moveTo(...dc.pos); }
        q.forEach(([x, y]) => g.lineTo(x, y));
        if (!inPath) stroke();
        if (q.length) dc.pos = q[q.length - 1];
        break;
      }
      case 85: case 2: { const n = u32(p + 16); beziers(type === 85 ? pts16(p + 20, n) : pts32(p + 20, n)); if (!inPath) stroke(); break; }
      case 88: case 5: {
        const n = u32(p + 16), q = type === 88 ? pts16(p + 20, n) : pts32(p + 20, n);
        if (inPath) { for (let k = 0; k + 2 < q.length; k += 3) g.bezierCurveTo(q[k][0], q[k][1], q[k + 1][0], q[k + 1][1], q[k + 2][0], q[k + 2][1]); }
        else { beziers(q, dc.pos); stroke(); }
        if (q.length) dc.pos = q[q.length - 1];
        break;
      }
      case 90: case 91: case 7: case 8: { // several polylines / polygons
        const n = u32(p + 16), small = type === 90 || type === 91, closed = type === 91 || type === 8;
        let at = p + 24 + n * 4;
        if (!inPath) g.beginPath();
        for (let k = 0; k < n; k++) {
          const cnt = u32(p + 24 + k * 4), q = small ? pts16(at, cnt) : pts32(at, cnt);
          at += cnt * (small ? 4 : 8);
          q.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
          if (closed) g.closePath();
        }
        if (!inPath) { if (closed) fill(); stroke(); }
        break;
      }
      case 43: case 44: case 42: { // rectangle, rounded rectangle, ellipse
        const l = i32(p), t = i32(p + 4), r = i32(p + 8), btm = i32(p + 12);
        if (!inPath) g.beginPath();
        if (type === 42) g.ellipse((l + r) / 2, (t + btm) / 2, Math.abs(r - l) / 2, Math.abs(btm - t) / 2, 0, 0, Math.PI * 2);
        else if (type === 44 && g.roundRect) g.roundRect(l, t, r - l, btm - t, Math.min(Math.abs(i32(p + 16)), Math.abs(r - l)) / 2);
        else g.rect(l, t, r - l, btm - t);
        shape(); break;
      }
      case 45: case 46: case 47: case 55: { // arc, chord, pie, arc-to
        const l = i32(p), t = i32(p + 4), r = i32(p + 8), btm = i32(p + 12), cx = (l + r) / 2, cy = (t + btm) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(btm - t) / 2;
        const a1 = Math.atan2(i32(p + 20) - cy, i32(p + 16) - cx), a2 = Math.atan2(i32(p + 28) - cy, i32(p + 24) - cx);
        if (!inPath) g.beginPath();
        if (type === 47) g.moveTo(cx, cy);
        g.ellipse(cx, cy, rx || 1, ry || 1, 0, a1, a2, true);
        if (type !== 45 && type !== 55) { g.closePath(); shape(); } else if (!inPath) stroke();
        break;
      }
      case 59: inPath = true; g.beginPath(); break;
      case 60: inPath = false; break;
      case 61: if (inPath) g.closePath(); break;
      case 62: inPath = false; fill(); break;
      case 63: inPath = false; fill(); stroke(); break;
      case 64: inPath = false; stroke(); break;
      case 68: inPath = false; g.beginPath(); break;
      case 83: case 84: { // text (8-bit / Unicode)
        const t = p + 28, x = i32(t), y = i32(t + 4), n = u32(t + 8), off = u32(t + 12);
        const str = type === 84 ? Array.from({ length: n }, (_, k) => String.fromCharCode(v.getUint16(o + off + k * 2, true))).join("")
          : new TextDecoder("windows-1252").decode(b.subarray(o + off, o + off + n));
        text(x, y, str);
        break;
      }
      case 81: { // STRETCHDIBITS
        const box: [number, number, number, number] = [i32(p + 16), i32(p + 20), i32(p + 64), i32(p + 68)];
        await bitmap(o, u32(p + 40), u32(p + 44), u32(p + 48), u32(p + 52), box); break;
      }
      case 77: { // STRETCHBLT
        const box: [number, number, number, number] = [i32(p + 16), i32(p + 20), i32(p + 24), i32(p + 28)];
        if (u32(p + 80)) await bitmap(o, u32(p + 76), u32(p + 80), u32(p + 84), u32(p + 88), box);
        else paint(u32(p + 32), box);
        break;
      }
      case 76: { // BITBLT (no bitmap: a filled box)
        const box: [number, number, number, number] = [i32(p + 16), i32(p + 20), i32(p + 24), i32(p + 28)];
        if (u32(p + 80)) await bitmap(o, u32(p + 76), u32(p + 80), u32(p + 84), u32(p + 88), box);
        else paint(u32(p + 32), box);
        break;
      }
      case 80: { // SETDIBITSTODEVICE
        const box: [number, number, number, number] = [i32(p + 16), i32(p + 20), i32(p + 32), i32(p + 36)];
        await bitmap(o, u32(p + 40), u32(p + 44), u32(p + 48), u32(p + 52), box); break;
      }
    }
    o += size;
  }
  return drawn ? { img: c, w: W, h: H } : null;
}
