"use client";
import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { createClient } from "@/lib/supabase/client";
import { ACCEPT } from "@/lib/read/kinds";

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

// Upload any file (PDF, Word, PowerPoint, Excel, text) or a photo: it's read on the phone, Kiki describes its
// pictures (and reads photos, handwriting included), and the whole thing comes back as text.
export default function FilePick({ label, onText, accept = ACCEPT, capture = false, icon = "upload", compact = false }: {
  label: string; onText: (t: string) => void; accept?: string; capture?: boolean; icon?: string; compact?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");

  async function pick(f?: File) {
    if (!f) return;
    setErr("");
    setBusy(true);
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("Sign in again, then try.");
      // Read it into memory straight away: some phones stop letting the page read a picked file later.
      const file = new File([await f.arrayBuffer()], f.name, { type: f.type });
      const { readForText } = await import("@/lib/read/forText");
      const { text, described } = await readForText(file, sb, user.id, setStep);
      if (!text.replace(/\[Picture \d+\]/g, "").trim()) throw new Error(described ? "Kiki couldn't find anything to read in that file." : "Kiki couldn't read that right now. Try again in a moment.");
      onText(text);
    } catch (e) {
      setErr((e as Error).message || "Could not read that file.");
    }
    setBusy(false);
    setStep("");
    if (ref.current) ref.current.value = "";
  }

  return (
    <div>
      <input ref={ref} type="file" accept={accept} {...(capture ? { capture: "environment" as const } : {})} hidden onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" className="chip" disabled={busy} onClick={() => ref.current?.click()}
        style={{ height: compact ? 34 : 40, borderColor: "var(--grape)", color: "var(--grape)", opacity: busy ? 0.7 : 1 }}>
        <Icon name={busy ? "clock" : icon} size={17} sw={2.6} />{label && (busy ? "Kiki is reading..." : label)}
      </button>
      {busy && step && <p className="xs mu b7" style={{ marginTop: 6 }}>{step}</p>}
      {err && <p className="xs" style={{ color: "var(--tail)", marginTop: 6 }}>{err}</p>}
    </div>
  );
}
