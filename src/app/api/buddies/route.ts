import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { allowing, pushTo } from "@/lib/push";
import { firstName } from "@/lib/me";

// Tells someone's phone about a buddy request, or that theirs was accepted. The request itself is saved by the page;
// this only checks it really exists, and sends one notification per person and request a day.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { to, accepted } = await request.json().catch(() => ({}));
  const other = String(to || "");
  if (!/^[0-9a-f-]{36}$/i.test(other)) return fail("Who is it for?");
  const db = adminClient();
  if (!db) return NextResponse.json({ ok: true, sent: 0 });
  const { data: f } = await db.from("friendships").select("id").eq("requester", accepted ? other : user.id).eq("addressee", accepted ? user.id : other)
    .eq("status", accepted ? "accepted" : "pending").maybeSingle();
  if (!f || !(await allowing([other], "notify_buddies")).length) return NextResponse.json({ ok: true, sent: 0 });

  const key = `buddy:${user.id}`;
  const { data: told } = await db.from("notify_sent").select("sent_at").eq("user_id", other).eq("key", key).gte("sent_at", new Date(Date.now() - 86400000).toISOString()).maybeSingle();
  if (told && !accepted) return NextResponse.json({ ok: true, sent: 0 });
  await db.from("notify_sent").upsert({ user_id: other, key, sent_at: new Date().toISOString() });
  const { data: me } = await db.from("profiles").select("display_name,full_name").eq("id", user.id).maybeSingle();
  const name = firstName(me ?? { display_name: null, full_name: null });
  const sent = await pushTo([other], accepted
    ? { kind: "buddy", title: `${name} is now your study buddy`, body: "Challenge them to a quiz, or keep each other's streak alive.", url: "/buddies", tag: `buddy-${user.id}` }
    : { kind: "buddy", title: `${name} wants to be your study buddy`, body: "Open Study buddies to accept.", url: "/buddies", tag: `buddy-${user.id}` }, { ttl: 86400 }).catch(() => 0);
  return NextResponse.json({ ok: true, sent });
}
