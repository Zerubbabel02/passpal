"use client";
import { Pics, type Doc } from "./pics";
import { blipAt, carve, i32, u16, u32, type Cfb } from "./cfb";
import { colName, serialDate } from "./ooxml";

// Office 97-2003 files: Word (.doc), PowerPoint (.ppt) and Excel (.xls).
const LOCKED = "This file is locked with a password. Open it, remove the password (or save an unlocked copy), then try again.";
const latin1 = new TextDecoder("latin1"), cp1252 = new TextDecoder("windows-1252"), utf16 = new TextDecoder("utf-16le");

// ---------- Word 97-2003 ----------
export function readDoc(c: Cfb): Doc {
  const wd = c.get("WordDocument");
  if (!wd) throw new Error("This doesn't look like a Word file. Open it and save it as .docx, then try again.");
  if (u16(wd, 0) !== 0xa5ec) throw new Error("This is a very old Word file (Word 95 or earlier). Open it and save it as .docx, then try again.");
  const flags = u16(wd, 0x0a);
  if (flags & 0x0100) throw new Error(LOCKED);
  const table = c.get(flags & 0x0200 ? "1Table" : "0Table");
  if (!table) throw new Error("This Word file looks damaged. Open it and save it as .docx, then try again.");
  let p = 32;
  const csw = u16(wd, p); p += 2 + csw * 2;
  const cslw = u16(wd, p); p += 2;
  const lw = p; p += cslw * 4;
  p += 2; // cbRgFcLcb
  const ccpText = u32(wd, lw + 12), ccpFtn = u32(wd, lw + 16);
  const fcClx = u32(wd, p + 66 * 4), lcbClx = u32(wd, p + 67 * 4);

  // The piece table says where each run of characters lives (8-bit or 16-bit) inside the WordDocument stream.
  let q = fcClx;
  while (q < fcClx + lcbClx && table[q] === 0x01) q += 3 + u16(table, q + 1);
  let all = "";
  if (table[q] === 0x02) {
    const lcb = u32(table, q + 1), n = (lcb - 4) / 12, cps = q + 5, pcds = cps + (n + 1) * 4;
    for (let i = 0; i < n; i++) {
      const start = u32(table, cps + i * 4), stop = u32(table, cps + (i + 1) * 4), raw = u32(table, pcds + i * 8 + 2);
      const len = stop - start, fc = raw & 0x3fffffff;
      all += raw & 0x40000000 ? cp1252.decode(wd.subarray(fc / 2, fc / 2 + len)) : utf16.decode(wd.subarray(fc, fc + len * 2));
    }
  } else {
    all = cp1252.decode(wd.subarray(u32(wd, 0x18), u32(wd, 0x1c))); // very simple files: one run of text
  }
  const main = all.slice(0, ccpText), notes = ccpFtn ? all.slice(ccpText, ccpText + ccpFtn) : "";

  // Pictures: the ones in the text ("inline", in the Data stream) and floating ones (drawings).
  const pics = new Pics();
  const inlinePics = carve(c.get("Data") ?? new Uint8Array());
  const floatPics = [...carve(wd), ...carve(table)];
  let ni = 0, nf = 0;
  const take = (list: { data: Uint8Array; ext: string }[], k: number) => (list[k] ? pics.add({ data: list[k].data, ext: list[k].ext, where: "" }) : "");
  const clean = (t: string) => {
    let s = "", depth = 0, inCode = false;
    const code: boolean[] = [];
    for (const ch of t) {
      const k = ch.charCodeAt(0);
      if (k === 0x13) { code.push(inCode); depth++; inCode = true; continue; } // a field starts: its code is hidden
      if (k === 0x14) { inCode = false; continue; } // the field's result follows
      if (k === 0x15) { depth = Math.max(0, depth - 1); inCode = code.pop() ?? false; continue; }
      if (inCode) continue;
      if (k === 0x0d || k === 0x0b || k === 0x0c || k === 0x0e) s += "\n";
      else if (k === 0x07) s += " | ";
      else if (k === 0x01) s += ` ${take(inlinePics, ni++)} `;
      else if (k === 0x08) s += ` ${take(floatPics, nf++)} `;
      else if (k === 0x1e) s += "-";
      else if (k === 0x09) s += "\t";
      else if (k >= 0x20 || k === 0x0a) s += ch;
    }
    return s.replace(/ \|  \| /g, " |\n").replace(/[ \t]*\|[ \t]*\n/g, " |\n");
  };
  let text = clean(main);
  const fn = clean(notes).trim(); // footnotes can hold pictures too
  if (fn) text += `\n\nFootnotes:\n${fn}`;
  for (let k = ni; k < inlinePics.length; k++) text += ` ${take(inlinePics, k)}`;
  for (let k = nf; k < floatPics.length; k++) text += ` ${take(floatPics, k)}`;
  return { unit: "", count: 0, text, raw: pics.list };
}

