"use client";
import { Pics, type Doc } from "./pics";
import { chartText, mathText, smartArtText, symbolChar, symbolText } from "./office";
import { all, at, first, kid, kids, num, rid, type Rel, type Zip } from "./zip";

// Word (.docx), PowerPoint (.pptx) and Excel (.xlsx) files: every word in reading order, with a mark wherever a
// picture sits, plus tables, charts (as numbers), SmartArt (as an outline), equations, speaker notes and footnotes.

// The main part of the package ("word/document.xml", "ppt/presentation.xml" or "xl/workbook.xml").
export function mainPart(z: Zip) {
  for (const r of z.rels("").values()) if (r.type.endsWith("/officeDocument")) return r.target;
  return z.names.find((n) => /^(word\/document|ppt\/presentation|xl\/workbook)\.xml$/i.test(n)) ?? "";
}

// Is `el` inside an element called one of `names`, before reaching `stop`?
function inside(el: Element, names: string[], stop: Element) {
  for (let p = el.parentElement; p && p !== stop; p = p.parentElement) if (names.includes(p.localName)) return true;
  return false;
}

// ---------- Word ----------
export function readDocx(z: Zip, main = mainPart(z)): Doc {
  const doc = z.xml(main);
  const body = first(doc, "body");
  if (!body) throw new Error("This Word file looks damaged. Open it and save it again, then try.");
  const pics = new Pics();
  let rels = z.rels(main);
  const heads = headings(z.xml("word/styles.xml"));
  const lists = numbering(z.xml("word/numbering.xml"));
  const pg = first(body, "pgSz"), pageArea = num(at(pg, "w"), 11906) * num(at(pg, "h"), 16838) * 635 * 635;

  const pic = (id: string | null, alt?: string, share?: number) => {
    const r = id ? rels.get(id) : undefined, data = r ? z.get(r.target) : undefined;
    return data ? pics.add({ data, ext: r!.target.split(".").pop() || "", where: "", alt, share }) : "";
  };
  // Pictures, charts, SmartArt and text boxes inside a drawing, VML shape or embedded object.
  const embedded = (el: Element, alt = "", share?: number) => {
    const bits: string[] = [], seen = new Set<string>();
    const ok = (x: Element) => !inside(x, ["Fallback", "txbxContent"], el);
    for (const b of all(el, "blip").filter(ok)) { const id = at(b, "embed"); if (id && !seen.has(id)) { seen.add(id); bits.push(pic(id, alt, share)); } }
    for (const b of all(el, "imagedata").filter(ok)) { const id = rid(b); if (id && !seen.has(id)) { seen.add(id); bits.push(pic(id, alt || at(b, "title") || "", share)); } }
    for (const c of all(el, "chart").filter(ok)) { const r = rels.get(rid(c) ?? ""); if (r) bits.push(chartText(z, r.target)); }
    for (const c of all(el, "relIds").filter(ok)) { const r = rels.get(rid(c, "dm") ?? ""); if (r) bits.push(smartArtText(z, r.target)); }
    for (const t of all(el, "txbxContent").filter((x) => !inside(x, ["Fallback", "txbxContent"], el))) bits.push(blocks(t).join("\n"));
    return bits.filter(Boolean).map((b) => (b.includes("\n") ? `\n${b}\n` : ` ${b} `)).join("");
  };
  // Floating things (text boxes, pictures placed beside the text) go on their own line after their paragraph.
  let floats: string[] = [];
  const drawing = (d: Element) => {
    const inl = kid(d, "inline"), a = inl ?? kid(d, "anchor") ?? d;
    const ext = kid(a, "extent"), pr = kid(a, "docPr");
    const share = ext ? (num(at(ext, "cx")) * num(at(ext, "cy"))) / pageArea : undefined;
    const s = embedded(a, at(pr, "descr") || at(pr, "title") || "", share);
    if (inl || !s.trim()) return s;
    floats.push(s.trim());
    return "";
  };
  const runKids = (r: Element | null, font: string): string => {
    let s = "";
    for (const c of r ? kids(r) : []) {
      switch (c.localName) {
        case "t": s += symbolText(c.textContent ?? "", font); break;
        case "tab": case "ptab": s += "\t"; break;
        case "br": case "cr": s += "\n"; break;
        case "noBreakHyphen": s += "-"; break;
        case "sym": s += symbolChar(parseInt(at(c, "char") ?? "20", 16), at(c, "font") ?? ""); break;
        case "drawing": s += drawing(c); break;
        case "pict": case "object": s += embedded(c); break;
        case "AlternateContent": { const n = floats.length, a = runKids(kid(c, "Choice"), font); s += a || floats.length > n ? a : runKids(kid(c, "Fallback"), font); break; }
        case "footnoteReference": s += `[^${at(c, "id")}]`; break;
        case "endnoteReference": s += `[^e${at(c, "id")}]`; break;
      }
    }
    return s;
  };
  const run = (r: Element) => {
    const pr = kid(r, "rPr");
    if (kid(pr, "vanish") && at(kid(pr, "vanish"), "val") !== "0") return ""; // hidden text
    const f = kid(pr, "rFonts");
    return runKids(r, at(f, "ascii") ?? at(f, "hAnsi") ?? "");
  };
  const inline = (el: Element | null): string => {
    let s = "";
    for (const c of el ? kids(el) : []) {
      switch (c.localName) {
        case "r": s += run(c); break;
        case "hyperlink": case "ins": case "moveTo": case "smartTag": case "fldSimple": case "customXml": case "bdo": case "dir": case "sdtContent": s += inline(c); break;
        case "sdt": s += inline(kid(c, "sdtContent")); break;
        case "oMath": s += ` ${mathText(c)} `; break;
        case "oMathPara": s += `\n${all(c, "oMath").map(mathText).join("\n")}\n`; break;
        case "AlternateContent": { const n = floats.length, a = inline(kid(c, "Choice")); s += a || floats.length > n ? a : inline(kid(c, "Fallback")); break; }
      }
    }
    return s;
  };
  const para = (p: Element) => {
    const outer = floats;
    floats = [];
    const line = paraLine(p);
    const mine = floats;
    floats = outer;
    return [line, ...mine].filter((s) => s.trim()).join("\n");
  };
  const paraLine = (p: Element) => {
    const pr = kid(p, "pPr");
    const style = at(kid(pr, "pStyle"), "val") ?? "";
    const outline = kid(pr, "outlineLvl");
    const level = heads.get(style) ?? (outline ? num(at(outline, "val")) + 1 : 0);
    const text = inline(p).replace(/[ \t]+\n/g, "\n").trimEnd();
    if (!text.trim()) return "";
    if (level && level < 10) return `${"#".repeat(Math.min(level, 6))} ${text.trim()}`;
    const np = kid(pr, "numPr");
    if (np) {
      const lvl = num(at(kid(np, "ilvl"), "val"));
      const label = lists(at(kid(np, "numId"), "val") ?? "", lvl);
      if (label) return `${"  ".repeat(lvl)}${label} ${text.trim()}`;
    }
    return text;
  };
  const table = (tbl: Element) => kids(tbl, "tr").map((tr) => `| ${kids(tr, "tc").map((tc) => blocks(tc).join(" / ").replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/")).join(" | ")} |`).join("\n");
  function blocks(el: Element): string[] {
    const out: string[] = [];
    for (const c of kids(el)) {
      switch (c.localName) {
        case "p": out.push(para(c)); break;
        case "tbl": out.push(table(c)); break;
        case "sdt": { const sc = kid(c, "sdtContent"); if (sc) out.push(...blocks(sc)); break; }
        case "customXml": case "ins": case "moveTo": out.push(...blocks(c)); break;
        case "AlternateContent": { const b = blocks(kid(c, "Choice") ?? c); out.push(...(b.some(Boolean) ? b : blocks(kid(c, "Fallback") ?? c))); break; }
      }
    }
    return out.filter(Boolean);
  }

  const parts = [blocks(body).join("\n")];
  for (const [file, kind] of [["word/footnotes.xml", "footnote"], ["word/endnotes.xml", "endnote"]] as const) {
    const root = z.xml(file);
    if (!root) continue;
    rels = z.rels(file);
    const notes = kids(root, kind).filter((n) => !at(n, "type") || at(n, "type") === "normal")
      .map((n) => `[^${kind === "endnote" ? "e" : ""}${at(n, "id")}] ${blocks(n).join(" ").trim()}`).filter((s) => s.length > 6);
    if (notes.length) parts.push(`${kind === "footnote" ? "Footnotes" : "Endnotes"}:\n${notes.join("\n")}`);
  }
  const pages = num(first(z.xml("docProps/app.xml"), "Pages")?.textContent);
  return { unit: pages ? "page" : "", count: pages, text: parts.join("\n\n"), raw: pics.list };
}

