// Kiki chat: what a message can carry. Shared by the Kiki tab and /api/chat.
// Photos and scanned PDFs are uploaded to the private "chat" bucket (<user id>/<random id>.<ext>) and Kiki looks
// at them directly; a typed PDF's words are read on the phone and sent as text (nothing uploaded).
export type ChatAttachment = { name: string; kind: "pdf" | "image"; mime: string; pages?: number | null; path?: string | null };
export type FileText = { name: string; text: string };
export type ChatCard =
  | { type: "quiz"; id: string; n: number; title: string; theory: boolean }
  | { type: "challenge"; id: string; n: number; title: string; buddy: string };

export const MAX_FILES = 5;               // per message
export const MAX_FILE_TEXT = 100_000;     // characters kept from one typed PDF
export const MAX_UPLOAD = 10 * 1024 * 1024; // photos (after shrinking) and scanned PDFs
export const MAX_SCANNED_PAGES = 30;
const MIMES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

// Server side: keep only well-formed attachments whose files sit in this student's own folder.
export function cleanAttachments(raw: unknown, userId: string): { attachments: ChatAttachment[]; texts: FileText[] } {
  const list = (Array.isArray(raw) ? raw : []).slice(0, MAX_FILES) as Record<string, unknown>[];
  const attachments: ChatAttachment[] = [], texts: FileText[] = [];
  const pathOk = new RegExp(`^${userId}/[0-9a-f-]{36}\\.(jpg|png|webp|pdf)$`);
  for (const a of list) {
    const name = String(a?.name ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 120) || "file";
    const kind = a?.kind === "image" ? "image" : a?.kind === "pdf" ? "pdf" : null;
    const mime = String(a?.mime ?? "");
    const path = typeof a?.path === "string" && pathOk.test(a.path) ? a.path : null;
    const text = typeof a?.text === "string" ? a.text.slice(0, MAX_FILE_TEXT) : "";
    const pages = Number.isFinite(Number(a?.pages)) ? Math.max(0, Math.min(5000, Math.round(Number(a.pages)))) : null;
    if (!kind || !MIMES.includes(mime)) continue;
    if (kind === "image" && (!path || mime === "application/pdf")) continue;
    if (kind === "pdf" && (mime !== "application/pdf" || (!path && !text.trim()))) continue;
    attachments.push({ name, kind, mime, pages, path });
    if (kind === "pdf" && !path && text.trim()) texts.push({ name, text });
  }
  return { attachments, texts };
}
