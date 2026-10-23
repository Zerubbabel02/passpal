"use client";
import { Pics, type Doc } from "./pics";
import { all, at, first, kid, kids, num, type Zip } from "./zip";
import { colName } from "./ooxml";

// OpenDocument files (LibreOffice, WPS and other free office apps): text documents (.odt), slides (.odp) and
// spreadsheets (.ods). Same idea as the Word/PowerPoint/Excel readers: words in order, a mark for each picture,
// tables, charts (as their numbers) and formulas.
export function readOdf(z: Zip): Doc {
  const type = new TextDecoder().decode(z.get("mimetype") ?? new Uint8Array());
  const root = z.xml("content.xml");
  const body = first(root, "body");
  if (!body) throw new Error("This file looks damaged. Open it and save it again, then try.");
  const pics = new Pics();
  let where = "";

  const picture = (href: string, alt = "") => {
    const path = href.replace(/^\.\//, "");
    const data = z.get(path);
    return data ? pics.add({ data, ext: path.split(".").pop() || "", where, alt }) : "";
  };
  // A frame holds a picture, a text box, a table or an embedded chart/formula.
  const frame = (f: Element): string => {
    const bits: string[] = [];
    const alt = kid(f, "desc")?.textContent || kid(f, "title")?.textContent || "";
    const obj = kid(f, "object");
    if (obj) bits.push(objectText(z, (at(obj, "href") ?? "").replace(/^\.\//, "")));
    else for (const img of kids(f, "image")) { bits.push(picture(at(img, "href") ?? "", alt)); break; } // the first image; the rest are stand-ins
    const tb = kid(f, "text-box");
    if (tb) bits.push(blocks(tb).join("\n"));
    const tbl = kid(f, "table");
    if (tbl) bits.push(table(tbl));
    return bits.filter(Boolean).join("\n");
  };
  const inline = (el: Element): string => {
    let s = "";
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) { s += n.nodeValue ?? ""; continue; }
      if (n.nodeType !== 1) continue;
      const c = n as Element;
      switch (c.localName) {
        case "s": s += " ".repeat(Math.min(num(at(c, "c"), 1), 50)); break;
        case "tab": s += "\t"; break;
        case "line-break": s += "\n"; break;
        case "frame": s += ` ${frame(c)} `; break;
        case "note": s += ` [note: ${blocks(kid(c, "note-body") ?? c).join(" ")}] `; break;
        case "annotation": case "note-citation": case "bookmark": case "bookmark-start": case "bookmark-end": case "soft-page-break": break;
        default: s += inline(c); // span, a, ruby, ...
      }
    }
    return s;
  };
  const list = (l: Element, depth: number): string[] => {
    const out: string[] = [];
    for (const item of kids(l).filter((c) => c.localName === "list-item" || c.localName === "list-header")) {
      for (const c of kids(item)) {
        if (c.localName === "list") out.push(...list(c, depth + 1));
        else { const t = blocks(c, true).join(" ").trim(); if (t) out.push(`${"  ".repeat(depth)}• ${t}`); }
      }
    }
    return out;
  };
  const table = (t: Element) => {
    const rows: string[] = [];
    for (const r of all(t, "table-row")) {
      const cells = kids(r).filter((c) => c.localName === "table-cell" || c.localName === "covered-table-cell")
        .map((c) => blocks(c).join(" / ").replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/"));
      if (cells.some((c) => c.trim())) rows.push(`| ${cells.join(" | ")} |`);
    }
    return rows.join("\n");
  };
  function blocks(el: Element, wrap = false): string[] {
    const out: string[] = [];
    for (const c of wrap ? [el] : kids(el)) {
      switch (c.localName) {
        case "h": { const t = inline(c).trim(); if (t) out.push(`${"#".repeat(Math.min(num(at(c, "outline-level"), 1), 6))} ${t}`); break; }
        case "p": { const t = inline(c).trimEnd(); if (t.trim()) out.push(t); break; }
        case "list": out.push(...list(c, 0)); break;
        case "table": out.push(table(c)); break;
        case "frame": out.push(frame(c)); break;
        case "section": case "index-body": case "text-content": case "g": out.push(...blocks(c)); break;
        case "custom-shape": case "rect": case "ellipse": out.push(...blocks(c)); break;
      }
    }
    return out.filter((s) => s.trim());
  }

  const out: string[] = [];
  let unit: Doc["unit"] = "", count = 0;
  if (type.includes("presentation") || first(body, "presentation")) {
    const pages = all(first(body, "presentation"), "page");
    unit = "slide"; count = pages.length;
    pages.forEach((pg, k) => {
      where = `slide ${k + 1}`;
      const parts: string[] = [];
      let notes = "";
      for (const c of kids(pg)) {
        if (c.localName === "notes") notes = all(c, "frame").map((f) => blocks(kid(f, "text-box") ?? f).join("\n")).join("\n").trim();
        else if (c.localName === "frame") parts.push(frame(c));
        else parts.push(...blocks(c, true));
      }
      out.push(`--- Slide ${k + 1}${at(pg, "name") ? `: ${at(pg, "name")}` : ""} ---\n${parts.filter((p) => p.trim()).join("\n")}${notes ? `\nSpeaker notes: ${notes}` : ""}`);
    });
    return { unit, count, text: out.join("\n\n"), raw: pics.list, units: count };
  }
  if (type.includes("spreadsheet") || first(body, "spreadsheet")) {
    const sheets = kids(first(body, "spreadsheet") ?? body, "table");
    unit = "sheet"; count = sheets.length;
    sheets.forEach((t, k) => {
      const name = at(t, "name") ?? `Sheet ${k + 1}`;
      where = `sheet "${name}"`;
      const lines: string[] = [], extra: string[] = [];
      let r = 0, cols = 0;
      for (const row of all(t, "table-row")) {
        const rep = num(at(row, "number-rows-repeated"), 1);
        const cells: string[] = [];
        for (const c of kids(row).filter((x) => x.localName === "table-cell" || x.localName === "covered-table-cell")) {
          const v = cellValue(c), n = num(at(c, "number-columns-repeated"), 1);
          for (const f of kids(c, "frame")) extra.push(frame(f));
          for (let i = 0; i < (v ? Math.min(n, 100) : n > 100 ? 0 : n); i++) cells.push(v);
        }
        while (cells.length && !cells[cells.length - 1]) cells.pop();
        if (!cells.length) { r += rep; continue; } // empty rows (a sheet often ends with a million of them)
        cols = Math.max(cols, cells.length);
        for (let i = 0; i < Math.min(rep, 1000); i++) lines.push(`${++r}: ${cells.join(" | ")}`);
        r += Math.max(0, rep - 1000);
      }
      for (const f of all(first(t, "shapes"), "frame")) extra.push(frame(f));
      if (lines.length || extra.length) out.push([`--- Sheet ${k + 1}: ${name} ---`, `Columns: ${Array.from({ length: Math.min(cols, 60) }, (_, i) => colName(i)).join(" | ")}`, ...lines, ...extra].join("\n"));
    });
    return { unit, count, text: out.join("\n\n"), raw: pics.list };
  }
  const text = blocks(first(body, "text") ?? body).join("\n");
  count = num(at(first(z.xml("meta.xml"), "document-statistic"), "page-count"));
  return { unit: count ? "page" : "", count, text, raw: pics.list };

  function cellValue(c: Element) {
    const t = at(c, "value-type");
    if (t === "date") return (at(c, "date-value") ?? "").replace("T", " ").replace(/:00(\.0+)?$/, "");
    if (t === "boolean") return at(c, "boolean-value") === "true" ? "TRUE" : "FALSE";
    if (t === "percentage") return `${+(num(at(c, "value")) * 100).toPrecision(10)}%`;
    const shown = kids(c, "p").map((p) => inline(p)).join(" / ").trim();
    return (shown || at(c, "value") || "").replace(/\|/g, "/");
  }
}

// An embedded object: a chart (read as its data table) or a formula.
function objectText(z: Zip, dir: string): string {
  const root = z.xml(`${dir}/content.xml`);
  if (!root) return "";
  const chart = first(root, "chart");
  if (chart) {
    const title = first(chart, "title")?.textContent?.trim() ?? "";
    const rows = all(first(chart, "table"), "table-row").map((r) => kids(r, "table-cell").map((c) => c.textContent?.trim() ?? "").join(" | "));
    return `[Chart${title ? `: ${title}` : ""} (${at(chart, "class")?.replace("chart:", "") ?? "chart"}). Data: ${rows.join("; ")}]`;
  }
  const math = first(root, "math");
  if (math) { const ann = first(math, "annotation")?.textContent?.trim(); return `[Formula: ${ann || math.textContent?.replace(/\s+/g, " ").trim()}]`; }
  return "";
}
