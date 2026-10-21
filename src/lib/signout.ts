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
// phone doesn't see their saved library, unfinished quiz or chat. Theme and comfort choices are kept.
// keepCaches: leave the app's own offline files alone (used by the offline page itself, which needs them).
export async function clearLocalData(opts: { keepCaches?: boolean } = {}) {
  try {
    await clearOffline();
    if (!opts.keepCaches && "caches" in window) for (const k of await caches.keys()) await caches.delete(k);
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("pp-quiz-") || k.startsWith("pp-essay-") || ["pp-saved", "pp-resume", "pp-chat-since", "pp-pk-tip"].includes(k)) localStorage.removeItem(k);
    }
    sessionStorage.clear();
  } catch {}
}
