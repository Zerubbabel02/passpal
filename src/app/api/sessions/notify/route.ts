import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { pushTo } from "@/lib/push";
import { firstName } from "@/lib/me";

// Tells the other person about a session request: the tutor when a student asks, the student when the tutor
// accepts or declines. The page calls this straight after saving. What gets sent depends on the booking as saved,
// never on what the page says, and each step of a booking notifies once, however often this is called.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const db = adminClient();
  if (!db) return fail("Notifications aren't switched on yet.", 503);
  const { bookingId } = await request.json().catch(() => ({}));

  const { data: b } = await supabase.from("bookings").select("id,student_id,tutor_id,status,courses(code)").eq("id", String(bookingId || "")).maybeSingle();
  if (!b) return fail("That session wasn't found.", 404);
  const asked = b.status === "requested" && b.student_id === user.id;
  const answered = (b.status === "accepted" || b.status === "declined") && b.tutor_id === user.id;
  if (!asked && !answered) return NextResponse.json({ sent: 0 });

  const to = asked ? b.tutor_id : b.student_id;
  const key = `session:${b.id}:${b.status}`;
  const { data: already } = await db.from("notify_sent").select("user_id").eq("user_id", to).eq("key", key).maybeSingle();
  if (already) return NextResponse.json({ sent: 0 });
  await db.from("notify_sent").upsert({ user_id: to, key, sent_at: new Date().toISOString() });

  const { data: me } = await supabase.from("profiles").select("display_name,full_name,email").eq("id", user.id).maybeSingle();
  const name = firstName(me ?? { display_name: null, full_name: null, email: null });
  const course = (Array.isArray(b.courses) ? b.courses[0] : b.courses) as { code: string } | null | undefined;
  const sent = await pushTo([to], {
    kind: "session", url: "/tutors/sessions", tag: `session-${b.id}`,
    title: asked ? `${name} wants a session` : b.status === "accepted" ? `${name} accepted your request` : `${name} declined your request`,
    body: asked ? `${course?.code ?? "General"}. Open PassPal to accept or decline.` : b.status === "accepted" ? "Open PassPal to see the details." : "You can ask another tutor from the Tutors tab.",
  }, { ttl: 86400 }).catch(() => 0);
  return NextResponse.json({ sent });
}
