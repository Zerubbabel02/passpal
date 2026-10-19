import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { recordPractice } from "@/lib/practice";

// Called once when a quiz is finished: marks the attempt complete, then adds time, streak and XP.
// Setting completed_at only if it is still empty means a double tap can't award XP twice.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const { attemptId, seconds, day } = await request.json().catch(() => ({}));

  const { data: a } = await supabase.from("cbt_attempts").update({ completed_at: new Date().toISOString() })
    .eq("id", attemptId).eq("user_id", user.id).is("completed_at", null).select("score,total").maybeSingle();
  if (!a) {
    const { data: p } = await supabase.from("profiles").select("streak_count,streak_best,xp").eq("id", user.id).maybeSingle();
    return NextResponse.json({ ok: true, already: true, streak: p?.streak_count ?? 0, best: p?.streak_best ?? 0, xp: p?.xp ?? 0 });
  }
  const r = await recordPractice(supabase, user.id, {
    xp: (a.score ?? 0) * 4 + 10, seconds: Number(seconds) || 0, day, kind: "quiz", text: `scored ${a.score}/${a.total} on a quiz`,
  });
  if (!r) return fail("Couldn't update your streak.", 500);
  return NextResponse.json({ ok: true, ...r });
}
