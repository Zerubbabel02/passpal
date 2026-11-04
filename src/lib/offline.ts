"use client";
// Library items saved on this phone (IndexedDB), with their original PDF or photo, so My library opens with no
// connection. Your own uploads are saved automatically; anything else has a "Save offline" button.
// Wiped on sign-out and when a different student signs in on the same phone (see lib/signout.ts).
export type OfflineItem = {
  key: string; id: string; k: "h" | "p"; title: string; text: string; code?: string | null; type?: string | null;
  from?: string | null; own: boolean; fileId?: string | null; mime?: string | null; blob?: Blob | null; size: number; savedAt: number;
  origin?: "school" | "buddy" | null; // your copy came from the School library or a buddy (null: your own upload)
};
const DB = "passpal", STORE = "items";
export const offlineKey = (k: string, id: string) => `${k}:${id}`;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "key" }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally { db.close(); }
}

export async function putOffline(item: Omit<OfflineItem, "key" | "size" | "savedAt">) {
  const full: OfflineItem = { ...item, key: offlineKey(item.k, item.id), size: (item.blob?.size ?? 0) + item.text.length * 2, savedAt: Date.now() };
  // A saved PDF needs the PDF reader offline too: load it now, so the service worker keeps a copy.
  if (item.mime === "application/pdf") import("@/lib/pdf").then((m) => m.pdfjs()).catch(() => {});
  try { await run("readwrite", (s) => s.put(full)); return true; } catch { return false; }
}
export async function getOffline(k: string, id: string): Promise<OfflineItem | null> {
  try { return (await run("readonly", (s) => s.get(offlineKey(k, id)))) ?? null; } catch { return null; }
}
export async function removeOffline(k: string, id: string) {
  try { await run("readwrite", (s) => s.delete(offlineKey(k, id))); } catch {}
}
export async function listOffline(): Promise<OfflineItem[]> {
  migrateOld();
  try { return ((await run("readonly", (s) => s.getAll())) as OfflineItem[]).sort((a, b) => b.savedAt - a.savedAt); } catch { return []; }
}
export async function offlineKeys(): Promise<Set<string>> {
  try { return new Set(((await run("readonly", (s) => s.getAllKeys())) as string[])); } catch { return new Set(); }
}
export async function offlineUsage(): Promise<{ count: number; bytes: number }> {
  const all = await listOffline();
  return { count: all.length, bytes: all.reduce((n, x) => n + (x.size || 0), 0) };
}
export function clearOffline(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.deleteDatabase(DB);
      r.onsuccess = r.onerror = r.onblocked = () => resolve();
    } catch { resolve(); }
  });
}

// Handouts saved by the older version of the app (text only, in localStorage) move into the new store once.
function migrateOld() {
  try {
    const old = JSON.parse(localStorage.getItem("pp-saved") || "null") as { id: string; k: string; title: string; text: string; code?: string | null }[] | null;
    if (!old) return;
    localStorage.removeItem("pp-saved");
    for (const o of old) putOffline({ id: o.id, k: o.k === "p" ? "p" : "h", title: o.title, text: o.text, code: o.code ?? null, own: o.k !== "p" });
  } catch {}
}

export const mb = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