// Paragraph styles that are headings ("heading 1"... in any language Word saved the name in English).
function headings(root: Element | null) {
  const out = new Map<string, number>();
  for (const s of all(root, "style")) {
    if (at(s, "type") !== "paragraph") continue;
    const id = at(s, "styleId") ?? "", name = (at(kid(s, "name"), "val") ?? "").toLowerCase();
    const m = /^heading\s*(\d)$/.exec(name), ol = first(s, "outlineLvl");
    if (m) out.set(id, +m[1]); else if (name === "title") out.set(id, 1); else if (name === "subtitle") out.set(id, 2);
    else if (ol) out.set(id, num(at(ol, "val")) + 1);
  }
  return out;
}

// Numbered and bulleted lists, counted the way Word shows them ("1.", "a)", "iv.", "•").
function numbering(root: Element | null) {
  type Lvl = { fmt: string; text: string; start: number };
  const abs = new Map<string, Map<number, Lvl>>(), nums = new Map<string, string>(), counts = new Map<string, number[]>();
  for (const a of all(root, "abstractNum")) {
    const lv = new Map<number, Lvl>();
    for (const l of kids(a, "lvl")) lv.set(num(at(l, "ilvl")), { fmt: at(kid(l, "numFmt"), "val") ?? "decimal", text: at(kid(l, "lvlText"), "val") ?? "", start: num(at(kid(l, "start"), "val"), 1) });
    abs.set(at(a, "abstractNumId") ?? "", lv);
  }
  for (const n of all(root, "num")) nums.set(at(n, "numId") ?? "", at(kid(n, "abstractNumId"), "val") ?? "");
  const fmt = (n: number, f: string) => {
    const roman = (x: number) => [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]].reduce((s, [v, r]) => { while (x >= (v as number)) { s += r; x -= v as number; } return s; }, "");
    const letter = (x: number) => { let s = ""; while (x > 0) { s = String.fromCharCode(97 + ((x - 1) % 26)) + s; x = Math.floor((x - 1) / 26); } return s; };
    switch (f) {
      case "lowerLetter": return letter(n);
      case "upperLetter": return letter(n).toUpperCase();
      case "lowerRoman": return roman(n);
      case "upperRoman": return roman(n).toUpperCase();
      case "decimalZero": return String(n).padStart(2, "0");
      default: return String(n);
    }
  };
  return (numId: string, ilvl: number) => {
    const a = nums.get(numId), lv = a !== undefined ? abs.get(a) : undefined;
    if (!lv || numId === "0") return "";
    const l = lv.get(ilvl) ?? { fmt: "bullet", text: "", start: 1 };
    if (l.fmt === "none") return "";
    if (l.fmt === "bullet") return "•";
    const c = counts.get(a!) ?? [];
    for (let i = 0; i < ilvl; i++) if (c[i] === undefined) c[i] = lv.get(i)?.start ?? 1;
    c[ilvl] = c[ilvl] === undefined ? l.start : c[ilvl] + 1;
    c.length = ilvl + 1;
    counts.set(a!, c);
    return (l.text || `%${ilvl + 1}.`).replace(/%(\d)/g, (_, k: string) => fmt(c[+k - 1] ?? 1, lv.get(+k - 1)?.fmt ?? "decimal"));
  };
}

