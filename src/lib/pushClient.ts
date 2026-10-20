"use client";
import { isInstalled, osOf } from "@/lib/install";

// Phone notifications in the browser. States:
//   unsupported   this browser can't do it
//   needs-install iPhone/iPad: only works in the installed app (Share > Add to Home Screen), iOS 16.4+
//   blocked       the student said no; only the browser/phone settings can undo that
//   off           allowed to ask, or allowed but this device isn't set up
//   on            this device will get notifications
export type PushState = "unsupported" | "needs-install" | "blocked" | "off" | "on";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

function keyBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

// The service worker only runs on the live site; don't wait forever for it in development.
async function registration() {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined") return "unsupported";
  if (osOf() === "ios" && !isInstalled()) return "needs-install";
  if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator) || !KEY) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub ? "on" : "off";
}

async function save(sub: PushSubscription, remove = false) {
  const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: sub.toJSON(), remove }) }).catch(() => null);
  return !!res?.ok;
}

// Asks permission (the browser's own pop-up) and sets this device up. Must run from a tap.
export async function enablePush(): Promise<PushState> {
  const now = await pushState();
  if (now === "unsupported" || now === "needs-install" || now === "blocked") return now;
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "blocked" : "off";
  const reg = await registration();
  if (!reg) return "unsupported";
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) }).catch(() => null);
  if (!sub || !(await save(sub))) return "off";
  return "on";
}

// Stops notifications on this device (and tells the server to forget it). everywhere: on all the student's
// devices too ("sign out of all devices"). Must run while still signed in.
export async function disablePush(opts: { everywhere?: boolean } = {}) {
  if (opts.everywhere) {
    await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ removeAll: true }) }).catch(() => null);
  }
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  if (!opts.everywhere) await save(sub, true);
  await sub.unsubscribe().catch(() => {});
}

// Once per visit: make sure this device's notifications go to whoever is signed in now.
export async function syncPush() {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return;
  try { if (sessionStorage.getItem("pp-push-sync")) return; sessionStorage.setItem("pp-push-sync", "1"); } catch {}
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (sub) await save(sub);
}
