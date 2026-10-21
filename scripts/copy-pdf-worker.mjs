// Copies pdf.js (the reader and its worker) into public/, so the app can read PDFs on the phone, offline too,
// from fixed addresses the service worker stores ahead of time (/pdf.min.mjs, /pdf.worker.min.mjs).
// The "legacy" build works on older phone browsers too (the modern one needs features iOS 16 lacks).
// Runs before every build and dev start (see package.json).
import fs from "node:fs";
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) {
  fs.copyFileSync(new URL(`../node_modules/pdfjs-dist/legacy/build/${f}`, import.meta.url), new URL(`../public/${f}`, import.meta.url));
}
