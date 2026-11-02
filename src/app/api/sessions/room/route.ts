import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { adminClient } from "@/lib/supabase/admin";
import { firstName } from "@/lib/me";
import { createRoom, joinToken, roomsOn } from "@/lib/daily";
import { ROOM_AFTER_MS, roomWindowOpen, sessionEnd } from "@/lib/sessions";

// Are in-app rooms switched on? (Only once a Daily key is set; the Join button stays off until then.)
export async function GET() {
  return NextResponse.json({ on: roomsOn() });
}

// Join an online session: makes its private room the first time, and gives this person a pass that stops working
// when the room closes. Only the two people in the session, only from 10 minutes before until 30 minutes after.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const db = adminClient();
  if (!db || !roomsOn()) return fail("In-app calls aren't switched on yet.", 503);
  const { bookingId } = await request.json().catch(() => ({}));
  const { data: b } = await supabase.from("bookings").select("id,student_id,tutor_id,status,mode,starts_at,minutes,room_name,room_url,student_joined_at,tutor_joined_at").eq("id", String(bookingId || "")).maybeSingle();
  if (!b) return fail("That session wasn't found.", 404);
  if (b.status !== "accepted" || b.mode !== "online" || !roomWindowOpen(b)) return fail("The room opens 10 minutes before the session and closes 30 minutes after it ends.", 409);
  const closesAt = sessionEnd(b) + ROOM_AFTER_MS;
  try {
    let { room_name: name, room_url: url } = b;
    if (!name || !url) {
      if (!(await withinLimit(user.id, "room"))) return fail(OVER_LIMIT, 429);
      const room = await createRoom(closesAt);
      // Two people can arrive together: only the first room made is kept.
      const { data: kept } = await db.from("bookings").update({ room_name: room.name, room_url: room.url }).eq("id", b.id).is("room_name", null).select("room_name,room_url").maybeSingle();
      if (kept) { name = kept.room_name; url = kept.room_url; }
      else {
        const { data: now } = await db.from("bookings").select("room_name,room_url").eq("id", b.id).single();
        name = now?.room_name ?? room.name; url = now?.room_url ?? room.url;
      }
    }
    const { data: me } = await supabase.from("profiles").select("display_name,full_name,email").eq("id", user.id).maybeSingle();
    const token = await joinToken(name!, user.id, firstName(me ?? { display_name: null, full_name: null, email: null }), closesAt);
    const col = b.tutor_id === user.id ? "tutor_joined_at" : "student_joined_at";
    if (!b[col]) await db.from("bookings").update({ [col]: new Date().toISOString() }).eq("id", b.id);
    return NextResponse.json({ url: `${url}?t=${encodeURIComponent(token)}` });
  } catch (e) {
    console.error("room failed:", (e as Error).message);
    return fail("Couldn't open the room. Try again, or ask your tutor for a Google Meet link.", 502);
  }
}
