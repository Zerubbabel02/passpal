import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { pushTo } from "@/lib/push";
import { firstName } from "@/lib/me";

// Share a whole handout set with some of your buddies: every part is shared, they see one card and get one notification.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const db = adminClient();
  if (!db) return fail("Sharing isn't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const setId = String(b.setId || "");
  const to = [...new Set<string>(Array.isArray(b.to) ? b.to.map(String) : [])].slice(0, 50);

  const { data: set } = await supabase.from("handout_sets").select("id,title,user_id").eq("id", setId).maybeSingle();
  if (!set || set.user_id !== user.id) return fail("You can only share items from your own library.", 403);
  const { data: fr } = await supabase.from("friendships").select("requester,addressee").eq("status", "accepted").or(`requester.eq.${user.id},addressee.eq.${user.id}`);
  const buddies = new Set((fr ?? []).map((f) => (f.requester === user.id ? f.addressee : f.requester)));
  const ok = to.filter((id) => buddies.has(id));
  if (!ok.length) return fail("Pick at least one buddy.");

  const { data: parts } = await supabase.from("handouts").select("id").eq("set_id", setId).eq("user_id", user.id);
  const ids = (parts ?? []).map((p) => p.id as string);
  if (!ids.length) return fail("This handout has no parts yet.");
  const { data: already } = await db.from("handout_shares").select("handout_id,to_user").in("handout_id", ids).in("to_user", ok);
  const has = new Set((already ?? []).map((a) => `${a.handout_id}|${a.to_user}`));
  const rows = ids.flatMap((handout_id) => ok.filter((u) => !has.has(`${handout_id}|${u}`)).map((to_user) => ({ handout_id, from_user: user.id, to_user })));
  if (rows.length) {
    const { error } = await db.from("handout_shares").insert(rows);
    if (error) return fail("Couldn't share it. Try again.", 502);
    const fresh = ok.filter((u) => !(already ?? []).some((a) => a.to_user === u));
    const { data: me } = await supabase.from("profiles").select("display_name,full_name,email").eq("id", user.id).maybeSingle();
    if (fresh.length) await pushTo(fresh, {
      kind: "share", title: `${firstName(me ?? { display_name: null, full_name: null, email: null })} shared something with you`,
      body: set.title, url: `/library/set/${setId}`, tag: `share-${setId}`,
    }).catch(() => 0);
  }
  return NextResponse.json({ shared: ok.length });
}
