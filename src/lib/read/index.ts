"use client";
import { FMT_NAME, fmtOf, imageMime, type Fmt } from "./kinds";
import { finish, tidy, type Doc, type Pic } from "./pics";

// Reads any file a student picks, on their phone: its words, and its pictures ready for Kiki. Each reader
// loads only when a file of its kind is picked, so the app stays light for the usual PDFs and photos.
export type Got = { fmt: Fmt; type: string; unit: "page" | "slide" | "sheet" | ""; count: number; text: string; pics: Pic[]; scanned?: boolean };
export const MAX_READ = 120 * 1024 * 1024;
const MAX_TEXT = 400_000; // characters kept from one file (about 130,000 of Kiki's tokens)

export class ReadError extends Error {}

export async function readAny(f: File, step?: (s: string) => void): Promise<Got> {
  if (f.size > MAX_READ) throw new ReadError("That file is over 120 MB. Try a smaller one, or split it.");
  // Read it into memory straight away: some phones stop letting a page read a picked file after a while.
  const bytes = new Uint8Array(await f.arrayBuffer().catch(() => { throw new ReadError("Couldn't open that file. Try picking it again."); }));
  const fmt = fmtOf(f.name, f.type, bytes.subarray(0, 8192));
  if (!fmt) throw new ReadError("Kiki can't read this kind of file yet. Try a PDF, Word, PowerPoint, Excel or text file, or a photo.");
  const type = FMT_NAME[fmt];
  step?.("Reading...");
  try {
    if (fmt === "image") {
      const { shrink } = await import("@/components/FilePick");
      const typed = f.type.startsWith("image/") ? f : new File([bytes], f.name, { type: imageMime(bytes) });
      const blob = await shrink(typed, 1600);
      if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type)) throw new ReadError("That photo format isn't supported. Take it again as a normal photo (JPG).");
      const bmp = await createImageBitmap(blob);
      const pic = { blob, w: bmp.width, h: bmp.height, label: "Picture 1 (the photo)" };
      bmp.close();
      return { fmt, type, unit: "", count: 0, text: "[Picture 1]", pics: [pic] };
    }
    if (fmt === "pdf") {
      const { readPdf } = await import("./pdfread");
      const r = await readPdf(bytes, step).catch((e) => {
        if (/password/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`)) throw new ReadError("This PDF is locked with a password. Save an unlocked copy and try again.");
        throw e;
      });
      return { fmt, type, unit: "page", count: r.pages, text: cap(r.text), pics: r.pics, scanned: r.scanned };
    }
    let doc: Doc;
    if (fmt === "rtf" || fmt === "csv" || fmt === "txt") {
      const p = await import("./plain");
      doc = fmt === "rtf" ? p.readRtf(bytes) : p.readText(bytes, fmt === "csv");
    } else if (fmt === "doc" || fmt === "ppt" || fmt === "xls") {
      const { openCfb } = await import("./cfb");
      const c = openCfb(bytes);
      if (c.get("EncryptedPackage")) throw new ReadError("This file is locked with a password. Open it, remove the password (or save an unlocked copy), then try again.");
      const l = await import("./legacy");
      // Trust what's inside over the file's name.
      doc = c.get("PowerPoint Document") ? l.readPpt(c) : c.get("Workbook") || c.get("Book") ? l.readXls(c) : l.readDoc(c);
    } else {
      const { openZip } = await import("./zip");
      const z = openZip(bytes);
      if (z.get("mimetype")) doc = (await import("./odf")).readOdf(z);
      else {
        const o = await import("./ooxml");
        const main = o.mainPart(z);
        if (main.startsWith("ppt/")) doc = o.readPptx(z, main);
        else if (main.startsWith("xl/")) doc = o.readXlsx(z, main);
        else if (main.startsWith("word/")) doc = o.readDocx(z, main);
        else throw new ReadError("Kiki can't read this kind of file yet. Try a PDF, Word, PowerPoint, Excel or text file, or a photo.");
      }
    }
    const r = await finish(doc.text, doc.raw, { units: doc.units, step });
    return { fmt, type, unit: doc.unit, count: doc.count, text: cap(r.text), pics: r.pics };
  } catch (e) {
    if (e instanceof ReadError) throw e;
    const msg = (e as Error)?.message || "";
    console.error("Reading failed:", e);
    throw new ReadError(/password|save it as|damaged|very old/i.test(msg) ? msg : "Kiki couldn't read this file. Open it, save it again (or as PDF), then try.");
  }
}

const cap = (t: string) => {
  const s = tidy(t);
  return s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}\n\n[Kiki stopped reading here: the file is very long.]` : s;
};

// "PowerPoint · 24 slides · 12 pictures" for a file's chip.
export function describe(g: Pick<Got, "type" | "unit" | "count" | "pics" | "scanned">) {
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  return [g.scanned ? `Scanned ${g.type}` : g.type, g.count && g.unit ? n(g.count, g.unit) : "", g.type !== "Photo" && !g.scanned && g.pics.length ? n(g.pics.length, "picture") : ""].filter(Boolean).join(" · ");
}
