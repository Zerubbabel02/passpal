"use client";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { readyFile } from "@/lib/files";
import { mb } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { DOC_MIMES, MAX_FILE, fileLabel, hasMacros } from "@/lib/fileRules";
import { ACCEPT, fmtOf, imageMime } from "@/lib/read/kinds";

// The file part of adding to a library: pick any file (PDF, Word, PowerPoint, Excel, text) or a photo (or take
// one). It's read on the phone and Kiki describes its pictures, so the text Kiki quizzes from has everything,
// diagrams included. The original is kept too (photos made smaller), unless it's over 15 MB or can carry macros.
export type Picked = { blob: Blob | null; mime: string | null; name: string; pages?: number; text: string; textFrom: "pdf" | "kiki" | "none"; note?: string };

export default function Uploader({ value, onChange }: { value: Picked | null; onChange: (p: Picked | null) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function pick(f?: File) {
    if (!f) return;
    setErr("");
    try {
      setBusy("Getting it ready...");
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("Sign in again, then try.");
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

      const { readForText } = await import("@/lib/read/forText");
      const { got, text, described } = await readForText(picked, sb, user.id, setBusy);
      if (got.pics.length && !described) note = [note, "Kiki couldn't look at the pictures right now, so only the words were kept."].filter(Boolean).join(" ");
      const words = text.replace(/\[Picture \d+\]/g, "").trim();
      onChange({ blob, mime, name: f.name, pages: fmt === "pdf" ? got.count : undefined, text: words ? text : "", textFrom: !words ? "none" : got.pics.length && described ? "kiki" : "pdf", note: note || undefined });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy("");
    if (file.current) file.current.value = "";
    if (cam.current) cam.current.value = "";
  }

  const words = value?.text.trim() ? value.text.trim().split(/\s+/).length : 0;
  const label = value ? fileLabel(value.mime ?? DOC_MIMES[value.name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream") : "";
  return (
    <div>
      <input ref={file} type="file" accept={ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0])} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {value ? (
        <div className="card flat flex items-center gap-3" style={{ padding: 12 }}>
          <span className="ico-t" style={{ width: 44, height: 44, background: label === "PDF" ? "var(--tail)" : label === "Photo" ? "var(--sky)" : "var(--grape)", color: "#fff" }}>
            <Icon name={label === "Photo" ? "image" : "book"} size={20} />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="sm b8 fx" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value.name}</span>
            <span className="xs mu b7">{[label, value.blob ? mb(value.blob.size) : "", value.pages ? `${value.pages} page${value.pages === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</span>
            <span className="xs b8" style={{ display: "block", marginTop: 2, color: words ? "var(--p)" : "var(--gold-d)" }}>
              {words ? `Text found: ${words.toLocaleString()} words` : "No text found yet. Add notes below so Kiki can quiz you."}
            </span>
            {value.note && <span className="xs mu b7" style={{ display: "block", marginTop: 2 }}>{value.note}</span>}
          </span>
          <button type="button" className="fa" style={{ padding: 6 }} onClick={() => onChange(null)} aria-label="Remove this file"><Icon name="close" size={20} sw={3} /></button>
        </div>
      ) : (
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="chip" disabled={!!busy} onClick={() => file.current?.click()} style={{ height: 42, borderColor: "var(--grape)", color: "var(--grape)" }}>
            <Icon name="upload" size={17} sw={2.6} />Upload a file or photo
          </button>
          <button type="button" className="chip" disabled={!!busy} onClick={() => cam.current?.click()} style={{ height: 42, borderColor: "var(--grape)", color: "var(--grape)" }}>
            <Icon name="camera" size={17} sw={2.6} />Snap a page
          </button>
        </div>
      )}
      {busy && <p className="xs mu b8" style={{ marginTop: 8 }}>{busy}</p>}
      {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
      <p className="xs mu b7" style={{ marginTop: 8 }}>PDF, Word, PowerPoint, Excel, text or a photo. Originals up to 15 MB are kept; photos are made smaller to save your data.</p>
    </div>
  );
}
