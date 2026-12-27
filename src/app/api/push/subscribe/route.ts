import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { isPushAddress } from "@/lib/push";

// Saves this phone/browser's notification address for the signed-in student (or forgets it).
// The same browser always belongs to whoever is signed in on it now, so a shared phone never
// gets the previous student's notifications.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("Notifications aren't set up on the server yet.", 503);
  const { subscription, remove, removeAll } = await request.json().catch(() => ({}));
  if (removeAll === true) {
    // "Sign out of all devices": no device keeps getting this student's notifications.
    await db.from("push_subscriptions").delete().eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  }
  const endpoint = String(subscription?.endpoint ?? "");
  if (!/^https:\/\/[^\s]{10,800}$/.test(endpoint)) return fail("That isn't a notification address.");

  if (remove) {
    await db.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  }
  if (!isPushAddress(endpoint)) return fail("That isn't a notification address.");
  const p256dh = String(subscription?.keys?.p256dh ?? ""), auth = String(subscription?.keys?.auth ?? "");
  if (!p256dh || !auth || p256dh.length > 200 || auth.length > 100) return fail("That isn't a notification address.");
  const { error } = await db.from("push_subscriptions").upsert({
    endpoint, user_id: user.id, p256dh, auth, user_agent: (request.headers.get("user-agent") ?? "").slice(0, 200),
  });
  if (error) return fail("Couldn't save that. Try again.", 500);
  return NextResponse.json({ ok: true });
}
