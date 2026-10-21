"use client";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { readyFile } from "@/lib/files";
import { pdfText } from "@/lib/pdf";
import { mb } from "@/lib/offline";

// The file part of adding to a library: pick a PDF or photo (or take one), and its text is read for Kiki.
// Typed PDFs are read right here on the phone. Photos and scanned PDFs need Kiki's reading (/api/extract),
// which works once the AI key is set; until then the original is still kept, just without text.
export type Picked = { blob: Blob; mime: string; name: string; pages?: number; text: string; textFrom: "pdf" | "kiki" | "none" };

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
      const { blob, mime } = await readyFile(f);
      let text = "", pages: number | undefined, from: Picked["textFrom"] = "none";
      if (mime === "application/pdf") {
        setBusy("Reading the PDF...");
        // A locked PDF can't be used at all. Any other reading problem (an old phone browser, a weak connection
        // loading the reader): keep the file anyway and let Kiki read it instead.
        try { const r = await pdfText(blob); text = r.text; pages = r.pages; } catch (e) {
          if ((e as { name?: string })?.name === "PasswordException") throw new Error("That PDF is locked with a password. Save an unlocked copy and try again.");
          console.error("PDF read failed:", e);
        }
        if (text.replace(/\s/g, "").length > 40) from = "pdf"; else text = "";
      }
      if (from === "none" && blob.size <= 4_000_000) {
        setBusy("Kiki is reading it...");
        const fd = new FormData();
        fd.append("file", blob, f.name);
        const res = await fetch("/api/extract", { method: "POST", body: fd }).catch(() => null);
        const data = res ? await res.json().catch(() => ({})) : {};
        if (res?.ok && data.text) { text = data.text; from = "kiki"; }
      }
      onChange({ blob, mime, name: f.name, pages, text, textFrom: from });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy("");
    if (file.current) file.current.value = "";
    if (cam.current) cam.current.value = "";
  }

  const words = value?.text.trim() ? value.text.trim().split(/\s+/).length : 0;
  return (
    <div>
      <input ref={file} type="file" accept="application/pdf,image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {value ? (
        <div className="card flat flex items-center gap-3" style={{ padding: 12 }}>
          <span className="ico-t" style={{ width: 44, height: 44, background: value.mime === "application/pdf" ? "var(--tail)" : "var(--sky)", color: "#fff" }}>
            <Icon name={value.mime === "application/pdf" ? "book" : "image"} size={20} />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="sm b8 fx" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value.name}</span>
            <span className="xs mu b7">{mb(value.blob.size)}{value.pages ? ` · ${value.pages} page${value.pages === 1 ? "" : "s"}` : ""}</span>
            <span className="xs b8" style={{ display: "block", marginTop: 2, color: words ? "var(--p)" : "var(--gold-d)" }}>
              {words ? `Text found: ${words.toLocaleString()} words` : "No text found yet. Add notes below so Kiki can quiz you."}
            </span>
          </span>
          <button type="button" className="fa" style={{ padding: 6 }} onClick={() => onChange(null)} aria-label="Remove this file"><Icon name="close" size={20} sw={3} /></button>
        </div>
      ) : (
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="chip" disabled={!!busy} onClick={() => file.current?.click()} style={{ height: 42, borderColor: "var(--grape)", color: "var(--grape)" }}>
            <Icon name="upload" size={17} sw={2.6} />Upload a PDF or photo
          </button>
          <button type="button" className="chip" disabled={!!busy} onClick={() => cam.current?.click()} style={{ height: 42, borderColor: "var(--grape)", color: "var(--grape)" }}>
            <Icon name="camera" size={17} sw={2.6} />Snap a page
          </button>
        </div>
      )}
      {busy && <p className="xs mu b8" style={{ marginTop: 8 }}>{busy}</p>}
      {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
      <p className="xs mu b7" style={{ marginTop: 8 }}>Up to 15 MB. Photos are made smaller before uploading, to save your data.</p>
    </div>
  );
}