// ---------- PowerPoint ----------
type Item = { x: number; y: number; title: boolean; text: string };
export function readPptx(z: Zip, main = mainPart(z)): Doc {
  const root = z.xml(main);
  if (!root) throw new Error("This PowerPoint file looks damaged. Open it and save it again, then try.");
  const prels = z.rels(main);
  const sz = first(root, "sldSz"), W = num(at(sz, "cx"), 9144000), H = num(at(sz, "cy"), 6858000);
  const slides = all(first(root, "sldIdLst"), "sldId").map((s) => prels.get(rid(s) ?? "")?.target).filter((p): p is string => !!p);
  const pics = new Pics(), out: string[] = [];

  slides.forEach((path, k) => {
    const s = z.xml(path);
    if (!s) return;
    const rels = z.rels(path), where = `slide ${k + 1}`, items: Item[] = [];
    const pic = (id: string | null, alt: string, share?: number) => {
      const r = id ? rels.get(id) : undefined, data = r ? z.get(r.target) : undefined;
      return data ? pics.add({ data, ext: r!.target.split(".").pop() || "", where, alt, share }) : "";
    };
    walk(first(s, "spTree"), items, rels, pic, null);
    const titles = items.filter((i) => i.title), rest = items.filter((i) => !i.title);
    const band = H / 40;
    rest.sort((a, b) => Math.round(a.y / band) - Math.round(b.y / band) || a.x - b.x);
    const lines = [...titles, ...rest].map((i) => i.text).filter((t) => t.trim());
    const notesRel = [...rels.values()].find((r) => r.type.endsWith("/notesSlide"));
    const notesRoot = notesRel ? z.xml(notesRel.target) : null;
    const notes = notesRoot ? all(notesRoot, "sp").filter((sp) => at(first(sp, "ph"), "type") === "body").map((sp) => txBody(kid(sp, "txBody"), false)).join("\n").trim() : "";
    const title = titles.map((t) => t.text.replace(/\s+/g, " ").trim()).join(" ").slice(0, 120);
    out.push(`--- Slide ${k + 1}${at(s, "show") === "0" ? " (hidden)" : ""}${title ? `: ${title}` : ""} ---\n${(title ? lines.slice(titles.length) : lines).join("\n")}${notes ? `\nSpeaker notes: ${notes}` : ""}`.trimEnd());
  });
  return { unit: "slide", count: slides.length, text: out.join("\n\n"), raw: pics.list, units: slides.length };

  function walk(tree: Element | null, items: Item[], rels: Map<string, Rel>, pic: (id: string | null, alt: string, share?: number) => string, pos: { x: number; y: number } | null) {
    for (const c of tree ? kids(tree) : []) {
      const xf = kid(kid(c, "spPr") ?? kid(c, "grpSpPr"), "xfrm") ?? kid(c, "xfrm");
      const off = kid(xf, "off"), ext = kid(xf, "ext");
      const x = pos?.x ?? num(at(off, "x")), y = pos?.y ?? num(at(off, "y"));
      const share = ext ? (num(at(ext, "cx")) * num(at(ext, "cy"))) / (W * H) : undefined;
      const add = (text: string, title = false) => { if (text.trim()) items.push({ x, y, title, text }); };
      switch (c.localName) {
        case "sp": {
          const ph = first(kid(c, "nvSpPr"), "ph"), type = ph ? at(ph, "type") ?? "body" : "";
          if (["sldNum", "dt", "ftr", "hdr"].includes(type)) break;
          const title = type === "title" || type === "ctrTitle";
          const fill = first(kid(c, "spPr"), "blip");
          add([txBody(kid(c, "txBody"), !!ph && !title && type !== "subTitle"), fill ? pic(at(fill, "embed"), "", share) : ""].filter(Boolean).join("\n"), title);
          break;
        }
        case "pic": add(pic(at(first(c, "blip"), "embed"), at(first(c, "cNvPr"), "descr") ?? "", share)); break;
        case "graphicFrame": {
          const gd = first(c, "graphicData"), uri = at(gd, "uri") ?? "";
          if (uri.endsWith("/table")) add(kids(first(gd, "tbl"), "tr").map((tr) => `| ${kids(tr, "tc").map((tc) => txBody(kid(tc, "txBody"), false).replace(/\s*\n\s*/g, " / ")).join(" | ")} |`).join("\n"));
          else if (uri.endsWith("/chart")) { const r = rels.get(rid(first(gd, "chart")) ?? ""); if (r) add(chartText(z, r.target)); }
          else if (uri.endsWith("/diagram")) { const r = rels.get(rid(first(gd, "relIds"), "dm") ?? ""); if (r) add(smartArtText(z, r.target)); }
          else { const b = all(gd, "blip").find((e) => !inside(e, ["Fallback"], gd)) ?? first(gd, "blip"); if (b) add(pic(at(b, "embed"), "", share)); } // an embedded object's picture
          break;
        }
        case "grpSp": walk(c, items, rels, pic, pos ?? { x, y }); break;
        case "AlternateContent": {
          const n = items.length;
          walk(kid(c, "Choice"), items, rels, pic, pos);
          if (items.length === n) walk(kid(c, "Fallback"), items, rels, pic, pos);
          break;
        }
      }
    }
  }
}

