"use client";
// PDFs on the phone, with Mozilla's pdf.js (loaded only when needed). It reads the text out of typed PDFs, so
// Kiki can quiz from them without uploading anything, and draws the pages for reading, offline too.
// Scanned PDFs (photos of pages) have no text inside; those need Kiki's reading (/api/extract).
// pdf.js is loaded from fixed addresses in public/ (copied there by scripts/copy-pdf-worker.mjs), not bundled,
// so the service worker can keep it for offline use no matter which page needs it.
type PdfJs = typeof import("pdfjs-dist");
let lib: Promise<PdfJs> | null = null;
export function pdfjs() {
  const src = "/pdf.min.mjs";
  lib ||= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ src) as Promise<PdfJs>).then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    return m;
  }).catch((e) => { lib = null; throw e; });
  return lib;
}

export async function openPdf(data: Blob | ArrayBuffer) {
  const m = await pdfjs();
  const bytes = new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data.slice(0));
  return m.getDocument({ data: bytes }).promise;
}
// Frees the memory a PDF was using.
export const closePdf = (doc: Awaited<ReturnType<typeof openPdf>>) => doc.loadingTask.destroy().catch(() => {});

// The text of every page (up to 300 pages), page breaks kept as blank lines.
export async function pdfText(data: Blob | ArrayBuffer): Promise<{ text: string; pages: number }> {
  const doc = await openPdf(data);
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 300); i++) {
    const page = await doc.getPage(i);
    const c = await page.getTextContent();
    let line = "", lines: string[] = [];
    for (const it of c.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof it.str !== "string") continue;
      line += it.str;
      if (it.hasEOL) { lines.push(line); line = ""; }
    }
    if (line) lines.push(line);
    lines = lines.map((l) => l.replace(/\s+/g, " ").trim());
    out.push(lines.join("\n").replace(/\n{3,}/g, "\n\n").trim());
  }
  const pages = doc.numPages;
  await closePdf(doc);
  return { text: out.filter(Boolean).join("\n\n").trim(), pages };
}
