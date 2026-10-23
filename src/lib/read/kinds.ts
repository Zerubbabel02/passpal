// Every kind of file a student can give Kiki, found by its name, its type and its first bytes, and what each
// is called on screen. Shared by the phone (reading) and the server (checking library uploads).
export type Fmt = "pdf" | "image" | "docx" | "pptx" | "xlsx" | "odt" | "odp" | "ods" | "doc" | "ppt" | "xls" | "rtf" | "csv" | "txt";

const BY_EXT: Record<string, Fmt> = {
  pdf: "pdf",
  docx: "docx", docm: "docx", dotx: "docx", dotm: "docx",
  pptx: "pptx", pptm: "pptx", ppsx: "pptx", ppsm: "pptx", potx: "pptx", potm: "pptx",
  xlsx: "xlsx", xlsm: "xlsx", xltx: "xlsx", xltm: "xlsx",
  odt: "odt", ott: "odt", odp: "odp", otp: "odp", ods: "ods", ots: "ods",
  doc: "doc", dot: "doc", wps: "doc", ppt: "ppt", pps: "ppt", pot: "ppt", xls: "xls", xlt: "xls",
  rtf: "rtf", csv: "csv", tsv: "csv", txt: "txt", text: "txt", md: "txt",
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", bmp: "image", heic: "image", heif: "image",
};
const BY_MIME: Record<string, Fmt> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.openxmlformats-officedocument.presentationml.slideshow": "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.oasis.opendocument.presentation": "odp",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "application/msword": "doc", "application/vnd.ms-powerpoint": "ppt", "application/vnd.ms-excel": "xls",
  "application/rtf": "rtf", "text/rtf": "rtf", "text/csv": "csv", "text/tab-separated-values": "csv", "text/plain": "txt", "text/markdown": "txt",
};

// What the student sees on a file's chip.
export const FMT_NAME: Record<Fmt, string> = {
  pdf: "PDF", image: "Photo", docx: "Word", doc: "Word", odt: "Document", rtf: "Document",
  pptx: "PowerPoint", ppt: "PowerPoint", odp: "Slides", xlsx: "Excel", xls: "Excel", ods: "Spreadsheet", csv: "CSV", txt: "Text",
};
// The short tag on a file's chip.
export const FMT_TAG: Record<Fmt, string> = {
  pdf: "PDF", image: "IMG", docx: "DOC", doc: "DOC", odt: "ODT", rtf: "RTF", pptx: "PPT", ppt: "PPT", odp: "ODP",
  xlsx: "XLS", xls: "XLS", ods: "ODS", csv: "CSV", txt: "TXT",
};

// For file pickers: every type above, by type and by ending (some phones only match one or the other).
export const ACCEPT = [
  "application/pdf", "image/*", ...Object.keys(BY_MIME).filter((m) => m !== "application/pdf"),
  ...Object.keys(BY_EXT).filter((e) => BY_EXT[e] !== "image").map((e) => `.${e}`),
].join(",");

const ext = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
const starts = (b: Uint8Array, sig: number[]) => sig.every((x, i) => b[i] === x);

// The format, or null when PassPal can't read it. `head` is the first few KB of the file.
export function fmtOf(name: string, mime: string, head: Uint8Array): Fmt | null {
  const e = ext(name), byName = BY_EXT[e], byType = BY_MIME[mime.toLowerCase()] ?? (mime.startsWith("image/") ? "image" : undefined);
  if (starts(head, [0x25, 0x50, 0x44, 0x46])) return "pdf"; // %PDF
  if (starts(head, [0x50, 0x4b, 0x03, 0x04])) { // a zip: Word, PowerPoint, Excel or OpenDocument
    const z = byName ?? byType;
    return z && ["docx", "pptx", "xlsx", "odt", "odp", "ods"].includes(z) ? z : "docx"; // the reader checks inside
  }
  if (starts(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) { // an old Office file (or a locked new one)
    const z = byName ?? byType;
    return z && ["doc", "ppt", "xls", "docx", "pptx", "xlsx"].includes(z) ? (z.startsWith("doc") ? "doc" : z.startsWith("ppt") ? "ppt" : "xls") : "doc";
  }
  if (starts(head, [0x7b, 0x5c, 0x72, 0x74, 0x66])) return "rtf"; // {\rtf
  if (byName === "image" || byType === "image") return "image";
  const t = byName ?? byType;
  return (t === "csv" || t === "txt") && looksText(head) ? t : null;
}

// A photo's type from its first bytes (some phones hand over photos with no type).
export function imageMime(head: Uint8Array) {
  if (starts(head, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (starts(head, [0x52, 0x49, 0x46, 0x46]) && head[8] === 0x57) return "image/webp";
  if (starts(head, [0x47, 0x49, 0x46])) return "image/gif";
  if (starts(head, [0x42, 0x4d])) return "image/bmp";
  if (head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return "image/heic";
  return "image/jpeg";
}

// Plain text has no zero bytes (UTF-16 text starts with a byte-order mark).
export function looksText(head: Uint8Array) {
  if (starts(head, [0xff, 0xfe]) || starts(head, [0xfe, 0xff])) return true;
  for (let i = 0; i < Math.min(head.length, 8192); i++) if (head[i] === 0) return false;
  return true;
}
