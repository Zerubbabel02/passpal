import "server-only";
import webpush from "web-push";
import { adminClient } from "@/lib/supabase/admin";

// Server-only: sends phone notifications (web push) and live signals. Never import from a "use client" file.

// What the service worker (public/sw.js) receives and shows.
export type PushKind = "invite" | "challenge" | "result" | "buddy_online" | "reminder" | "share" | "rep" | "session" | "premium" | "buddy" | "admin" | "test";
export type PushPayload = {
  kind: PushKind;
  title: string;
  body: string;
  url: string;                 // where tapping the notification opens
  tag?: string;                // a newer notification with the same tag replaces the older one
  challengeId?: string;
  acceptUrl?: string;          // the "Accept"/"Play" button
  actions?: { action: string; title: string }[];
  requireInteraction?: boolean; // stays on screen until answered (live invites, like an incoming call)
  vibrate?: number[];
  image?: string;
};

let ready: boolean | null = null;
function configured() {
  if (ready !== null) return ready;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  ready = !!(pub && priv);
  if (ready) webpush.setVapidDetails("https://passpal.ng", pub!, priv!);
  else console.error("VAPID keys are not set, so no phone notifications are sent.");
  return ready;
}

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string };

// Sends one notification to every phone/browser the students turned notifications on for.
// Only the browsers' real push services, so a student can't make our server call an address of their choosing.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
export function isPushAddress(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.test(u.hostname);
  } catch { return false; }
}

// ttl = seconds the push service keeps trying if the phone is off (a live invite is useless after 2 minutes).
// Returns how many devices accepted it. Dead subscriptions (uninstalled, permission removed) are deleted.
export async function pushTo(userIds: string[], payload: PushPayload, opts: { ttl?: number; urgency?: "high" | "normal" | "low" } = {}) {
  const db = adminClient();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!db || !ids.length || !configured()) return 0;
  const { data } = await db.from("push_subscriptions").select("endpoint,user_id,p256dh,auth").in("user_id", ids);
  const subs = ((data ?? []) as Sub[]).filter((s) => isPushAddress(s.endpoint));
  let ok = 0;
  const dead: string[] = [];
  const live: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
        { TTL: opts.ttl ?? 3600, urgency: opts.urgency ?? "normal", topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined });
      ok++;
      live.push(s.endpoint);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410 || code === 403) dead.push(s.endpoint);
      else console.error("push failed:", code, (e as Error).message);
    }
  }));
  if (dead.length) await db.from("push_subscriptions").delete().in("endpoint", dead);
  if (live.length) await db.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).in("endpoint", live);
  return ok;
}

// The students (from userIds) who allow a given kind of notification.
export async function allowing(userIds: string[], column: "notify_challenges" | "notify_buddies" | "reminder_on") {
  const db = adminClient();
  if (!db || !userIds.length) return [] as string[];
  const { data } = await db.from("profiles").select(`id,${column}`).in("id", userIds);
  return ((data ?? []) as unknown as Record<string, unknown>[]).filter((p) => p[column] !== false).map((p) => String(p.id));
}

// Sends a Realtime broadcast from the server (e.g. "declined" to a challenge's live channel), so open pages
// update straight away even when the action came from a notification button.
export async function broadcast(topic: string, event: string, payload: Record<string, unknown> = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return false;
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ messages: [{ topic, event, payload, private: true }] }),
  }).catch(() => null);
  return !!res?.ok;
}

// Nigeria time helpers (UTC+1, no daylight saving).
export const lagosNow = () => new Date(Date.now() + 3600000);
export const lagosDay = () => lagosNow().toISOString().slice(0, 10);
export const lagosHour = () => lagosNow().getUTCHours();
