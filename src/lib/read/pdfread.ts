"use client";
import { closePdf, openPdf, pdfjs } from "@/lib/pdf";
import { toJpeg, type Pic, type Read } from "./pics";

// A PDF for Kiki: the words of every page, plus a picture of each page that has a diagram, photo, table or
// drawing (or no words at all: a scanned page), so nothing on the page is missed. A logo or banner printed on
// most pages doesn't count.
export async function readPdf(data: Uint8Array, step?: (s: string) => void): Promise<Read & { pages: number; scanned: boolean }> {
  const m = await pdfjs();
  const OPS = m.OPS as Record<string, number>;
  const IMG = new Set([OPS.paintImageXObject, OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObject, OPS.paintInlineImageXObjectGroup,
    OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat, OPS.paintJpegXObject].filter((x) => x !== undefined));
  const doc = await openPdf(data.slice().buffer as ArrayBuffer);
  try {
    const n = Math.min(doc.numPages, 500);
    type Page = { text: string; images: string[]; paths: number };
    const pages: Page[] = [];
    for (let i = 1; i <= n; i++) {
      if (i % 5 === 1) step?.(`Reading page ${i} of ${n}...`);
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let line = "", lines: string[] = [];
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
        if (typeof it.str !== "string") continue;
        line += it.str;
        if (it.hasEOL) { lines.push(line); line = ""; }
      }
      if (line) lines.push(line);
      lines = lines.map((l) => l.replace(/\s+/g, " ").trim());
      const ops = await page.getOperatorList();
      const images: string[] = [];
      let paths = 0;
      ops.fnArray.forEach((fn, k) => {
        if (IMG.has(fn)) {
          const a = ops.argsArray[k] as unknown[];
          const img = (a?.[0] && typeof a[0] === "object" ? a[0] : null) as { width?: number; height?: number } | null;
          const w = Number(img?.width ?? a?.[1] ?? 0), h = Number(img?.height ?? a?.[2] ?? 0);
          if (w * h >= 64 * 64 || !w) images.push(`${w}x${h}`);
        } else if (fn === OPS.constructPath) paths++;
      });
      pages.push({ text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), images, paths });
      page.cleanup();
    }
    // An image the same size on half the pages or more is a logo, header or page border.
    const onPages = new Map<string, number>();
    for (const p of pages) for (const s of new Set(p.images)) onPages.set(s, (onPages.get(s) ?? 0) + 1);
    const decor = (s: string) => n >= 4 && (onPages.get(s) ?? 0) >= n * 0.5;
    const words = (t: string) => t.replace(/\s/g, "").length;
    const scannedPage = (p: Page) => words(p.text) < 30 && p.images.length > 0;
    // Drawn diagrams and tables are made of lines and shapes ("paths"); a plain page has at most a few (a page
    // background, a header rule, an underline).
    const figure = (p: Page) => scannedPage(p) || p.images.some((s) => !decor(s)) || p.paths >= 5;
    const scanned = pages.filter(scannedPage).length > n / 2;
    const want = pages.map((p, i) => (figure(p) ? i : -1)).filter((i) => i >= 0).slice(0, 250);

    // Scanned pages are drawn sharper (Kiki reads the words off the picture); figure pages a little smaller.
    const k = want.length;
    const edge = (i: number) => (scannedPage(pages[i]) ? (k <= 20 ? 1600 : k <= 60 ? 1400 : 1200) : (k <= 20 ? 1400 : k <= 50 ? 1200 : 1000));
    const pics: Pic[] = [], mark = new Map<number, number>();
    for (const i of want) {
      step?.(`Getting page ${i + 1} ready for Kiki (${pics.length + 1} of ${k})...`);
      const page = await doc.getPage(i + 1);
      const v1 = page.getViewport({ scale: 1 });
      const v = page.getViewport({ scale: edge(i) / Math.max(v1.width, v1.height) });
      const c = document.createElement("canvas");
      c.width = Math.floor(v.width); c.height = Math.floor(v.height);
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, canvasContext: g, viewport: v }).promise;
      page.cleanup();
      const out = await toJpeg({ img: c, w: c.width, h: c.height }, edge(i), scannedPage(pages[i]) ? 0.82 : 0.85);
      c.width = c.height = 0;
      pics.push({ ...out, label: `Picture ${pics.length + 1} (page ${i + 1}${scannedPage(pages[i]) ? ", a scanned page" : ""})` });
      mark.set(i, pics.length);
    }
    const text = pages.map((p, i) => {
      const m = mark.get(i);
      const body = [p.text, m ? `[Picture ${m}: the whole page as a picture]` : ""].filter(Boolean).join("\n");
      return body ? `--- Page ${i + 1} ---\n${body}` : "";
    }).filter(Boolean).join("\n\n");
    const more = doc.numPages > n ? `\n\n[Kiki read the first ${n} of ${doc.numPages} pages.]` : "";
    return { text: text + more, pics, pages: doc.numPages, scanned };
  } finally { closePdf(doc); }
}
