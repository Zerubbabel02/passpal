"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { openPdf } from "@/lib/pdf";

// Shows an original file: a photo as it is, a PDF page by page (drawn on the phone with pdf.js, so it works
// offline and on phones without a PDF viewer). "Save to phone" keeps a copy in Downloads.
export default function FileView({ blob, mime, title }: { blob: Blob; mime: string; title: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  const ext = mime === "application/pdf" ? "pdf" : mime.split("/")[1] || "jpg";
  const name = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "PassPal"}.${ext}`;
  return (
    <div className="flex flex-col gap-2">
      {mime === "application/pdf" ? <PdfPages blob={blob} /> : url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={title} style={{ width: "100%", borderRadius: 16, border: "2px solid var(--cb)", background: "#fff" }} />
      )}
      {url && (
        <a href={url} download={name} className="chip" style={{ alignSelf: "flex-start" }}>
          <Icon name="upload" size={15} sw={2.6} style={{ transform: "rotate(180deg)" }} />Save to phone
        </a>
      )}
    </div>
  );
}

function PdfPages({ blob }: { blob: Blob }) {
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [shown, setShown] = useState(3);
  const [err, setErr] = useState("");
  const doc = useRef<Awaited<ReturnType<typeof openPdf>> | null>(null);
  const drawn = useRef(0);

  useEffect(() => {
    let dead = false;
    drawn.current = 0;
    if (box.current) box.current.innerHTML = "";
    openPdf(blob).then((d) => { if (dead) { d.destroy(); return; } doc.current = d; setPages(d.numPages); })
      .catch((e) => { console.error("PDF open failed:", e); setErr("Couldn't open this PDF here. Use Save to phone to open it in a PDF app."); });
    return () => { dead = true; doc.current?.destroy(); doc.current = null; };
  }, [blob]);

  // Draw pages one after another, as wide as the screen allows (sharp on high-resolution phones).
  useEffect(() => {
    let stop = false;
    (async () => {
      const d = doc.current, el = box.current;
      if (!d || !el) return;
      const width = el.clientWidth || 360, dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let i = drawn.current + 1; i <= Math.min(shown, pages) && !stop; i++) {
        const page = await d.getPage(i);
        const v1 = page.getViewport({ scale: 1 });
        const v = page.getViewport({ scale: (width / v1.width) * dpr });
        const c = document.createElement("canvas");
        c.width = Math.floor(v.width); c.height = Math.floor(v.height);
        c.style.width = "100%"; c.style.display = "block"; c.style.borderRadius = "12px"; c.style.background = "#fff";
        c.setAttribute("aria-label", `Page ${i}`);
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: v }).promise;
        if (stop) return;
        const wrap = document.createElement("div");
        wrap.className = "pdfpage";
        wrap.appendChild(c);
        el.appendChild(wrap);
        drawn.current = i;
      }
    })().catch(() => {});
    return () => { stop = true; };
  }, [pages, shown]);

  if (err) return <p className="sm mu b7">{err}</p>;
  return (
    <div>
      <div ref={box} className="flex flex-col gap-2" />
      {!pages && <div className="shim" style={{ height: 420, borderRadius: 12 }} />}
      {pages > 0 && <p className="xs mu b8" style={{ marginTop: 8 }}>{Math.min(shown, pages)} of {pages} page{pages === 1 ? "" : "s"}</p>}
      {shown < pages && <button type="button" className="btn sec sm2" style={{ marginTop: 8 }} onClick={() => setShown((s) => s + 5)}>Show more pages</button>}
    </div>
  );
}
