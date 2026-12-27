import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { pushTo } from "@/lib/push";

// "Send me a test notification" in Settings: proves this phone can receive them.
export async function POST() {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const sent = await pushTo([user.id], {
    kind: "test", title: "Kiki here! 🦜", body: "Notifications work. I'll tell you about challenges, buddies and your streak.",
    url: "/me/settings/notifications", tag: "test",
  }, { ttl: 300, urgency: "high" });
  if (!sent) return fail("No phone got it. Turn notifications on first, then try again.", 404);
  return NextResponse.json({ ok: true, sent });
}
