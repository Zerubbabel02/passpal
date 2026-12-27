"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import Reader, { lastPage } from "@/components/Reader";
import { closePdf, openPdf } from "@/lib/pdf";
import { FILE_TYPES, fileLabel } from "@/lib/fileRules";

// An original file on an item page: the top of page 1 (or the photo) as a card. Tapping it opens the
// full-screen reader. Drawn on the phone with pdf.js, so it works offline and on phones without a PDF viewer.
// "Download a copy" (the reader's ⋯ menu) keeps a copy in Downloads; Word and PowerPoint files keep a visible
// button, since the phone's office app opens the original.
export default function FileView({ blob, mime, title, readKey, quizHref, onKikiText, startOpen = false, startPage, text, kind }: {
  blob: Blob; mime: string; title: string; readKey: string;
  quizHref?: string | null; onKikiText?: () => void; startOpen?: boolean; startPage?: number; text?: string; kind?: string;
}) {
  const isPdf = mime === "application/pdf";
  const [url, setUrl] = useState("");
  const [open, setOpen] = useState(startOpen);
  const [first, setFirst] = useState(startOpen); // opened straight away (from Recent): only that first open uses startPage
  const [pages, setPages] = useState(0);
  const [err, setErr] = useState("");
  const thumb = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  // Draw the top of page 1 for the card.
  useEffect(() => {
    if (!isPdf) return;
    let dead = false;
    (async () => {
      const d = await openPdf(blob);
      try {
        if (dead) return;
        setPages(d.numPages);
        const page = await d.getPage(1);
        const el = thumb.current;
        if (!el || dead) return;
        const v1 = page.getViewport({ scale: 1 });
        const v = page.getViewport({ scale: ((el.clientWidth || 340) / v1.width) * Math.min(window.devicePixelRatio || 1, 2) });
        const c = document.createElement("canvas");
        c.width = Math.floor(v.width); c.height = Math.floor(v.height);
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: v }).promise;
        if (!dead) el.replaceChildren(c);
      } finally { closePdf(d); }
    })().catch((e) => { console.error("PDF preview failed:", e); setErr("Couldn't show this PDF here. Download a copy to open it in a PDF app."); });
    return () => { dead = true; };
  }, [blob, isPdf]);

  const ext = isPdf ? "pdf" : FILE_TYPES[mime] || mime.split("/")[1] || "jpg";
  const name = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "PassPal"}.${ext}`;
  const at = open ? 1 : lastPage(readKey);
  // Word, PowerPoint, Excel and other office files: a clean page of what Kiki read, and a card to save the original
  // and open it in an office app.
  if (!isPdf && !mime.startsWith("image/")) return (
    <div className="flex flex-col gap-2">
      {text?.trim() && (
        <button className="card flex items-center gap-3" style={{ padding: 14, textAlign: "left" }} onClick={() => setOpen(true)}>
          <span className="ico-t" style={{ width: 42, height: 42, background: "var(--p)", color: "#fff" }}><Icon name="book" size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="sm b9 fx" style={{ display: "block" }}>Read full screen</span>
            <span className="xs mu b7">A clean page of what Kiki read</span>
          </span>
          <Icon name="expand" size={20} sw={2.6} className="fa" />
        </button>
      )}
      <div className="card flex items-center gap-3" style={{ padding: 14 }}>
        <span className="ico-t" style={{ width: 42, height: 42, background: "var(--grape)", color: "#fff" }}><Icon name="book" size={20} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="sm b9 fx" style={{ display: "block" }}>The original {fileLabel(mime)}</span>
          <span className="xs mu b7">Download it to open it in your phone&apos;s office app</span>
        </span>
      </div>
      {url && <a href={url} download={name} className="chip" style={{ alignSelf: "flex-start" }}><Icon name="download" size={15} sw={2.6} />Download a copy</a>}
      {open && text?.trim() && <Reader blob={blob} mime={mime} text={text} title={title} saveName={name} memKey={readKey} quizHref={quizHref} onKikiText={onKikiText} kind={kind} onClose={() => setOpen(false)} />}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      {err ? <p className="sm mu b7">{err}</p> : (
        <button className="card fvcard" onClick={() => setOpen(true)} aria-label={`Read ${title} full screen`}>
          <span ref={thumb} className="fvthumb">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {!isPdf ? url && <img src={url} alt="" /> : <span className="shim" />}
          </span>
          <span className="flex items-center gap-3" style={{ padding: "12px 14px" }}>
            <span className="ico-t" style={{ width: 40, height: 40, background: isPdf ? "var(--tail)" : "var(--sky)", color: "#fff" }}>
              <Icon name={isPdf ? "book" : "image"} size={19} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="sm b9 fx" style={{ display: "block" }}>{at > 1 ? `Continue reading · page ${at}` : "Read full screen"}</span>
              <span className="xs mu b7">{isPdf ? (pages ? `${pages} page${pages === 1 ? "" : "s"} · ${at > 1 ? `you stopped on page ${at}` : "pinch to zoom"}` : "Opening...") : "Photo · pinch to zoom"}</span>
              {isPdf && at > 1 && pages > 1 && <span className="pbar"><i style={{ width: `${Math.round((Math.min(at, pages) / pages) * 100)}%` }} /></span>}
            </span>
            <Icon name="expand" size={20} sw={2.6} className="fa" />
          </span>
        </button>
      )}
      {/* The reader's ⋯ menu has Download a copy; when the preview fails, the button stays here instead. */}
      {url && err && (
        <a href={url} download={name} className="chip" style={{ alignSelf: "flex-start" }}>
          <Icon name="download" size={15} sw={2.6} />Download a copy
        </a>
      )}
      {open && <Reader blob={blob} mime={mime} title={title} saveName={name} memKey={readKey} quizHref={quizHref} onKikiText={onKikiText} startPage={first ? startPage : undefined} kind={kind} onClose={() => { setOpen(false); setFirst(false); }} />}
    </div>
  );
}
