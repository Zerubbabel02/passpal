"use client";
import { unzlibSync, inflateSync } from "fflate";

// Old Office files (.doc, .ppt, .xls from Office 97-2003) are "compound files": a small file system with named
// streams inside one file. Password-locked new Office files use the same container.
export type Cfb = { get(name: string): Uint8Array | undefined; names: string[] };

export const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
export const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
export const i32 = (b: Uint8Array, o: number) => u32(b, o) | 0;

export function openCfb(b: Uint8Array): Cfb {
  const shift = u16(b, 0x1e), size = 1 << shift, miniSize = 1 << u16(b, 0x20);
  const nSectors = Math.floor((b.length - size) / size);
  const sector = (n: number) => b.subarray((n + 1) * size, (n + 2) * size);
  // The sector allocation table, from the header's list and any extra list sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) { const s = u32(b, 0x4c + i * 4); if (s < 0xfffffffa) fatSectors.push(s); }
  let dif = u32(b, 0x44);
  for (let k = 0; k < u32(b, 0x48) && dif < 0xfffffffa && k < nSectors; k++) {
    const s = sector(dif);
    for (let i = 0; i < size / 4 - 1; i++) { const v = u32(s, i * 4); if (v < 0xfffffffa) fatSectors.push(v); }
    dif = u32(s, size - 4);
  }
  const fat: number[] = [];
  for (const fs of fatSectors) { const s = sector(fs); for (let i = 0; i < size / 4; i++) fat.push(u32(s, i * 4)); }
  const chain = (start: number, table: number[]) => {
    const out: number[] = [];
    for (let s = start; s < 0xfffffffa && out.length <= table.length; s = table[s] ?? 0xfffffffe) out.push(s);
    return out;
  };
  const read = (start: number, len: number) => {
    const parts = chain(start, fat), out = new Uint8Array(parts.length * size);
    parts.forEach((s, i) => out.set(sector(s), i * size));
    return out.subarray(0, len);
  };
  const dir = read(u32(b, 0x30), Infinity);
  type Entry = { name: string; type: number; left: number; right: number; child: number; start: number; size: number };
  const entries: Entry[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = u16(dir, o + 64);
    let name = "";
    for (let i = 0; i < Math.max(0, nl / 2 - 1); i++) name += String.fromCharCode(u16(dir, o + i * 2));
    entries.push({ name, type: dir[o + 66], left: u32(dir, o + 68), right: u32(dir, o + 72), child: u32(dir, o + 76), start: u32(dir, o + 116), size: u32(dir, o + 120) });
  }
  const root = entries[0];
  const miniFat: number[] = [];
  const mf = read(u32(b, 0x3c), u32(b, 0x40) * size);
  for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(u32(mf, i));
  const miniStream = root ? read(root.start, root.size) : new Uint8Array();
  const cutoff = u32(b, 0x38) || 4096;

  const byPath = new Map<string, Entry>();
  const walk = (id: number, prefix: string, depth: number) => {
    const e = entries[id];
    if (!e || id >= 0xfffffffa || depth > 64) return;
    walk(e.left, prefix, depth + 1);
    const path = prefix + e.name;
    if (e.type === 2) byPath.set(path.toLowerCase(), e);
    if (e.type === 1) walk(e.child, `${path}/`, depth + 1);
    walk(e.right, prefix, depth + 1);
  };
  if (root) walk(root.child, "", 0);
  return {
    names: [...byPath.keys()],
    get(name) {
      const e = byPath.get(name.toLowerCase());
      if (!e) return undefined;
      if (e.size >= cutoff) return read(e.start, e.size);
      const parts = chain(e.start, miniFat), out = new Uint8Array(parts.length * miniSize);
      parts.forEach((s, i) => out.set(miniStream.subarray(s * miniSize, (s + 1) * miniSize), i * miniSize));
      return out.subarray(0, e.size);
    },
  };
}

// Office drawing pictures ("BLIPs"): the same records in old Word, PowerPoint and Excel files.
const BLIP_INST: Record<number, number[]> = {
  0xf01a: [0x3d4, 0x3d5], 0xf01b: [0x216, 0x217], 0xf01d: [0x46a, 0x46b, 0x6e2, 0x6e3], 0xf02a: [0x46a, 0x46b, 0x6e2, 0x6e3],
  0xf01e: [0x6e0, 0x6e1], 0xf01f: [0x7a8, 0x7a9], 0xf029: [0x6e4, 0x6e5],
};
const TWO_UIDS = new Set([0x3d5, 0x217, 0x46b, 0x6e3, 0x6e1, 0x7a9, 0x6e5]);
export function blipAt(b: Uint8Array, o: number): { data: Uint8Array; ext: string; end: number } | null {
  if (o + 8 > b.length) return null;
  const vi = u16(b, o), type = u16(b, o + 2), len = u32(b, o + 4), inst = vi >> 4, body = o + 8, end = body + len;
  if ((vi & 0xf) !== 0 || !BLIP_INST[type]?.includes(inst) || len < 34 || end > b.length) return null;
  const p0 = body + 16 + (TWO_UIDS.has(inst) ? 16 : 0);
  if (type === 0xf01a || type === 0xf01b) {
    const cbSize = u32(b, p0), ptx = i32(b, p0 + 20), pty = i32(b, p0 + 24), cbSave = u32(b, p0 + 28), compressed = b[p0 + 32] === 0;
    let data: Uint8Array = b.subarray(p0 + 34, Math.min(end, p0 + 34 + cbSave));
    if (compressed) { try { data = unzlibSync(data); } catch { try { data = inflateSync(data); } catch { return null; } } }
    if (cbSize && data.length > cbSize) data = data.subarray(0, cbSize);
    if (type === 0xf01b && u32(data, 0) !== 0x9ac6cdd7) data = placeable(data, ptx, pty);
    return { data, ext: type === 0xf01a ? "emf" : "wmf", end };
  }
  const data = b.subarray(p0 + 1, end);
  return { data, ext: type === 0xf01e ? "png" : type === 0xf01f ? "dib" : type === 0xf029 ? "tiff" : "jpg", end };
}
// Every picture record found anywhere in a stream, in order.
export function carve(b: Uint8Array) {
  const out: { data: Uint8Array; ext: string; at: number }[] = [];
  for (let o = 0; o + 8 < b.length; o++) {
    if (b[o + 3] !== 0xf0 || b[o + 2] < 0x1a || b[o + 2] > 0x2a) continue;
    const p = blipAt(b, o);
    if (p) { out.push({ data: p.data, ext: p.ext, at: o }); o = p.end - 1; }
  }
  return out;
}
// A WMF stored without its size header gets one (from the size in EMUs Office keeps next to it).
function placeable(wmf: Uint8Array, emuX: number, emuY: number) {
  const inch = 1440, w = Math.max(1, Math.round((emuX / 914400) * inch)), h = Math.max(1, Math.round((emuY / 914400) * inch));
  const head = new Uint8Array(22), v = new DataView(head.buffer);
  v.setUint32(0, 0x9ac6cdd7, true); v.setInt16(10, Math.min(w, 32767), true); v.setInt16(12, Math.min(h, 32767), true); v.setUint16(14, inch, true);
  let x = 0; for (let i = 0; i < 20; i += 2) x ^= v.getUint16(i, true);
  v.setUint16(20, x, true);
  const out = new Uint8Array(22 + wmf.length);
  out.set(head); out.set(wmf, 22);
  return out;
}