// ---------- PowerPoint 97-2003 ----------
type Rec = { type: number; inst: number; len: number; body: number; end: number };
const recAt = (b: Uint8Array, o: number): Rec | null => {
  if (o < 0 || o + 8 > b.length) return null;
  const len = u32(b, o + 4);
  return { type: u16(b, o + 2), inst: u16(b, o) >> 4, len, body: o + 8, end: Math.min(b.length, o + 8 + len) };
};
function* children(b: Uint8Array, r: Rec) { for (let o = r.body; o + 8 <= r.end;) { const c = recAt(b, o)!; yield c; o = c.end > o ? c.end : r.end; } }
const isContainer = (b: Uint8Array, o: number) => (u16(b, o) & 0xf) === 0xf;

export function readPpt(c: Cfb): Doc {
  const ps = c.get("PowerPoint Document");
  if (!ps) throw new Error(c.get("EncryptedPackage") ? LOCKED : "This doesn't look like a PowerPoint file. Open it and save it as .pptx, then try again.");
  const pictures = c.get("Pictures") ?? new Uint8Array();
  const text = (r: Rec) => (r.type === 0x0fa0 ? utf16.decode(ps.subarray(r.body, r.end)) : latin1.decode(ps.subarray(r.body, r.end))).replace(/[\r\v]/g, "\n");
  const isText = (r: Rec) => r.type === 0x0fa0 || r.type === 0x0fa8;

  // Where every slide lives: the persist directory, newest edit first.
  const persist = new Map<number, number>();
  let docRef = 0;
  const cu = c.get("Current User");
  let edit = cu ? u32(cu, 16) : -1;
  for (let guard = 0; guard < 200 && edit >= 0; guard++) {
    const ue = recAt(ps, edit);
    if (!ue || ue.type !== 0x0ff5) break;
    if (!docRef) docRef = u32(ps, ue.body + 16);
    const pd = recAt(ps, u32(ps, ue.body + 12));
    if (pd && pd.type === 0x1772) {
      for (let o = pd.body; o + 4 <= pd.end;) {
        const v = u32(ps, o), id = v & 0xfffff, n = v >>> 20;
        o += 4;
        for (let k = 0; k < n && o + 4 <= pd.end; k++, o += 4) if (!persist.has(id + k)) persist.set(id + k, u32(ps, o));
      }
    }
    const last = u32(ps, ue.body + 8);
    if (!last || last === edit) break;
    edit = last;
  }
  const docRec = recAt(ps, persist.get(docRef) ?? -1);
  if (!docRec || docRec.type !== 0x03e8) return crudePpt(ps, pictures);

  // The picture store: picture number (1, 2, 3...) -> where it is in the Pictures stream.
  const store: number[] = [];
  type Slide = { ref: number; id: number; texts: { type: number; s: string }[] };
  const slides: Slide[] = [], notes = new Map<number, number>();
  for (const ch of children(ps, docRec)) {
    if (ch.type === 0x040b) {
      const dgg = [...children(ps, ch)].find((x) => x.type === 0xf000);
      const bs = dgg ? [...children(ps, dgg)].find((x) => x.type === 0xf001) : undefined;
      if (bs) for (const f of children(ps, bs)) store.push(f.type === 0xf007 ? u32(ps, f.body + 28) : -1);
    }
    if (ch.type === 0x0ff0 && (ch.inst === 0 || ch.inst === 2)) {
      let cur: Slide | null = null, head = 1;
      for (const a of children(ps, ch)) {
        if (a.type === 0x03f3) {
          if (ch.inst === 2) { notes.set(u32(ps, a.body + 12), u32(ps, a.body)); continue; }
          cur = { ref: u32(ps, a.body), id: u32(ps, a.body + 12), texts: [] }; slides.push(cur);
        } else if (a.type === 0x0f9f) head = u32(ps, a.body);
        else if (cur && isText(a)) cur.texts.push({ type: head, s: text(a) });
      }
    }
  }
  const pics = new Pics(), out: string[] = [];
  const picAt = (n: number, where: string) => {
    const off = store[n - 1];
    const b = off >= 0 ? blipAt(pictures, off) : null;
    return b ? pics.add({ data: b.data, ext: b.ext, where }) : "";
  };
  // Text boxes, pictures (by picture number) and the notes link inside a slide's drawing.
  const scan = (r: Rec, into: { texts: string[]; pibs: number[]; notesId: number }) => {
    for (const ch of children(ps, r)) {
      if (ch.type === 0x03ef) into.notesId = u32(ps, ch.body + 16);
      else if (ch.type === 0xf00b) { // shape properties: 0x0104 is the picture number
        const n = ch.inst;
        for (let k = 0; k < n; k++) { const op = u16(ps, ch.body + k * 6); if ((op & 0x3fff) === 0x0104) into.pibs.push(u32(ps, ch.body + k * 6 + 2)); }
      } else if (isText(ch)) into.texts.push(text(ch));
      else if (isContainer(ps, ch.body - 8)) scan(ch, into);
    }
  };
  slides.forEach((sl, k) => {
    const where = `slide ${k + 1}`;
    const rec = recAt(ps, persist.get(sl.ref) ?? -1);
    const own = { texts: [] as string[], pibs: [] as number[], notesId: 0 };
    if (rec && rec.type === 0x03ee) scan(rec, own);
    const title = sl.texts.filter((t) => t.type === 0 || t.type === 6).map((t) => t.s.replace(/\s*\n\s*/g, " - ").trim()).join(" ");
    const body = sl.texts.filter((t) => t.type !== 0 && t.type !== 6).flatMap((t) => t.s.split("\n").filter((l) => l.trim()).map((l) => `• ${l.trim()}`));
    // A slide's own text boxes, without its slide-number box.
    const boxes = own.texts.map((t) => t.trim()).filter((t) => t && !/^(\d+|\*|‹#›)$/.test(t) && !sl.texts.some((x) => x.s.trim() === t));
    const lines = [...body, ...boxes, ...own.pibs.map((n) => picAt(n, where))];
    let note = "";
    const nref = notes.get(own.notesId);
    const nrec = nref !== undefined ? recAt(ps, persist.get(nref) ?? -1) : null;
    if (nrec) { const n = { texts: [] as string[], pibs: [] as number[], notesId: 0 }; scan(nrec, n); note = n.texts.map((t) => t.trim()).filter((t) => t && !/^\d+$/.test(t)).join("\n"); }
    out.push(`--- Slide ${k + 1}${title ? `: ${title}` : ""} ---\n${lines.filter(Boolean).join("\n")}${note ? `\nSpeaker notes: ${note}` : ""}`);
  });
  if (!slides.length) return crudePpt(ps, pictures);
  return { unit: "slide", count: slides.length, text: out.join("\n\n"), raw: pics.list, units: slides.length };
}
// If the slide list can't be followed: all the text in order, and every picture.
function crudePpt(ps: Uint8Array, pictures: Uint8Array): Doc {
  const lines: string[] = [];
  for (let o = 0; o + 8 <= ps.length;) {
    const r = recAt(ps, o)!;
    if (isContainer(ps, o)) { o = r.body; continue; }
    if (r.type === 0x0fa0) lines.push(utf16.decode(ps.subarray(r.body, r.end)));
    else if (r.type === 0x0fa8) lines.push(latin1.decode(ps.subarray(r.body, r.end)));
    o = r.end > o ? r.end : o + 8;
  }
  const pics = new Pics();
  const marks = carve(pictures).map((p) => pics.add({ data: p.data, ext: p.ext, where: "" }));
  const text = lines.map((l) => l.replace(/[\r\v]/g, "\n").trim()).filter((l) => l && !/^Click to (edit|add)/i.test(l)).join("\n");
  return { unit: "", count: 0, text: `${text}\n\n${marks.join(" ")}`, raw: pics.list };
}

// ---------- Excel 97-2003 ----------
export function readXls(c: Cfb): Doc {
  const wb = c.get("Workbook");
  if (!wb) throw new Error(c.get("Book") ? "This is a very old Excel file (Excel 95 or earlier). Open it and save it as .xlsx, then try again."
    : c.get("EncryptedPackage") ? LOCKED : "This doesn't look like an Excel file. Open it and save it as .xlsx, then try again.");
  type R = { type: number; o: number; len: number };
  const recs: R[] = [];
  for (let o = 0; o + 4 <= wb.length;) { const len = u16(wb, o + 2); recs.push({ type: u16(wb, o), o: o + 4, len }); o += 4 + len; }
  // A record and the CONTINUE records after it, joined (with where each piece starts).
  const joined = (i: number) => {
    const parts = [recs[i]];
    for (let k = i + 1; recs[k]?.type === 0x003c; k++) parts.push(recs[k]);
    const total = parts.reduce((s, p) => s + p.len, 0), data = new Uint8Array(total), starts: number[] = [];
    let at = 0;
    for (const p of parts) { starts.push(at); data.set(wb.subarray(p.o, p.o + p.len), at); at += p.len; }
    return { data, starts };
  };
  let date1904 = false;
  const sst: string[] = [], formats = new Map<number, string>(), xf: number[] = [];
  const sheets: { name: string; pos: number; type: number; hidden: boolean }[] = [];
  const drawingGroup: Uint8Array[] = [];
  let hasCharts = false;
  const xlStr = (b: Uint8Array, o: number, cch: number, wide: boolean) => (wide ? utf16.decode(b.subarray(o, o + cch * 2)) : latin1.decode(b.subarray(o, o + cch)));
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.type === 0x000a) break; // end of the workbook part
    if (r.type === 0x002f) throw new Error(LOCKED);
    if (r.type === 0x0022) date1904 = u16(wb, r.o) === 1;
    else if (r.type === 0x041e) { const cch = u16(wb, r.o + 2), wide = (wb[r.o + 4] & 1) === 1; formats.set(u16(wb, r.o), xlStr(wb, r.o + 5, cch, wide)); }
    else if (r.type === 0x00e0) xf.push(u16(wb, r.o + 2));
    else if (r.type === 0x0085) { const cch = wb[r.o + 6], wide = (wb[r.o + 7] & 1) === 1; sheets.push({ pos: u32(wb, r.o), hidden: wb[r.o + 4] !== 0, type: wb[r.o + 5], name: xlStr(wb, r.o + 8, cch, wide) }); }
    else if (r.type === 0x00eb) drawingGroup.push(joined(i).data);
    else if (r.type === 0x00fc) {
      const { data, starts } = joined(i);
      const n = u32(data, 4);
      let o = 8;
      for (let k = 0; k < n && o < data.length; k++) {
        const cch = u16(data, o), fl = data[o + 2];
        o += 3;
        const runs = fl & 8 ? u16(data, o) : 0; if (fl & 8) o += 2;
        const ext = fl & 4 ? u32(data, o) : 0; if (fl & 4) o += 4;
        let s = "", wide = (fl & 1) === 1, left = cch;
        while (left > 0 && o < data.length) {
          // Characters can carry on into the next CONTINUE record, which starts with its own "wide" flag.
          const next = starts.find((st) => st > o) ?? data.length;
          const fit = Math.min(left, Math.floor((next - o) / (wide ? 2 : 1)));
          s += xlStr(data, o, fit, wide);
          o += fit * (wide ? 2 : 1); left -= fit;
          if (left > 0) { wide = (data[o] & 1) === 1; o += 1; }
        }
        o += runs * 4 + ext;
        sst.push(s);
      }
    }
  }
  const isDate = (id: number) => (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[dmyhs]/i.test((formats.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "").replace(/General/i, ""));
  const isPct = (id: number) => id === 9 || id === 10 || /%/.test((formats.get(id) ?? "").replace(/"[^"]*"/g, ""));
  const show = (v: number, ixfe: number) => (isDate(xf[ixfe] ?? 0) ? serialDate(v, date1904) : isPct(xf[ixfe] ?? 0) ? `${+(v * 100).toPrecision(10)}%` : String(+v.toPrecision(12)));
  const rk = (x: number) => {
    let v: number;
    if (x & 2) v = x >> 2;
    else { const d = new DataView(new ArrayBuffer(8)); d.setUint32(4, x & 0xfffffffc, true); v = d.getFloat64(0, true); }
    return x & 1 ? v / 100 : v;
  };

  // Pictures: the workbook's picture store, matched to each sheet's drawings by picture number.
  const store = drawingGroup.length ? carveStore(concat(drawingGroup)) : [];
  const pics = new Pics(), out: string[] = [];
  sheets.forEach((sh, k) => {
    if (sh.type === 2) { hasCharts = true; return; }
    if (sh.type !== 0) return;
    const cells = new Map<number, string[]>();
    const set = (rw: number, col: number, v: string) => { if (v === "") return; const row = cells.get(rw) ?? []; row[col] = v.replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/"); cells.set(rw, row); };
    let start = recs.findIndex((r) => r.o - 4 === sh.pos);
    if (start < 0) return;
    let pendingFormula: [number, number] | null = null;
    const drawing: Uint8Array[] = [];
    for (let i = start + 1; i < recs.length; i++) {
      const r = recs[i], o = r.o;
      if (r.type === 0x000a) break;
      if (r.type === 0x0809) { hasCharts = true; let d = 1; while (++i < recs.length && d > 0) { if (recs[i].type === 0x0809) d++; if (recs[i].type === 0x000a) d--; } i--; continue; } // a chart inside the sheet
      switch (r.type) {
        case 0x00fd: set(u16(wb, o), u16(wb, o + 2), sst[u32(wb, o + 6)] ?? ""); break;
        case 0x0204: case 0x00d6: set(u16(wb, o), u16(wb, o + 2), xlStr(wb, o + 9, u16(wb, o + 6), (wb[o + 8] & 1) === 1)); break;
        case 0x0203: set(u16(wb, o), u16(wb, o + 2), show(new DataView(wb.buffer, wb.byteOffset + o + 6, 8).getFloat64(0, true), u16(wb, o + 4))); break;
        case 0x027e: set(u16(wb, o), u16(wb, o + 2), show(rk(i32(wb, o + 6)), u16(wb, o + 4))); break;
        case 0x00bd: { const rw = u16(wb, o), first = u16(wb, o + 2), n = (r.len - 6) / 6; for (let j = 0; j < n; j++) set(rw, first + j, show(rk(i32(wb, o + 4 + j * 6 + 2)), u16(wb, o + 4 + j * 6))); break; }
        case 0x0205: set(u16(wb, o), u16(wb, o + 2), wb[o + 7] ? "#ERROR" : wb[o + 6] ? "TRUE" : "FALSE"); break;
        case 0x0006: {
          const rw = u16(wb, o), col = u16(wb, o + 2);
          if (u16(wb, o + 12) === 0xffff) { const kind = wb[o + 6]; if (kind === 0) pendingFormula = [rw, col]; else if (kind === 1) set(rw, col, wb[o + 8] ? "TRUE" : "FALSE"); }
          else set(rw, col, show(new DataView(wb.buffer, wb.byteOffset + o + 6, 8).getFloat64(0, true), u16(wb, o + 4)));
          break;
        }
        case 0x0207: if (pendingFormula) { set(pendingFormula[0], pendingFormula[1], xlStr(wb, o + 3, u16(wb, o), (wb[o + 2] & 1) === 1)); pendingFormula = null; } break;
        case 0x00ec: drawing.push(wb.subarray(o, o + r.len)); break;
      }
    }
    const rows = [...cells.keys()].sort((a, b) => a - b);
    const maxCol = Math.max(0, ...[...cells.values()].map((r) => r.length - 1));
    const lines = rows.map((rw) => { const r = cells.get(rw)!; return `${rw + 1}: ${Array.from({ length: r.length }, (_, j) => r[j] ?? "").join(" | ")}`; });
    const where = `sheet "${sh.name}"`;
    const pibs = drawing.length ? pibsIn(concat(drawing)) : [];
    const marks = pibs.map((n) => { const p = store[n - 1]; return p ? pics.add({ data: p.data, ext: p.ext, where }) : ""; });
    if (!lines.length && !marks.some(Boolean)) return;
    out.push([`--- Sheet ${k + 1}: ${sh.name}${sh.hidden ? " (hidden)" : ""} ---`, `Columns: ${Array.from({ length: Math.min(maxCol + 1, 60) }, (_, j) => colName(j)).join(" | ")}`, ...lines, marks.join(" ")].filter((l) => l.trim()).join("\n"));
  });
  if (hasCharts) out.push("[This old Excel file has charts Kiki can't read. Save it as .xlsx to include them.]");
  return { unit: "sheet", count: sheets.filter((s) => s.type === 0).length, text: out.join("\n\n"), raw: pics.list };
}

const concat = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
// The picture store inside an Excel drawing group: picture number -> picture.
function carveStore(b: Uint8Array) {
  const out: ({ data: Uint8Array; ext: string } | null)[] = [];
  for (let o = 0; o + 8 <= b.length; o++) {
    if (u16(b, o + 2) !== 0xf007 || (u16(b, o) & 0xf) !== 2) continue;
    const len = u32(b, o + 4), body = o + 8;
    const cbName = b[body + 33], embedded = body + 36 + cbName;
    const p = embedded < body + len ? blipAt(b, embedded) : null;
    out.push(p ? { data: p.data, ext: p.ext } : null);
    o = body + len - 1;
  }
  return out;
}
// Picture numbers used by the shapes in a sheet's drawing.
function pibsIn(b: Uint8Array) {
  const out: number[] = [];
  for (let o = 0; o + 8 <= b.length; o++) {
    if (u16(b, o + 2) !== 0xf00b || (u16(b, o) & 0xf) !== 3) continue;
    const n = u16(b, o) >> 4, body = o + 8;
    for (let k = 0; k < n; k++) { const op = u16(b, body + k * 6); if ((op & 0x3fff) === 0x0104) out.push(u32(b, body + k * 6 + 2)); }
    o = body + u32(b, o + 4) - 1;
  }
  return out;
}
