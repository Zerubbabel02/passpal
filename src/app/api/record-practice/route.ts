import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { recordPractice } from "@/lib/practice";
import { correctLetterOf } from "@/lib/quiz";
import { quizXp } from "@/lib/rules";

type QRow = { options: unknown; correct_answer: string | null; cbt_set_id: string };
type AnsRow = { cbt_question_id: string; selected_answer: string | null; cbt_questions: QRow | QRow[] | null };

// Called once when a quiz is finished: marks the attempt complete, then adds time, streak and XP.
// Setting completed_at only if it is still empty means a double tap can't award XP twice. The score used for
// XP is worked out here from the saved answers, not taken from what the phone reported.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { attemptId, seconds, day } = await request.json().catch(() => ({}));
  if (typeof attemptId !== "string") return fail("Missing quiz attempt.");

  const { data: a } = await supabase.from("cbt_attempts").update({ completed_at: new Date().toISOString() })
    .eq("id", attemptId).eq("user_id", user.id).is("completed_at", null).select("cbt_set_id,total,cbt_sets(course_id)").maybeSingle();
  if (!a) {
    const { data: p } = await supabase.from("profiles").select("streak_count,streak_best,xp").eq("id", user.id).maybeSingle();
    return NextResponse.json({ ok: true, already: true, streak: p?.streak_count ?? 0, best: p?.streak_best ?? 0, xp: p?.xp ?? 0 });
  }

  const { data: rows } = await supabase.from("cbt_attempt_answers")
    .select("cbt_question_id,selected_answer,cbt_questions(options,correct_answer,cbt_set_id)").eq("attempt_id", attemptId);
  const seen = new Set<string>();
  let score = 0;
  for (const r of (rows ?? []) as AnsRow[]) {
    const q = Array.isArray(r.cbt_questions) ? r.cbt_questions[0] : r.cbt_questions;
    if (!q || q.cbt_set_id !== a.cbt_set_id || !q.options || seen.has(r.cbt_question_id)) continue;
    seen.add(r.cbt_question_id);
    if ((r.selected_answer ?? "").trim().toUpperCase() === correctLetterOf(q.options, q.correct_answer)) score++;
  }

  // The same quiz again pays for getting better, not for repeating it.
  const { data: before } = await supabase.from("cbt_attempts").select("score").eq("user_id", user.id).eq("cbt_set_id", a.cbt_set_id)
    .neq("id", attemptId).not("completed_at", "is", null).order("score", { ascending: false, nullsFirst: false }).limit(1);
  const r = await recordPractice(user.id, {
    key: `quiz:${attemptId}`, xp: quizXp(score, before?.length ? before[0].score ?? 0 : null), seconds: Number(seconds) || 0, day, kind: "quiz", text: `scored ${score}/${a.total} on a quiz`,
    courseId: (Array.isArray(a.cbt_sets) ? a.cbt_sets[0] : a.cbt_sets as { course_id: string | null } | null)?.course_id ?? null,
  });
  if (!r) return fail("Couldn't update your streak.", 500);
  return NextResponse.json({ ok: true, ...r });
}
