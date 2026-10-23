"use client";
import { unzipSync, strFromU8 } from "fflate";

// Word, PowerPoint and Excel files (and OpenDocument ones) are zip files of XML parts plus their pictures.
export type Rel = { target: string; type: string };
export type Zip = {
  names: string[];
  get(path: string): Uint8Array | undefined;
  xml(path: string): Element | null;
  rels(part: string): Map<string, Rel>;
};

export function openZip(buf: Uint8Array): Zip {
  let total = 0;
  // Videos, sound, fonts and embedded files (a chart's spreadsheet: its numbers are in the chart itself) aren't
  // needed, so they aren't unpacked; and absurd sizes (a broken or booby-trapped file) stop it before the phone
  // runs out of memory.
  const skip = /\.(mp4|m4v|mov|wmv|avi|mpe?g|mkv|webm|3gp|mp3|wav|wma|m4a|aac|ogg|flac|mid|ttf|otf|odttf|fntdata)$|(^|\/)embeddings\//i;
  const files = unzipSync(buf, { filter: (f) => !skip.test(f.name) && f.originalSize < 200e6 && (total += f.originalSize) < 600e6 });
  const lower = new Map(Object.keys(files).map((k) => [k.toLowerCase(), k]));
  const get = (p: string) => files[p] ?? files[lower.get(p.toLowerCase()) ?? ""];
  const parsed = new Map<string, Element | null>();
  const xml = (path: string) => {
    if (!parsed.has(path)) {
      const b = get(path);
      let el: Element | null = null;
      if (b) {
        const d = new DOMParser().parseFromString(strFromU8(b), "application/xml");
        el = d.getElementsByTagName("parsererror").length ? null : d.documentElement;
      }
      parsed.set(path, el);
    }
    return parsed.get(path) ?? null;
  };
  return {
    names: Object.keys(files),
    get,
    xml,
    rels(part) {
      const i = part.lastIndexOf("/"), dir = part.slice(0, i + 1);
      const out = new Map<string, Rel>();
      const root = xml(`${dir}_rels/${part.slice(i + 1)}.rels`);
      for (const r of root ? kids(root, "Relationship") : []) {
        if (r.getAttribute("TargetMode") === "External") continue;
        const t = r.getAttribute("Target") || "";
        out.set(r.getAttribute("Id") || "", { target: resolve(dir, t), type: r.getAttribute("Type") || "" });
      }
      return out;
    },
  };
}

// "ppt/slides/" + "../media/image1.png" -> "ppt/media/image1.png"
export function resolve(dir: string, target: string) {
  const parts = (target.startsWith("/") ? target.slice(1) : dir + target).split("/");
  const out: string[] = [];
  for (const p of parts) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
  return out.join("/");
}

// XML helpers that ignore namespace prefixes (files from different apps use different ones).
export const kids = (el: Element, name?: string) => Array.from(el.children).filter((c) => !name || c.localName === name);
export const kid = (el: Element | null | undefined, name: string) => (el ? kids(el, name)[0] ?? null : null);
export const all = (el: Element | null | undefined, name: string) => (el ? Array.from(el.getElementsByTagNameNS("*", name)) : []);
export const first = (el: Element | null | undefined, name: string) => all(el, name)[0] ?? null;
export function at(el: Element | null | undefined, name: string) {
  if (!el) return null;
  for (const a of Array.from(el.attributes)) if (a.localName === name) return a.value;
  return null;
}
export const num = (v: string | null | undefined, d = 0) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
// A relationship id (r:id, r:embed, r:dm...). Some elements also have a plain "id", so the namespaced one wins.
export function rid(el: Element | null | undefined, name = "id") {
  if (!el) return null;
  for (const a of Array.from(el.attributes)) if (a.localName === name && a.namespaceURI && /relationships$/.test(a.namespaceURI)) return a.value;
  return at(el, name);
}
