// Rules for original files in the library (used by the phone and the server alike).
export const MAX_FILE = 15 * 1024 * 1024; // 15 MB
// Office and text files are kept as they are, so students can open them in their office app later.
export const DOC_MIMES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  doc: "application/msword", ppt: "application/vnd.ms-powerpoint", xls: "application/vnd.ms-excel",
  odt: "application/vnd.oasis.opendocument.text", odp: "application/vnd.oasis.opendocument.presentation", ods: "application/vnd.oasis.opendocument.spreadsheet",
  rtf: "application/rtf", csv: "text/csv", txt: "text/plain",
};
export const FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  ...Object.fromEntries(Object.entries(DOC_MIMES).map(([ext, mime]) => [mime, ext])),
};
export const TOO_BIG = "Files can be up to 15 MB. Try a smaller one, or split the PDF.";
// Office files that can carry macros (programs) aren't kept for sharing: only what Kiki read is saved.
export const hasMacros = (name: string) => /\.(docm|dotm|pptm|potm|ppsm|xlsm|xltm|xlam|xlsb)$/i.test(name);
// What a stored file is called on screen.
export function fileLabel(mime: string | null | undefined) {
  if (!mime) return "Notes";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "Photo";
  const ext = FILE_TYPES[mime];
  return ext === "docx" || ext === "doc" ? "Word file" : ext === "pptx" || ext === "ppt" ? "PowerPoint" : ext === "xlsx" || ext === "xls" ? "Excel file"
    : ext === "odp" ? "Slides" : ext === "ods" ? "Spreadsheet" : ext === "csv" ? "CSV file" : ext === "txt" ? "Text file" : "Document";
}
// Each upload goes to its own new path (fingerprint + a random id), and storage refuses to overwrite it, so a
// file can't be swapped after the server has checked it. The files table then maps each fingerprint to one
// checked copy, which is what everyone who has that same file gets.
export const uploadPath = (sha256: string, mime: string) => `${sha256.slice(0, 2)}/${sha256}-${crypto.randomUUID()}.${FILE_TYPES[mime]}`;
export const isUploadPath = (path: string, sha256: string, mime: string) =>
  new RegExp(`^${sha256.slice(0, 2)}/${sha256}-[0-9a-f-]{36}\\.${FILE_TYPES[mime]}$`).test(path);
export const isSha256 = (s: string) => /^[0-9a-f]{64}$/.test(s);
