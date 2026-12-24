"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "./Icon";
import { shrink } from "./FilePick";
import { MAX_FILES, MAX_UPLOAD, type ChatAttachment } from "@/lib/chat";
import { FMT_TAG, fmtOf, imageMime } from "@/lib/read/kinds";

// Files attached to a Kiki message, like in Claude: up to 5 files of any kind (PDF, Word, PowerPoint, Excel,
// text, photos), shown as chips in the message box until sent. Each file is read right here on the phone
// (src/lib/read): its words go to Kiki as text, and its pictures (diagrams, slide pictures, PDF pages with
// figures, scanned pages) are made smaller and uploaded to the private "chat" bucket so Kiki can look at them.
export type Pending = {
  key: string; name: string; kind: "pdf" | "image" | "doc"; tag: string; status: "reading" | "uploading" | "ready" | "error";
  err?: string; step?: string; meta?: string; preview?: string; att?: ChatAttachment & { text?: string };
};
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function useAttachments(userId: string, max = MAX_FILES) { // max: fewer on Free
  const sb = createClient();
  const [items, setItems] = useState<Pending[]>([]);
  const live = useRef(new Set<string>());
  const set = (key: string, p: Partial<Pending>) => setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function upload(blob: Blob, ext: string, mime: string) {
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from("chat").upload(path, blob, { contentType: mime, upsert: false });
    if (error) throw new Error("Couldn't upload it. Check your connection and try again.");
    return path;
  }

  async function handle(key: string, f: File, kind: Pending["kind"]) {
    try {
      if (kind === "image") {
        set(key, { status: "uploading" });
        const blob = await shrink(f, 1600);
        if (!IMAGE_TYPES.includes(blob.type)) throw new Error("Use a JPG or PNG photo.");
        if (blob.size > MAX_UPLOAD) throw new Error("That photo is too big.");
        const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        const path = await upload(blob, ext, blob.type);
        if (live.current.has(key)) set(key, { status: "ready", att: { name: f.name, kind: "image", mime: blob.type, path } });
        return;
      }
      // Everything else: read on the phone (words + pictures), then the pictures go up.
      const { readAny, describe } = await import("@/lib/read");
      const got = await readAny(f, (s) => live.current.has(key) && set(key, { step: s }));
      if (!got.text.trim() && !got.pics.length) throw new Error("Kiki couldn't find anything to read in this file.");
      const meta = describe(got);
      set(key, { status: "uploading", meta, step: undefined });
      const { uploadPics } = await import("@/lib/read/upload");
      const pics = await uploadPics(sb, userId, got.pics, (d, t) => live.current.has(key) && set(key, { step: `Uploading pictures ${d} of ${t}...` }));
      if (!live.current.has(key)) return;
      set(key, { status: "ready", step: undefined, att: {
        name: f.name, kind: got.fmt === "pdf" ? "pdf" : "doc", mime: f.type || "", type: got.scanned ? "Scanned PDF" : got.type, unit: got.unit || null,
        pages: got.count || null, pics, text: got.text,
      } });
    } catch (e) {
      set(key, { status: "error", step: undefined, err: (e as Error).message || "Couldn't read that file." });
    }
  }

  // Reads each picked file into memory at once (some phones stop letting the page read it later).
  async function add(list: FileList | File[]) {
    const picked = Array.from(list).slice(0, Math.max(0, max - items.length));
    for (const p of picked) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const buf = await p.arrayBuffer().catch(() => null);
      if (!buf) { setItems((l) => [...l, { key, name: p.name, kind: "doc", tag: "?", status: "error", err: "Couldn't open that file. Try picking it again." }]); continue; }
      const head = new Uint8Array(buf, 0, Math.min(8192, buf.byteLength));
      const fmt = fmtOf(p.name, p.type, head);
      const f = new File([buf], p.name, { type: p.type || (fmt === "image" ? imageMime(head) : "") });
      if (!fmt) {
        setItems((l) => [...l, { key, name: f.name, kind: "doc", tag: "?", status: "error", err: "Kiki can't read this kind of file yet. Try a PDF, Word, PowerPoint, Excel or text file, or a photo." }]);
        continue;
      }
      const kind = fmt === "image" ? "image" : fmt === "pdf" ? "pdf" : "doc";
      live.current.add(key);
      setItems((l) => [...l, { key, name: f.name, kind, tag: FMT_TAG[fmt], status: "reading", preview: kind === "image" ? URL.createObjectURL(f) : undefined }]);
      handle(key, f, kind);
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
  const full = items.length >= max;
  return { items, add, remove, clear, busy, ready, full };
}

// The file's badge: a photo thumbnail, or its type ("PDF", "DOC", "PPT", "XLS"...).
const BADGE: Record<string, string> = { PDF: "var(--tail)", DOC: "#2b6cd4", ODT: "#2b6cd4", RTF: "#2b6cd4", PPT: "#d4602b", ODP: "#d4602b", XLS: "#1e8a4c", ODS: "#1e8a4c", CSV: "#1e8a4c", TXT: "var(--muted)" };
function Badge({ tag }: { tag: string }) {
  return <span className="kpdf" style={{ background: BADGE[tag] ?? "var(--grape)", fontSize: 10.5, fontWeight: 900, letterSpacing: ".02em" }}>{tag === "PDF" ? <Icon name="book" size={16} /> : tag}</span>;
}
export const tagOf = (a: ChatAttachment) => (a.kind === "pdf" ? "PDF" : a.kind === "image" ? "IMG" : ({ Word: "DOC", PowerPoint: "PPT", Excel: "XLS", Slides: "ODP", Spreadsheet: "ODS", Document: "DOC", CSV: "CSV", Text: "TXT" } as Record<string, string>)[a.type ?? ""] ?? "DOC");
const summary = (a: ChatAttachment) => {
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const type = a.kind === "pdf" ? (a.path ? "Scanned PDF" : a.type || "PDF") : a.type || "Document";
  return [type, a.pages ? n(a.pages, a.unit || "page") : "", a.pics?.length && type !== "Scanned PDF" ? n(a.pics.length, "picture") : ""].filter(Boolean).join(" · ");
};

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
            : <Badge tag={i.tag} />}
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="kname">{i.name}</span>
            <span className="kmeta">{i.status === "error" ? i.err : i.step || (i.status === "reading" ? "Reading..." : i.status === "uploading" ? "Uploading..."
              : i.kind === "image" ? "Photo" : i.meta || (i.att ? summary(i.att) : ""))}</span>
          </span>
          <button type="button" className="kx" aria-label={`Remove ${i.name}`} onClick={() => onRemove(i.key)}><Icon name="close" size={13} sw={3} /></button>
        </div>
      ))}
    </div>
  );
}

// Files on a sent message (photos as thumbnails, other files as chips). Photos come from short-lived signed links.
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
          <span key={i} className="kchip sent"><Badge tag={tagOf(f)} />
            <span style={{ minWidth: 0, flex: 1 }}><span className="kname">{f.name}</span><span className="kmeta">{summary(f)}</span></span></span>
        );
      })}
    </div>
  );
}
