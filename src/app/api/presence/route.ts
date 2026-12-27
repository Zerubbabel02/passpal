import { NextResponse } from "next/server";
import { authed, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { allowing, lagosHour, pushTo } from "@/lib/push";

const QUIET_FROM = 22, QUIET_TO = 7; // no "buddy online" pings late at night (Nigeria time)
const AWAY_MINUTES = 60;             // buddies hear about you only when you come back after at least this long away
const EVERY_MINUTES = 60;            // and each buddy hears about you at most once in this time, whatever happens

// Called when a student opens PassPal, and every few minutes while it's open. It notes when they were last
// active; if they had been away for an hour or more, their buddies get "Ada is online, challenge her?" on
// their phones. Only buddies who want these, and never late at night.
export async function POST() {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return NextResponse.json({ ok: true, sent: 0 });

  const { data: me } = await db.from("profiles").select("display_name,full_name,username,share_online,last_active_at").eq("id", user.id).maybeSingle();
  if (!me) return NextResponse.json({ ok: true, sent: 0 });
  const now = Date.now();
  await db.from("profiles").update({ last_active_at: new Date(now).toISOString() }).eq("id", user.id);
  const away = !me.last_active_at || now - new Date(me.last_active_at).getTime() >= AWAY_MINUTES * 60000;
  const h = lagosHour();
  if (!away || me.share_online === false || h >= QUIET_FROM || h < QUIET_TO) return NextResponse.json({ ok: true, sent: 0 });
  const name = me.display_name || (me.full_name || "").split(" ")[0] || me.username || "A buddy";

  const { data: fr } = await supabase.from("friendships").select("requester,addressee").eq("status", "accepted")
    .or(`requester.eq.${user.id},addressee.eq.${user.id}`).limit(50);
  const buddies = ((fr ?? []) as { requester: string; addressee: string }[]).map((f) => (f.requester === user.id ? f.addressee : f.requester));
  const wanting = await allowing(buddies, "notify_buddies");
  if (!wanting.length) return NextResponse.json({ ok: true, sent: 0 });

  // Skip buddies told about this student recently, then remember who we're telling now.
  const key = `online:${user.id}`;
  const since = new Date(now - EVERY_MINUTES * 60000).toISOString();
  const { data: recent } = await db.from("notify_sent").select("user_id").eq("key", key).in("user_id", wanting).gte("sent_at", since);
  const told = new Set(((recent ?? []) as { user_id: string }[]).map((r) => r.user_id));
  const to = wanting.filter((id) => !told.has(id));
  if (!to.length) return NextResponse.json({ ok: true, sent: 0 });
  await db.from("notify_sent").upsert(to.map((id) => ({ user_id: id, key, sent_at: new Date(now).toISOString() })));

  const sent = await pushTo(to, {
    kind: "buddy_online", title: `${name} is online 🟢`, body: `Challenge ${name} to a live quiz race now?`,
    url: `/challenge/new?buddy=${user.id}`, tag: `online-${user.id}`,
    actions: [{ action: "accept", title: "Challenge" }], acceptUrl: `/challenge/new?buddy=${user.id}`,
  }, { ttl: 900, urgency: "normal" });
  return NextResponse.json({ ok: true, sent });
}