// The text of a PowerPoint text box, with bullets and levels.
function txBody(tb: Element | null, bulleted: boolean) {
  const lines: string[] = [];
  let auto = 0;
  for (const p of tb ? kids(tb, "p") : []) {
    const pr = kid(p, "pPr"), lvl = num(at(pr, "lvl"));
    let s = "";
    for (const c of kids(p)) {
      if (c.localName === "r" || c.localName === "fld") {
        const rp = kid(c, "rPr"), font = at(kid(rp, "sym"), "typeface") ?? at(kid(rp, "latin"), "typeface") ?? "";
        s += symbolText(kid(c, "t")?.textContent ?? "", font);
      } else if (c.localName === "br") s += "\n";
      else if (c.localName === "AlternateContent") s += all(kid(c, "Choice"), "oMath").map(mathText).join(" ");
    }
    if (!s.trim()) continue;
    const bu = kid(pr, "buNone") ? "" : kid(pr, "buAutoNum") ? `${++auto}.` : kid(pr, "buChar") || bulleted ? "•" : "";
    lines.push(`${"  ".repeat(lvl)}${bu ? `${bu} ` : ""}${s.trim()}`);
  }
  return lines.join("\n");
}

// ---------- Excel ----------
const MAX_SHEET_TEXT = 300_000;
export function readXlsx(z: Zip, main = mainPart(z)): Doc {
  const wb = z.xml(main);
  if (!wb) throw new Error("This Excel file looks damaged. Open it and save it again, then try.");
  const wrels = z.rels(main);
  const relOf = (end: string) => [...wrels.values()].find((r) => r.type.endsWith(end))?.target;
  const date1904 = ["1", "true"].includes(at(first(wb, "workbookPr"), "date1904") ?? "");
  const sst = all(z.xml(relOf("/sharedStrings") ?? "xl/sharedStrings.xml"), "si").map((si) =>
    all(si, "t").filter((t) => !inside(t, ["rPh"], si)).map((t) => t.textContent ?? "").join(""));
  const styles = z.xml(relOf("/styles") ?? "xl/styles.xml");
  const custom = new Map(all(styles, "numFmt").map((f) => [num(at(f, "numFmtId")), at(f, "formatCode") ?? ""]));
  const xfFmt = kids(first(styles, "cellXfs") ?? styles ?? document.createElement("x"), "xf").map((x) => num(at(x, "numFmtId")));
  const isDate = (id: number) => (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)
    || /[dmyhs]/i.test((custom.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "").replace(/General/i, ""));
  const isPct = (id: number) => id === 9 || id === 10 || /%/.test((custom.get(id) ?? "").replace(/"[^"]*"/g, ""));

  const pics = new Pics(), out: string[] = [];
  let used = 0;
  const sheets = all(wb, "sheet");
  sheets.forEach((sh, k) => {
    const path = wrels.get(rid(sh) ?? "")?.target;
    const root = path ? z.xml(path) : null;
    if (!root) return;
    const name = at(sh, "name") ?? `Sheet ${k + 1}`;
    const lines: string[] = [];
    let maxCol = 0, skipped = 0;
    const rows = all(first(root, "sheetData"), "row");
    for (const row of rows) {
      if (used > MAX_SHEET_TEXT) { skipped++; continue; }
      const cells: string[] = [];
      let next = 0;
      for (const c of kids(row, "c")) {
        const ref = at(c, "r"), col = ref ? colIndex(ref) : next;
        next = col + 1;
        const t = at(c, "t") ?? "n", v = kid(c, "v")?.textContent ?? "", s = num(at(c, "s"));
        let val = "";
        if (t === "s") val = sst[num(v)] ?? "";
        else if (t === "inlineStr") val = all(kid(c, "is"), "t").map((x) => x.textContent ?? "").join("");
        else if (t === "b") val = v === "1" ? "TRUE" : "FALSE";
        else if (t === "str" || t === "e") val = v;
        else if (v !== "") {
          const n = Number(v), id = xfFmt[s] ?? 0;
          val = !Number.isFinite(n) ? v : isDate(id) ? serialDate(n, date1904) : isPct(id) ? `${+(n * 100).toPrecision(10)}%` : String(+n.toPrecision(12));
        }
        if (val !== "") { cells[col] = val.replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/"); maxCol = Math.max(maxCol, col); }
      }
      if (!cells.length) continue;
      const line = `${at(row, "r") ?? ""}: ${Array.from({ length: cells.length }, (_, i) => cells[i] ?? "").join(" | ")}`;
      used += line.length;
      lines.push(line);
    }
    // Pictures, charts and text boxes placed on the sheet.
    const extra: string[] = [];
    const srels = path ? z.rels(path) : new Map<string, Rel>();
    for (const r of srels.values()) {
      if (!r.type.endsWith("/drawing")) continue;
      const d = z.xml(r.target), drels = z.rels(r.target);
      for (const a of d ? kids(d) : []) {
        const from = kid(a, "from"), near = from ? `${colName(num(kid(from, "col")?.textContent))}${num(kid(from, "row")?.textContent) + 1}` : "";
        const where = `sheet "${name}"${near ? ` near ${near}` : ""}`;
        for (const b of all(a, "blip")) {
          const rr = drels.get(at(b, "embed") ?? ""), data = rr ? z.get(rr.target) : undefined;
          if (data) extra.push(`${pics.add({ data, ext: rr!.target.split(".").pop() || "", where, alt: at(first(a, "cNvPr"), "descr") ?? "" })} (${near ? `near ${near}` : "on the sheet"})`);
        }
        for (const ch of all(a, "chart")) { const rr = drels.get(rid(ch) ?? ""); if (rr) extra.push(chartText(z, rr.target)); }
        for (const sp of all(a, "sp")) { const t = txBody(kid(sp, "txBody"), false); if (t) extra.push(`[Text box${near ? ` near ${near}` : ""}] ${t}`); }
      }
    }
    if (!lines.length && !extra.length) return;
    const head = maxCol ? `Columns: ${Array.from({ length: Math.min(maxCol + 1, 60) }, (_, i) => colName(i)).join(" | ")}` : "";
    out.push([`--- Sheet ${k + 1}: ${name}${at(sh, "state") && at(sh, "state") !== "visible" ? " (hidden)" : ""} ---`, head, ...lines, ...extra,
      skipped ? `[Kiki stopped reading here: ${skipped} more rows in this sheet. The file is too big to read in full.]` : ""].filter(Boolean).join("\n"));
  });
  return { unit: "sheet", count: sheets.length, text: out.join("\n\n"), raw: pics.list };
}

export const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, "").toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
export const colName = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
// An Excel date (days since 1900, or 1904 on old Macs) as 2026-10-23, with the time when it has one.
export function serialDate(n: number, date1904 = false) {
  const d = new Date(Math.round((n - (date1904 ? -1462 : 25569)) * 86400000));
  if (Number.isNaN(d.getTime())) return String(n);
  const iso = d.toISOString();
  return n % 1 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}
