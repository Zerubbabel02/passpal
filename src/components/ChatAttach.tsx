"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "./Icon";
import { shrink } from "./FilePick";
import { pdfText } from "@/lib/pdf";
import { MAX_FILE_TEXT, MAX_FILES, MAX_SCANNED_PAGES, MAX_UPLOAD, type ChatAttachment } from "@/lib/chat";

// Files attached to a Kiki message, like in Claude: up to 5 PDFs and photos, shown as chips in the message box
// until sent. Typed PDFs are read on the phone (only their words are sent); photos are shrunk and uploaded to the
// private "chat" bucket; scanned PDFs (no words inside) are uploaded so Kiki can look at the pages.
export type Pending = {
  key: string; name: string; kind: "pdf" | "image"; status: "reading" | "uploading" | "ready" | "error"; err?: string;
  preview?: string; pages?: number | null; att?: ChatAttachment & { text?: string };
};
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function useAttachments(userId: string) {
  const sb = createClient();
  const [items, setItems] = useState<Pending[]>([]);
  const live = useRef(new Set<string>());
  const set = (key: string, p: Partial<Pending>) => setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function upload(key: string, blob: Blob, ext: string, mime: string) {
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from("chat").upload(path, blob, { contentType: mime, upsert: false });
    if (error) throw new Error("Couldn't upload it. Check your connection and try again.");
    return path;
  }

  async function handle(key: string, f: File, buf: ArrayBuffer) {
    try {
      if (f.type.startsWith("image/")) {
        set(key, { status: "uploading" });
        const blob = await shrink(new File([buf], f.name, { type: f.type }), 1600);
        if (!IMAGE_TYPES.includes(blob.type)) throw new Error("Use a JPG or PNG photo.");
        if (blob.size > MAX_UPLOAD) throw new Error("That photo is too big.");
        const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        const path = await upload(key, blob, ext, blob.type);
        if (live.current.has(key)) set(key, { status: "ready", att: { name: f.name, kind: "image", mime: blob.type, path } });
        return;
      }
      // PDF: typed ones are read here; scanned ones (little or no text) go up for Kiki to look at.
      let read: { text: string; pages: number } | null = null;
      try { read = await pdfText(buf.slice(0)); } catch (e) {
        if (/password/i.test(String((e as Error)?.name) + String((e as Error)?.message))) throw new Error("This PDF is locked with a password.");
      }
      if (read && read.text.trim().length >= 200) {
        set(key, { status: "ready", pages: read.pages, att: { name: f.name, kind: "pdf", mime: "application/pdf", pages: read.pages, text: read.text.slice(0, MAX_FILE_TEXT) } });
        return;
      }
      if (f.size > MAX_UPLOAD || (read && read.pages > MAX_SCANNED_PAGES)) throw new Error(`Scanned PDFs can be up to ${MAX_SCANNED_PAGES} pages and 10 MB. Try a smaller part.`);
      set(key, { status: "uploading", pages: read?.pages ?? null });
      const path = await upload(key, new Blob([buf], { type: "application/pdf" }), "pdf", "application/pdf");
      if (live.current.has(key)) set(key, { status: "ready", att: { name: f.name, kind: "pdf", mime: "application/pdf", pages: read?.pages ?? null, path } });
    } catch (e) {
      set(key, { status: "error", err: (e as Error).message || "Couldn't read that file." });
    }
  }

  // Reads each picked file into memory at once (some phones stop letting the page read it later).
  async function add(list: FileList | File[]) {
    const files = Array.from(list).slice(0, Math.max(0, MAX_FILES - items.length));
    for (const f of files) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const kind = f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? "pdf" : f.type.startsWith("image/") ? "image" : null;
      if (!kind) { setItems((l) => [...l, { key, name: f.name, kind: "pdf", status: "error", err: "Only PDFs and photos can be attached." }]); continue; }
      live.current.add(key);
      setItems((l) => [...l, { key, name: f.name, kind, status: "reading", preview: kind === "image" ? URL.createObjectURL(f) : undefined }]);
      const buf = await f.arrayBuffer().catch(() => null);
      if (!buf) { set(key, { status: "error", err: "Couldn't open that file." }); continue; }
      handle(key, f, buf);
    }
  }
  function remove(key: string) {
    live.current.delete(key);
    setItems((l) => { const x = l.find((i) => i.key === key); if (x?.preview) URL.revokeObjectURL(x.preview); return l.filter((i) => i.key !== key); });
  }
  // After sending: the chips go, but photo previews stay alive for the message just sent.
  function clear() { live.current.clear(); setItems([]); }

  const busy = items.some((i) => i.status === "reading" || i.status === "uploading");
  const ready = items.filter((i) => i.status === "ready" && i.att).map((i) => i.att!);
  const full = items.length >= MAX_FILES;
  return { items, add, remove, clear, busy, ready, full };
}

// The chips above the message box.
export function AttachChips({ items, onRemove }: { items: Pending[]; onRemove: (key: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="katt">
      {items.map((i) => (
        <div key={i.key} className={`kchip${i.status === "error" ? " bad" : ""}`} title={i.err || i.name}>
          {i.kind === "image" && i.preview
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={i.preview} alt="" className="kthumb" />
            : <span className="kpdf"><Icon name="book" size={16} /></span>}
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="kname">{i.name}</span>
            <span className="kmeta">{i.status === "error" ? i.err : i.status === "reading" ? "Reading..." : i.status === "uploading" ? "Uploading..."
              : i.kind === "pdf" ? `${i.att?.path ? "Scanned PDF" : "PDF"}${i.pages ? ` · ${i.pages} page${i.pages === 1 ? "" : "s"}` : ""}` : "Photo"}</span>
          </span>
          <button type="button" className="kx" aria-label={`Remove ${i.name}`} onClick={() => onRemove(i.key)}><Icon name="close" size={13} sw={3} /></button>
        </div>
      ))}
    </div>
  );
}

// Files on a sent message (photos as thumbnails, PDFs as chips). Photos come from short-lived signed links.
export function SentFiles({ files, local }: { files: ChatAttachment[]; local?: Record<string, string> }) {
  const sb = createClient();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const paths = files.filter((f) => f.kind === "image" && f.path && !local?.[f.path]).map((f) => f.path!).join("|");
  useEffect(() => {
    if (!paths) return;
    sb.storage.from("chat").createSignedUrls(paths.split("|"), 3600).then(({ data }) => {
      setUrls(Object.fromEntries((data ?? []).flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as [string, string]] : []))));
    });
  }, [paths]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ksent">
      {files.map((f, i) => {
        const src = f.path ? local?.[f.path] || urls[f.path] : undefined;
        return f.kind === "image" ? (
          src ? <a key={i} href={src} target="_blank" rel="noopener noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={src} alt={f.name} className="kphoto" /></a>
            : <span key={i} className="kphoto kgone"><Icon name="image" size={20} /></span>
        ) : (
          <span key={i} className="kchip sent"><span className="kpdf"><Icon name="book" size={16} /></span>
            <span style={{ minWidth: 0, flex: 1 }}><span className="kname">{f.name}</span><span className="kmeta">PDF{f.pages ? ` · ${f.pages} page${f.pages === 1 ? "" : "s"}` : ""}</span></span></span>
        );
      })}
    </div>
  );
}
