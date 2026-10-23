"use client";
import { all, at, first, kid, kids, num, type Zip } from "./zip";

// Pieces Word, PowerPoint and Excel files share: charts (read as their numbers), SmartArt diagrams (read as
// their outline), equations (written out in a line) and Greek letters typed in the Symbol font.

// A chart, with every series and value, so Kiki can read the numbers exactly.
export function chartText(z: Zip, path: string): string {
  const root = z.xml(path);
  const chart = first(root, "chart");
  if (!chart) return "";
  const title = titleOf(kid(chart, "title"));
  const plot = kid(chart, "plotArea");
  const kinds: string[] = [], series: string[] = [];
  for (const ct of plot ? kids(plot) : []) {
    if (!/Chart$/.test(ct.localName)) continue;
    const kind = ct.localName.replace(/(3D)?Chart$/, "").replace(/([A-Z])/g, " $1").toLowerCase();
    if (!kinds.includes(kind)) kinds.push(kind);
    for (const ser of kids(ct, "ser")) {
      const name = values(kid(ser, "tx"))[0] || "";
      const cats = values(kid(ser, "cat") ?? kid(ser, "xVal"));
      const vals = values(kid(ser, "val") ?? kid(ser, "yVal"));
      const pts = vals.slice(0, 300).map((v, i) => `${cats[i] ?? i + 1}: ${v}`);
      series.push(`${name ? `"${name}"` : "Series"} - ${pts.join(", ")}${vals.length > 300 ? ", ..." : ""}`);
    }
  }
  const axes = (plot ? kids(plot) : []).filter((a) => /Ax$/.test(a.localName)).map((a) => titleOf(kid(a, "title"))).filter(Boolean);
  return `[Chart${title ? `: ${title}` : ""}${kinds.length ? ` (${kinds.join(", ")})` : ""}${axes.length ? `. Axes: ${axes.join(" / ")}` : ""}. ${series.join("; ")}]`;
}
function titleOf(t: Element | null) {
  if (!t) return "";
  const fromRef = values(kid(t, "tx"))[0];
  return (fromRef || all(t, "t").map((x) => x.textContent ?? "").join("")).replace(/\s+/g, " ").trim();
}
// The cached values of a chart reference (strRef, numRef, multiLvlStrRef) or literal list.
function values(el: Element | null): string[] {
  if (!el) return [];
  const cache = first(el, "strCache") ?? first(el, "numCache") ?? first(el, "strLit") ?? first(el, "numLit") ?? first(el, "lvl");
  if (!cache) { const v = first(el, "v"); return v ? [v.textContent ?? ""] : []; }
  const out: string[] = [];
  for (const pt of kids(cache, "pt")) out[num(at(pt, "idx"))] = (kid(pt, "v")?.textContent ?? "").trim();
  return Array.from(out, (v) => v ?? "");
}

// A SmartArt diagram as an indented outline of its boxes.
export function smartArtText(z: Zip, path: string): string {
  const root = z.xml(path);
  if (!root) return "";
  const text = new Map<string, string>(), isDoc = new Set<string>();
  for (const pt of all(root, "pt")) {
    const id = at(pt, "modelId") || "", type = at(pt, "type") || "node";
    if (type === "doc") isDoc.add(id);
    if (type !== "node" && type !== "asst" && type !== "doc") continue;
    const t = kid(pt, "t");
    const s = t ? kids(t, "p").map((p) => all(p, "t").map((x) => x.textContent ?? "").join("")).join(" ").replace(/\s+/g, " ").trim() : "";
    text.set(id, s);
  }
  const children = new Map<string, { id: string; ord: number }[]>();
  for (const c of all(root, "cxn")) {
    const type = at(c, "type") || "parOf";
    if (type !== "parOf") continue;
    const src = at(c, "srcId") || "", dest = at(c, "destId") || "";
    if (!text.has(dest)) continue;
    (children.get(src) ?? children.set(src, []).get(src)!).push({ id: dest, ord: num(at(c, "srcOrd")) });
  }
  const lines: string[] = [];
  const walk = (id: string, depth: number, seen: Set<string>) => {
    for (const c of (children.get(id) ?? []).sort((a, b) => a.ord - b.ord)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const s = text.get(c.id) || "";
      if (s) lines.push(`${"  ".repeat(depth)}- ${s}`);
      walk(c.id, s ? depth + 1 : depth, seen);
    }
  };
  for (const d of isDoc) walk(d, 0, new Set());
  if (!lines.length) for (const s of text.values()) if (s) lines.push(`- ${s}`);
  return lines.length ? `[Diagram]\n${lines.join("\n")}` : "";
}

