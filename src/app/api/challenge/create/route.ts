import { NextResponse } from "next/server";
import { getAI, NO_KEY, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { overPlan, planOf, takeUse, textProblem, type Use } from "@/lib/plan";
import { mostFor } from "@/lib/premium";
import { correctLetterOf, mixOptions, optionPairs, shuffle } from "@/lib/quiz";
import { NO_QUIZ_TEXT, challengeQuestions, declined, researchTopic, type ChallengeQ } from "@/lib/quizgen";
import { sendChallenge } from "@/lib/challenge";

// Up to 2 minutes: a topic quiz first researches the topic (sometimes on the web), and big challenges are
// written in parallel batches.
export const maxDuration = 120;

// Creates a buddy challenge (3 to 100 questions): from one of your quizzes, or Kiki writes fresh ones from your
// notes (big sets are written in parallel batches, see lib/quizgen.ts).
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const body = await request.json().catch(() => ({}));
  const opponentId = String(body.opponentId ?? "");
  const n = Math.max(3, Math.min(100, Number(body.n) || 5));
  let qtype: "objective" | "fill" = body.qtype === "fill" ? "fill" : "objective";
  let courseId: string | null = body.courseId || null;
  let title = String(body.title ?? "").trim().slice(0, 80);
  let questions: ChallengeQ[] = [];
  let use: Use | null = null; // a challenge from a quiz they already made uses no AI, so it isn't counted

  if (body.source === "quiz") {
    // From a quiz this student already made (their own questions, so RLS keeps others' private).
    const { data: set } = await supabase.from("cbt_sets").select("id,course_id,title,handouts(title),courses(code)").eq("id", body.setId).eq("user_id", user.id).maybeSingle();
    if (!set) return fail("That quiz wasn't found.", 404);
    const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
    courseId = set.course_id;
    title ||= set.title || one(set.handouts as { title: string } | { title: string }[] | null)?.title || `${one(set.courses as { code: string } | { code: string }[] | null)?.code ?? "Quiz"} challenge`;
    const { data: qs } = await supabase.from("cbt_questions").select("question_text,options,correct_answer,explanation").eq("cbt_set_id", set.id).not("options", "is", null);
    questions = shuffle((qs ?? []) as { question_text: string; options: unknown; correct_answer: string | null; explanation: string | null }[])
      .map((q) => ({ q, letter: correctLetterOf(q.options, q.correct_answer) }))
      .filter(({ letter }) => !!letter)
      .slice(0, n)
      .map(({ q, letter }) => mixOptions({ question_text: q.question_text, options: Object.fromEntries(optionPairs(q.options)), answer: letter, explanation: q.explanation ?? "" }, `${q.question_text} ${q.explanation ?? ""}`));
    qtype = "objective";
    if (questions.length < 3) return fail("That quiz needs at least 3 multiple-choice questions. Pick another one.");
  } else {
    // Kiki writes fresh questions from the chosen notes, or from any topic (a fact sheet first).
    const ai = getAI();
    if (!ai) return fail(NO_KEY, 503);
    const topic = String(body.topic ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
    const src = String(body.sourceText ?? "").trim();
    if (!topic && src.length < 40) return fail("Choose some notes first (at least a paragraph), or type a topic.");
    title ||= topic.slice(0, 80) || "Kiki's challenge";
    // Check the rival first: writing questions costs money, and create_challenge would only refuse them afterwards.
    const { data: isBuddy } = await supabase.rpc("are_friends", { a: user.id, b: opponentId });
    if (!isBuddy) return fail("You can only challenge your study buddies.");
    if (!(await withinLimit(user.id, "quiz"))) return fail(OVER_LIMIT, 429);
    const plan = await planOf(user.id); // Free and Premium limits
    const long = topic ? null : textProblem(plan, src);
    if (long) return overPlan(long, plan);
    use = await takeUse(user.id, "challenge", plan);
    if (use.over) return overPlan(use.over, plan);
    const m = Math.min(n, mostFor(plan).challenge);
    try {
      const material = topic ? (await researchTopic(ai, topic, Math.min(110, Math.max(30, m + 10)))).material : { text: src, files: [] };
      questions = await challengeQuestions(ai, material, { n: m, qtype });
    } catch (e) {
      await use.undo();
      return topic && declined(e) ? fail(NO_QUIZ_TEXT, 400) : fail(aiError(e), 502);
    }
    if (questions.length < 3) { await use.undo(); return fail("Kiki couldn't write enough questions from that. Try more notes.", 502); }
  }

  const r = await sendChallenge(supabase, user.id, { opponentId, qtype, courseId, title, questions, live: body.live === true });
  if ("error" in r) { await use?.undo(); return fail(r.error, 400); }
  return NextResponse.json({ id: r.id });
}
