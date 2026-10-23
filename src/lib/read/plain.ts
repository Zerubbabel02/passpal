"use client";
import { Pics, type Doc } from "./pics";
import { symbolChar } from "./office";

// Text files (.txt, .md), tables saved as text (.csv, .tsv) and Rich Text (.rtf, which can carry pictures).

const BOM = String.fromCharCode(0xfeff), NBSP = String.fromCharCode(0xa0);

// Text in whatever encoding the file uses: UTF-8 (most), UTF-16 (marked at the start) or the older Windows one.
export function decodeText(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); }
}

export function readText(b: Uint8Array, csv: boolean): Doc {
  let text = decodeText(b).replace(/\r\n?/g, "\n");
  if (text.startsWith(BOM)) text = text.slice(1);
  if (csv) {
    // Shown as numbered rows, so Kiki can point at them.
    const top = text.split("\n", 1)[0];
    const count = (c: string) => top.split(c).length - 1;
    const sep = count("\t") > count(",") ? "\t" : count(";") > count(",") ? ";" : ",";
    text = parseCsv(text, sep).map((r, i) => `${i + 1}: ${r.map((c) => c.replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/")).join(" | ")}`).join("\n");
  }
  return { unit: "", count: 0, text, raw: [] };
}

function parseCsv(s: string, sep: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && !cell) q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); if (row.some((c) => c.trim())) rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

// RTF: the text (with tables), and its pictures (PNG, JPEG and Windows metafiles).
const SKIP = new Set(["fonttbl", "colortbl", "stylesheet", "info", "listtable", "listoverridetable", "rsidtbl", "generator", "xmlnstbl",
  "themedata", "colorschememapping", "datastore", "latentstyles", "header", "headerl", "headerr", "headerf", "footer", "footerl", "footerr",
  "footerf", "pgdsctbl", "revtbl", "objdata", "nonshppict", "bkmkstart", "bkmkend", "pntext", "pntxtb", "pntxta", "listtext",
  "filetbl", "mmathPr", "factoidname", "userprops", "docvar", "xe", "tc"]);
const WORD: Record<string, string> = {
  par: "\n", line: "\n", sect: "\n", page: "\n", tab: "\t", cell: " | ", row: "\n", nestcell: " | ",
  emdash: "--", endash: "-", bullet: "*", lquote: "'", rquote: "'", ldblquote: '"', rdblquote: '"', emspace: " ", enspace: " ", qmspace: " ",
};
export function readRtf(b: Uint8Array): Doc {
  const s = new TextDecoder("latin1").decode(b);
  const pics = new Pics();
  // Each { } group keeps its own state: skipping (a hidden part), the Unicode fallback length, a picture.
  type St = { skip: boolean; uc: number; star: boolean; pict: null | { kind: string; hex: string[] }; field: string[] | null };
  const stack: St[] = [];
  let st: St = { skip: false, uc: 1, star: false, pict: null, field: null };
  let out = "", cp = "windows-1252", bytes: number[] = [], skipChars = 0, i = 0;
  const flush = () => { if (bytes.length) { out += new TextDecoder(cp).decode(new Uint8Array(bytes)); bytes = []; } };
  const emit = (t: string) => { if (st.skip || st.pict) return; flush(); out += t; };
  while (i < s.length) {
    const ch = s[i];
    if (ch === "{") { flush(); stack.push(st); st = { ...st, star: false }; i++; continue; }
    if (ch === "}") {
      flush();
      const pict = st.pict, skipped = st.skip, field = st.field;
      st = stack.pop() ?? { skip: false, uc: 1, star: false, pict: null, field: null };
      // A field's code is hidden, except a SYMBOL field: a Greek letter or sign typed in the Symbol font.
      if (field && field !== st.field) { const m = /SYMBOL\s+(\d+)\s+\\?f\s+"([^"]+)"/.exec(field.join("")); if (m) emit(symbolChar(+m[1], m[2])); }
      if (pict && !st.pict && !skipped && !st.skip) {
        const hex = pict.hex.join("").replace(/[^0-9a-f]/gi, "");
        const data = new Uint8Array(hex.length >> 1);
        for (let k = 0; k < data.length; k++) data[k] = parseInt(hex.substr(k * 2, 2), 16);
        out += pics.add({ data, ext: pict.kind || "png", where: "" });
      }
      i++; continue;
    }
    if (ch === "\\") {
      const m = /^\\(?:([a-zA-Z]+)(-?\d+)? ?|'([0-9a-fA-F]{2})|([^a-zA-Z]))/.exec(s.slice(i, i + 40));
      if (!m) { i++; continue; }
      i += m[0].length;
      if (m[3] !== undefined) { // \'hh: a character in the file's code page
        if (skipChars > 0) skipChars--;
        else if (st.skip && st.field) st.field.push(String.fromCharCode(parseInt(m[3], 16)));
        else if (!st.skip && !st.pict) bytes.push(parseInt(m[3], 16));
        continue;
      }
      if (m[4] !== undefined) {
        const sym = m[4];
        if (st.field) st.field.push(sym);
        if (sym === "*") st.star = true;
        else if (sym === "~") emit(NBSP);
        else if (sym === "_") emit("-");
        else if (sym === "\n" || sym === "\r") emit("\n");
        else if (sym !== "-") emit(sym);
        continue;
      }
      const word = m[1], arg = m[2] !== undefined ? +m[2] : undefined;
      if (word === "fldinst") { st.star = false; st.skip = true; st.field = []; continue; }
      if (st.star) { st.star = false; if (word !== "shppict") { st.skip = true; continue; } }
      if (st.skip) { if (word === "bin" && arg) i += arg; continue; }
      if (word === "ansicpg" && arg) { cp = `windows-${arg}`; try { new TextDecoder(cp); } catch { cp = "windows-1252"; } continue; }
      if (word === "uc") { st.uc = arg ?? 1; continue; }
      if (word === "u") { emit(String.fromCharCode(((arg ?? 0) + 65536) % 65536)); skipChars = st.uc; continue; }
      if (word === "pict") { st.pict = { kind: "", hex: [] }; continue; }
      if (st.pict) {
        if (word === "pngblip") st.pict.kind = "png"; else if (word === "jpegblip") st.pict.kind = "jpg";
        else if (word === "emfblip") st.pict.kind = "emf"; else if (word === "wmetafile") st.pict.kind = "wmf";
        else if (word === "dibitmap" || word === "wbitmap") st.pict.kind = "dib";
        else if (word === "bin" && arg) { st.pict.hex.push(Array.from(s.slice(i, i + arg), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("")); i += arg; }
        continue;
      }
      if (SKIP.has(word)) { st.skip = true; continue; }
      if (WORD[word]) emit(WORD[word]);
      continue;
    }
    i++;
    if (ch === "\r" || ch === "\n") continue;
    if (st.skip) { if (st.field) st.field.push(ch); continue; }
    if (st.pict) { st.pict.hex.push(ch); continue; }
    if (skipChars > 0) { skipChars--; continue; }
    flush(); out += ch;
  }
  flush();
  return { unit: "", count: 0, text: out.replace(/[ \t]*\|[ \t]*\n/g, " |\n"), raw: pics.list };
}
