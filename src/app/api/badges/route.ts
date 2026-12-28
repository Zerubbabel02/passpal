import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { badgeStats } from "@/lib/badgeStats";
import { badgeKey, badgesFor, isBadgeKey, newBadges } from "@/lib/badges";

// Badges this student has earned but hasn't been told about (components/NewBadges.tsx). What they've seen is
// remembered in notify_sent, one row for each tier.
export async function GET() {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return NextResponse.json({ fresh: [] });
  const [{ data: p }, { data: told, error }] = await Promise.all([
    supabase.from("profiles").select("streak_best,xp").eq("id", user.id).maybeSingle(),
    db.from("notify_sent").select("key").eq("user_id", user.id).like("key", "badge:%"),
  ]);
  if (!p || error) return NextResponse.json({ fresh: [] }); // better to say nothing than to repeat old ones
  const list = badgesFor(await badgeStats(supabase, user.id, p));
  return NextResponse.json({ fresh: newBadges(list, (told ?? []).map((x) => x.key as string)) });
}

export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const body = await request.json().catch(() => ({}));
  const seen = (Array.isArray(body.seen) ? body.seen.slice(0, 9) : []) as { key?: unknown; tier?: unknown }[];
  const rows = [...new Set(seen.flatMap((b) => (isBadgeKey(b?.key) && [1, 2, 3, 4].includes(b.tier as number) ? [badgeKey(b.key, b.tier as number)] : [])))]
    .map((key) => ({ user_id: user.id, key }));
  if (!rows.length) return NextResponse.json({ ok: true });
  const { error } = (await adminClient()?.from("notify_sent").upsert(rows, { onConflict: "user_id,key", ignoreDuplicates: true })) ?? { error: true };
  return error ? fail("Couldn't save that.", 502) : NextResponse.json({ ok: true });
}
