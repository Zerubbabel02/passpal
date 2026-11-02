import type { SupabaseClient } from "@supabase/supabase-js";
import { readyFile } from "./files";
import { DOC_MIMES, MAX_FILE, hasMacros } from "./fileRules";
import { fmtOf, imageMime } from "./read/kinds";

export type Picked = { blob: Blob | null; mime: string | null; name: string; pages?: number; text: string; textFrom: "pdf" | "kiki" | "none"; note?: string };

// Gets one picked file ready for a library: read on the phone, Kiki describes its pictures, and the original is kept
// too (photos made smaller), unless it's over 15 MB or can carry macros.
export async function prepareFile(f: File, sb: SupabaseClient, userId: string, onStep: (s: string) => void): Promise<Picked> {
  // Read it into memory straight away: some phones stop letting the page read a picked file later.
  const buf = await f.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(8192, buf.byteLength));
  const fmt = fmtOf(f.name, f.type, head);
  if (!fmt) throw new Error("Kiki can't read this kind of file yet. Try a PDF, Word, PowerPoint, Excel or text file, or a photo.");
  const picked = new File([buf], f.name, { type: f.type || (fmt === "image" ? imageMime(head) : "") });
  let blob: Blob | null = null, mime: string | null = null, note = "";
  if (fmt === "pdf" || fmt === "image") {
    try { ({ blob, mime } = await readyFile(picked)); } catch (e) { if (fmt === "image") throw e; note = "The original is over 15 MB, so only what Kiki read is kept."; }
  } else if (hasMacros(f.name)) note = "Files with macros aren't kept, so only what Kiki read is kept.";
  else if (buf.byteLength > MAX_FILE) note = "The original is over 15 MB, so only what Kiki read is kept.";
  else { mime = DOC_MIMES[fmt] ?? null; blob = mime ? new Blob([buf], { type: mime }) : null; }

  const { readForText } = await import("./read/forText");
  const { got, text, described } = await readForText(picked, sb, userId, onStep);
  if (got.pics.length && !described) note = [note, "Kiki couldn't look at the pictures right now, so only the words were kept."].filter(Boolean).join(" ");
  const words = text.replace(/\[Picture \d+\]/g, "").trim();
  return { blob, mime, name: f.name, pages: fmt === "pdf" ? got.count : undefined, text: words ? text : "", textFrom: !words ? "none" : got.pics.length && described ? "kiki" : "pdf", note: note || undefined };
}