// An equation (Office Math) written out in a line: fractions as (a)/(b), powers as x^(2), roots as √(x).
export function mathText(el: Element): string {
  const parts = (e: Element | null) => (e ? kids(e).filter((c) => !/Pr$/.test(c.localName)).map(mathText).join("") : "");
  const p = (name: string) => parts(kid(el, name));
  const chr = (pr: string, d: string) => at(kid(kid(el, pr), "chr"), "val") ?? d;
  switch (el.localName) {
    case "t": return el.textContent ?? "";
    case "r": return kids(el, "t").map((t) => t.textContent ?? "").join("");
    case "f": return `(${p("num")})/(${p("den")})`;
    case "sSup": return `${p("e")}^(${p("sup")})`;
    case "sSub": return `${p("e")}_(${p("sub")})`;
    case "sSubSup": return `${p("e")}_(${p("sub")})^(${p("sup")})`;
    case "sPre": return `_(${p("sub")})^(${p("sup")})${p("e")}`;
    case "rad": { const d = p("deg"); return d ? `root${d}(${p("e")})` : `√(${p("e")})`; }
    case "nary": { const sub = p("sub"), sup = p("sup"); return `${chr("naryPr", "∫")}${sub ? `_(${sub})` : ""}${sup ? `^(${sup})` : ""} ${p("e")}`; }
    case "d": {
      const pr = kid(el, "dPr");
      const beg = at(kid(pr, "begChr"), "val") ?? "(", end = at(kid(pr, "endChr"), "val") ?? ")", sep = at(kid(pr, "sepChr"), "val") ?? ",";
      return `${beg}${kids(el, "e").map(mathText).join(`${sep} `)}${end}`;
    }
    case "func": return `${p("fName")} ${p("e")}`;
    case "limLow": case "limUpp": return `${p("e")}_(${p("lim")})`;
    case "acc": return `${p("e")}${chr("accPr", String.fromCharCode(0x302))}`;
    case "m": return `[${kids(el, "mr").map((r) => kids(r, "e").map(mathText).join(", ")).join("; ")}]`;
    case "eqArr": return kids(el, "e").map(mathText).join("; ");
    default: return parts(el);
  }
}

// Greek letters and maths signs typed with the Symbol font, and common Wingdings bullets.
const SYMBOL: Record<number, string> = {};
"αβχδεφγηιϕκλμνοπθρστυϖωξψζ".split("").forEach((c, i) => (SYMBOL[0x61 + i] = c));
"ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ".split("").forEach((c, i) => (SYMBOL[0x41 + i] = c));
Object.assign(SYMBOL, {
  0x22: "∀", 0x24: "∃", 0x27: "∋", 0x40: "≅", 0x5e: "⊥", 0xa2: "′", 0xa3: "≤", 0xa5: "∞", 0xab: "↔", 0xac: "←", 0xad: "↑",
  0xae: "→", 0xaf: "↓", 0xb0: "°", 0xb1: "±", 0xb2: "″", 0xb3: "≥", 0xb4: "×", 0xb5: "∝", 0xb6: "∂", 0xb7: "•", 0xb8: "÷",
  0xb9: "≠", 0xba: "≡", 0xbb: "≈", 0xbc: "…", 0xc6: "∅", 0xc7: "∩", 0xc8: "∪", 0xce: "∈", 0xd0: "∠", 0xd1: "∇", 0xd6: "√",
  0xdb: "⇔", 0xde: "⇒", 0xe5: "∑", 0xf2: "∫",
});
export function symbolChar(code: number, font: string) {
  const c = code >= 0xf000 ? code - 0xf000 : code;
  if (/symbol/i.test(font)) return SYMBOL[c] ?? String.fromCharCode(c);
  if (/wingdings|webdings/i.test(font)) return c === 0xfc ? "✓" : c === 0xfb ? "✗" : c === 0xe0 || c === 0xe8 ? "➔" : "•";
  return String.fromCharCode(code);
}
export const symbolText = (s: string, font: string) => (/symbol|wingdings|webdings/i.test(font) ? Array.from(s, (ch) => symbolChar(ch.charCodeAt(0), font)).join("") : s);
