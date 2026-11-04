import { clearOffline } from "@/lib/offline";

// Who last used PassPal on this phone ({ name, avatar, email }), for "Welcome back, Ada!" on the sign-in page.
// Kept on sign-out on purpose; "Not you?" removes it.
export const LAST_KEY = "pp-last";
export type LastStudent = { name: string; avatar: string | null; email: string | null };
export function lastStudent(): LastStudent | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) || "null");
    return v && typeof v.name === "string" && v.name ? v : null;
  } catch { return null; }
}
export function forgetLastStudent() {
  try { localStorage.removeItem(LAST_KEY); } catch {}
}

// Clears what PassPal keeps on this device for the signed-in student, so the next person on a shared
// phone doesn't see their saved library, unfinished quiz or chat, Recent files or the pages they stopped on.
// Theme and comfort choices are kept.
// The service worker's cache is left alone: it only holds public files (the offline page, scripts, pdf.js),
// never anyone's pages, and the offline page stops working without them.
export async function clearLocalData() {
  try {
    await clearOffline();
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("pp-quiz-") || k.startsWith("pp-essay-") || k.startsWith("pp-page-") || k.startsWith("pp-set-") || ["pp-recent", "pp-saved", "pp-resume", "pp-chat-since", "pp-chat", "pp-pk-tip"].includes(k)) localStorage.removeItem(k);
    }
    sessionStorage.clear();
  } catch {}
}
