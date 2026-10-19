// Clears what PassPal keeps on this device for the signed-in student, so the next person on a shared
// phone doesn't see their saved handouts, unfinished quiz or chat. Theme and comfort choices are kept.
export async function clearLocalData() {
  try {
    if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("pp-quiz-") || k.startsWith("pp-essay-") || ["pp-saved", "pp-resume", "pp-chat-since", "pp-pk-tip"].includes(k)) localStorage.removeItem(k);
    }
    sessionStorage.clear();
  } catch {}
}
