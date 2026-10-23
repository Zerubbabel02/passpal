// Kiki chat: what a message can carry. Shared by the Kiki tab and /api/chat.
// Any file is read on the phone (src/lib/read): its words are sent as text, and its pictures (diagrams, slide
// pictures, PDF pages with figures, scanned pages) are uploaded to the private "chat" bucket
// (<user id>/<random id>.jpg) for Kiki to look at. Photos go up as they are. Older chats may still have scanned
// PDFs stored whole ("path" on a PDF).
export type ChatPic = { path: string; w: number; h: number; label: string };
export type ChatAttachment = {
  name: string; kind: "pdf" | "image" | "doc"; mime: string; type?: string | null; unit?: string | null;
  pages?: number | null; path?: string | null; pics?: ChatPic[] | null;
};
export type FileText = { name: string; text: string; at?: number }; // `at`: which attachment of the message it belongs to
export type ChatCard =
  | { type: "quiz"; id: string; n: number; title: string; theory: boolean }
  | { type: "challenge"; id: string; n: number; title: string; buddy: string };

export const MAX_FILES = 5;               // per message
export const MAX_FILE_TEXT = 400_000;     // characters kept from one file
export const MAX_FILE_PICS = 250;         // pictures from one file
export const MAX_UPLOAD = 10 * 1024 * 1024; // a photo (after shrinking)
const MIMES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const UNITS = ["page", "slide", "sheet"];

// Server side: keep only well-formed attachments whose files sit in this student's own folder.
export function cleanAttachments(raw: unknown, userId: string): { attachments: ChatAttachment[]; texts: FileText[] } {
  const list = (Array.isArray(raw) ? raw : []).slice(0, MAX_FILES) as Record<string, unknown>[];
  const attachments: ChatAttachment[] = [], texts: FileText[] = [];
  const pathOk = new RegExp(`^${userId}/[0-9a-f-]{36}\\.(jpg|png|webp|pdf)$`);
  const picOk = new RegExp(`^${userId}/[0-9a-f-]{36}\\.jpg$`);
  const int = (v: unknown, max: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(max, Math.round(Number(v)))) : null);
  for (const a of list) {
    const name = String(a?.name ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 120) || "file";
    const kind = a?.kind === "image" ? "image" : a?.kind === "pdf" ? "pdf" : a?.kind === "doc" ? "doc" : null;
    const mime = String(a?.mime ?? "").slice(0, 120);
    const path = typeof a?.path === "string" && pathOk.test(a.path) ? a.path : null;
    const text = typeof a?.text === "string" ? a.text.slice(0, MAX_FILE_TEXT) : "";
    const pages = int(a?.pages, 100000);
    const pics: ChatPic[] = (Array.isArray(a?.pics) ? a.pics : []).slice(0, MAX_FILE_PICS).flatMap((p: Record<string, unknown>) => {
      const w = int(p?.w, 5000), h = int(p?.h, 5000);
      return typeof p?.path === "string" && picOk.test(p.path) && w && h ? [{ path: p.path, w, h, label: String(p?.label ?? "").replace(/[\r\n]+/g, " ").slice(0, 160) }] : [];
    });
    if (!kind) continue;
    if (kind === "image" && (!path || !MIMES.includes(mime) || mime === "application/pdf")) continue;
    if (kind === "pdf" && !path && !text.trim() && !pics.length) continue;
    if (kind === "doc" && !text.trim() && !pics.length) continue;
    attachments.push({
      name, kind, mime, path: kind === "doc" ? null : path, pages,
      type: typeof a?.type === "string" ? a.type.slice(0, 24) : null, unit: UNITS.includes(String(a?.unit)) ? String(a?.unit) : null,
      pics: kind === "image" ? null : pics.length ? pics : null,
    });
    if (kind !== "image" && text.trim()) texts.push({ name, text, at: attachments.length - 1 });
  }
  return { attachments, texts };
}

// How a file is named to Kiki ("photo", "PDF", "PowerPoint file").
export const fileWord = (a: ChatAttachment) => (a.kind === "image" ? "photo" : a.kind === "pdf" ? "PDF" : `${a.type || "document"} file`);
