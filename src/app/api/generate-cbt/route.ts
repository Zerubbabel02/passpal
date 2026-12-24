import { NextResponse } from "next/server";
import { getAI, NO_KEY, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { limitsOn, overPlan, planCheck, planOf } from "@/lib/plan";
import { MAX_QUESTIONS } from "@/lib/premium";
import { NO_QUIZ_TEXT, declined, practiceQuestions, researchTopic, saveQuiz, type Material } from "@/lib/quizgen";

// Up to 2 minutes: a topic quiz first researches the topic (sometimes on the web), and big challenges are
// written in parallel batches.
export const maxDuration = 120;

// Makes a practice quiz (CBT) from the student's own material, or from any topic they type (Kiki writes a fact
// sheet first, searching the web for current affairs), then saves it.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { sourceText, topic: rawTopic, courseId, handoutId, numQuestions, difficulty, questionType } = await request.json().catch(() => ({}));
  const topic = String(rawTopic ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  const src = String(sourceText ?? "").trim();
  if (!topic && src.length < 40) return fail("Add a bit more material first (at least a paragraph).");
  if (topic && topic.length < 3) return fail("Tell Kiki a bit more about the topic.");
  const theory = questionType === "theory";
  const diff = ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "mixed";
  if (!(await withinLimit(user.id, "quiz"))) return fail(OVER_LIMIT, 429);
  // Free and Premium (off until stage 5): quizzes a day, topic quizzes, and Free's 20-question cap.
  const plan = limitsOn() ? await planOf(user.id) : null;
  const over = plan && (await planCheck(user.id, topic ? "topic" : "quiz", plan));
  if (over) return overPlan(over);
  const n = Math.min(Number(numQuestions) || 10, plan ? MAX_QUESTIONS[plan] : Infinity);

  let questions: Record<string, unknown>[] = [];
  try {
    const material: Material = topic ? (await researchTopic(ai, topic, Math.min(60, Math.max(30, n * 2)))).material : { text: src, files: [] };
    questions = await practiceQuestions(ai, material, { n, theory, diff });
  } catch (e) {
    return topic && declined(e) ? fail(NO_QUIZ_TEXT, 400) : fail(aiError(e), 502);
  }
  if (!questions.length) return fail("Kiki couldn't make questions from that. Try adding more of your notes.", 502);
  try {
    const cbtSetId = await saveQuiz(supabase, user.id, { courseId: courseId || null, handoutId: topic ? null : handoutId || null, theory, diff, questions, title: topic || null });
    return NextResponse.json({ cbtSetId });
  } catch (e) {
    console.error("saving quiz failed:", (e as Error).message);
    return fail("Couldn't save the quiz. Try again.", 500);
  }
}
