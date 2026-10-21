import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { pushTo } from "@/lib/push";
import { firstName } from "@/lib/me";

// Share an item from My library with some of your buddies. Only accepted buddies can receive it, and only
// they see it. They get a notification ("Ada shared CS 324 notes with you").
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const db = adminClient();
  if (!db) return fail("Sharing isn't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const handoutId = String(b.handoutId || "");
  const to = [...new Set<string>(Array.isArray(b.to) ? b.to.map(String) : [])].slice(0, 50);

  const { data: h } = await supabase.from("handouts").select("id,title,user_id").eq("id", handoutId).maybeSingle();
  if (!h || h.user_id !== user.id) return fail("You can only share items from your own library.", 403);
  const { data: fr } = await supabase.from("friendships").select("requester,addressee").eq("status", "accepted")
    .or(`requester.eq.${user.id},addressee.eq.${user.id}`);
  const buddies = new Set((fr ?? []).map((f) => (f.requester === user.id ? f.addressee : f.requester)));
  const ok = to.filter((id) => buddies.has(id));
  if (!ok.length) return fail("Pick at least one buddy.");

  const { data: already } = await db.from("handout_shares").select("to_user").eq("handout_id", h.id).in("to_user", ok);
  const fresh = ok.filter((id) => !(already ?? []).some((a) => a.to_user === id));
  if (fresh.length) {
    const { error } = await db.from("handout_shares").insert(fresh.map((id) => ({ handout_id: h.id, from_user: user.id, to_user: id })));
    if (error) return fail("Couldn't share it. Try again.", 502);
    const { data: me } = await supabase.from("profiles").select("display_name,full_name,email").eq("id", user.id).maybeSingle();
    await pushTo(fresh, {
      kind: "share", title: `${firstName(me ?? { display_name: null, full_name: null, email: null })} shared something with you`,
      body: h.title, url: `/library/item/${h.id}?k=h`, tag: `share-${h.id}`,
    }).catch(() => 0);
  }
  return NextResponse.json({ shared: ok.length });
}
