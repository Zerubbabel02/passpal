import { NextResponse } from "next/server";
import { getAI, NO_KEY, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { correctLetterOf, optionPairs, shuffle } from "@/lib/quiz";
import { challengeQuestions, type ChallengeQ } from "@/lib/quizgen";
import { sendChallenge } from "@/lib/challenge";

export const maxDuration = 60;

// Creates a buddy challenge (3 to 100 questions): from one of your quizzes, or Kiki writes fresh ones from your
// notes (big sets are written in parallel batches, see lib/quizgen.ts).
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const body = await request.json().catch(() => ({}));
  const opponentId = String(body.opponentId ?? "");
  const n = Math.max(3, Math.min(100, Number(body.n) || 5));
  let qtype: "objective" | "fill" = body.qtype === "fill" ? "fill" : "objective";
  let courseId: string | null = body.courseId || null;
  let title = String(body.title ?? "").trim().slice(0, 80);
  let questions: ChallengeQ[] = [];

  if (body.source === "quiz") {
    // From a quiz this student already made (their own questions, so RLS keeps others' private).
    const { data: set } = await supabase.from("cbt_sets").select("id,course_id,handouts(title),courses(code)").eq("id", body.setId).eq("user_id", user.id).maybeSingle();
    if (!set) return fail("That quiz wasn't found.", 404);
    const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
    courseId = set.course_id;
    title ||= one(set.handouts as { title: string } | { title: string }[] | null)?.title || `${one(set.courses as { code: string } | { code: string }[] | null)?.code ?? "Quiz"} challenge`;
    const { data: qs } = await supabase.from("cbt_questions").select("question_text,options,correct_answer,explanation").eq("cbt_set_id", set.id).not("options", "is", null);
    questions = shuffle((qs ?? []) as { question_text: string; options: unknown; correct_answer: string | null; explanation: string | null }[])
      .map((q) => ({ q, letter: correctLetterOf(q.options, q.correct_answer) }))
      .filter(({ letter }) => !!letter)
      .slice(0, n)
      .map(({ q, letter }) => ({ question_text: q.question_text, options: Object.fromEntries(optionPairs(q.options)), answer: letter, explanation: q.explanation ?? "" }));
    qtype = "objective";
    if (questions.length < 3) return fail("That quiz needs at least 3 multiple-choice questions. Pick another one.");
  } else {
    // Kiki writes fresh questions from the chosen notes.
    const ai = getAI();
    if (!ai) return fail(NO_KEY, 503);
    const src = String(body.sourceText ?? "").trim();
    if (src.length < 40) return fail("Choose some notes first (at least a paragraph).");
    title ||= "Kiki's challenge";
    try {
      questions = await challengeQuestions(ai, { text: src.slice(0, 80000), files: [] }, { n, qtype });
    } catch (e) {
      return fail(aiError(e), 502);
    }
    if (questions.length < 3) return fail("Kiki couldn't write enough questions from that. Try more notes.", 502);
  }

  const r = await sendChallenge(supabase, user.id, { opponentId, qtype, courseId, title, questions, live: body.live === true });
  if ("error" in r) return fail(r.error, 400);
  return NextResponse.json({ id: r.id });
}
