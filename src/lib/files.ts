"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shrink } from "@/components/FilePick";
import { FILE_TYPES, MAX_FILE, TOO_BIG } from "@/lib/fileRules";

// Original files for the library: get them ready on the phone, upload them once, download them to read.

// Photos are shrunk (2000 px, JPEG) so they upload fast on mobile data; PDFs are kept exactly as they are.
export async function readyFile(f: File): Promise<{ blob: Blob; mime: string }> {
  const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  let blob: Blob = f, mime = isPdf ? "application/pdf" : f.type;
  // Read it into memory straight away: some phones stop letting a page read a picked file once the picker is
  // reset, or after a while.
  if (isPdf) blob = new Blob([await f.arrayBuffer()], { type: mime });
  else if (f.type.startsWith("image/")) {
    blob = await shrink(f, 2000);
    mime = blob.type || f.type;
  }
  if (!FILE_TYPES[mime]) throw new Error(isPdf || f.type.startsWith("image/") ? "That photo format isn't supported. Take it again as a normal photo (JPG)." : "Upload a PDF or a photo.");
  if (blob.size > MAX_FILE) throw new Error(TOO_BIG);
  return { blob, mime };
}

export async function sha256(blob: Blob) {
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Couldn't upload that. Check your connection and try again.");
  return j;
}

// Uploads a file (unless the same file is already stored, then nothing is sent) and returns its id.
export async function uploadFile(sb: SupabaseClient, blob: Blob, mime: string, pages?: number): Promise<string> {
  const hash = await sha256(blob);
  const prep = await post("/api/files/prepare", { sha256: hash, size: blob.size, mime });
  if (prep.fileId) return prep.fileId;
  const { error } = await sb.storage.from("library").uploadToSignedUrl(prep.path, prep.token, blob, { contentType: mime });
  if (error) throw new Error("The upload stopped. Check your connection and try again.");
  const done = await post("/api/files/commit", { sha256: hash, mime, pages, path: prep.path });
  return done.fileId;
}

// Downloads an original file the student may see.
export async function downloadFile(fileId: string): Promise<Blob> {
  const r = await fetch(`/api/files/${fileId}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Couldn't open that file.");
  const res = await fetch(j.url);
  if (!res.ok) throw new Error("Couldn't download that file. Try again.");
  return res.blob();
}
