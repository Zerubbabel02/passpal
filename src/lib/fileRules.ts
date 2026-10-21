// Rules for original files in the library (used by the phone and the server alike).
export const MAX_FILE = 15 * 1024 * 1024; // 15 MB
export const FILE_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const TOO_BIG = "Files can be up to 15 MB. Try a smaller one, or split the PDF.";
// Each upload goes to its own new path (fingerprint + a random id), and storage refuses to overwrite it, so a
// file can't be swapped after the server has checked it. The files table then maps each fingerprint to one
// checked copy, which is what everyone who has that same file gets.
export const uploadPath = (sha256: string, mime: string) => `${sha256.slice(0, 2)}/${sha256}-${crypto.randomUUID()}.${FILE_TYPES[mime]}`;
export const isUploadPath = (path: string, sha256: string, mime: string) =>
  new RegExp(`^${sha256.slice(0, 2)}/${sha256}-[0-9a-f-]{36}\\.${FILE_TYPES[mime]}$`).test(path);
export const isSha256 = (s: string) => /^[0-9a-f]{64}$/.test(s);
