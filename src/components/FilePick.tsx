"use client";
import { useRef, useState } from "react";
import { Icon } from "./Icon";

// Shrinks photos in the browser first, so they upload fast on weak data and stay under the 4 MB limit.
export async function shrink(file: File, max = 1600): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    const g = c.getContext("2d")!;
    // JPEG has no see-through parts: a transparent background would turn black and hide black writing.
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((r) => c.toBlob((b) => r(b || file), "image/jpeg", 0.82));
  } catch {
    return file;
  }
}

// Upload a PDF or photo; Kiki reads it (including handwriting) and returns the text.
export default function FilePick({ label, onText, accept = "application/pdf,image/*", capture = false, icon = "upload", compact = false }: {
  label: string; onText: (t: string) => void; accept?: string; capture?: boolean; icon?: string; compact?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function pick(f?: File) {
    if (!f) return;
    setErr("");
    setBusy(true);
    try {
      const blob = await shrink(f);
      if (blob.size > 4_000_000) throw new Error("That file is over 4 MB. Try a smaller one or split the PDF.");
      const fd = new FormData();
      fd.append("file", blob, f.name);
      const res = await fetch("/api/extract", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not read that file.");
      onText(data.text || "");
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  }

  return (
    <div>
      <input ref={ref} type="file" accept={accept} {...(capture ? { capture: "environment" as const } : {})} hidden onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" className="chip" disabled={busy} onClick={() => ref.current?.click()}
        style={{ height: compact ? 34 : 40, borderColor: "var(--grape)", color: "var(--grape)", opacity: busy ? 0.7 : 1 }}>
        <Icon name={busy ? "clock" : icon} size={17} sw={2.6} />{label && (busy ? "Kiki is reading..." : label)}
      </button>
      {err && <p className="xs" style={{ color: "var(--tail)", marginTop: 6 }}>{err}</p>}
    </div>
  );
}
