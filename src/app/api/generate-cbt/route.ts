import { NextResponse } from "next/server";
import { getAI, NO_KEY, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { overPlan, planOf, takeUse, textProblem } from "@/lib/plan";
import { mostFor } from "@/lib/premium";
import { NO_QUIZ_TEXT, declined, factsFor, practiceQuestions, researchTopic, saveQuiz, type Material } from "@/lib/quizgen";

// Up to 2 minutes: a topic quiz first researches the topic (sometimes on the web), and big challenges are
// written in parallel batches.
export const maxDuration = 120;

// Makes a practice quiz (CBT) from the student's own material, or from any topic they type (Kiki writes a fact
// sheet first, searching the web for current affairs), then saves it.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { sourceText, title: rawTitle, parts: rawParts, topic: rawTopic, courseId, handoutId, numQuestions, difficulty, questionType } = await request.json().catch(() => ({}));
  const topic = String(rawTopic ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  const src = String(sourceText ?? "").trim();
  // Which parts of a long handout this quiz covers, so the student can see what's left (components/PartPicker.tsx).
  const parts = Array.isArray(rawParts) ? [...new Set(rawParts)].filter((x) => Number.isInteger(x) && x >= 0 && x < 100).slice(0, 100) as number[] : null;
  const title = String(rawTitle ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null; // sent when only some parts of a handout were picked
  if (!topic && src.length < 40) return fail("Add a bit more material first (at least a paragraph).");
  if (topic && topic.length < 3) return fail("Tell Kiki a bit more about the topic.");
  const theory = questionType === "theory";
  const diff = ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "mixed";
  if (!(await withinLimit(user.id, "quiz"))) return fail(OVER_LIMIT, 429);
  // Free and Premium limits: quizzes from notes, topic quizzes, and how many questions.
  const plan = await planOf(user.id), max = mostFor(plan)[theory ? "theory" : "objective"];
  const long = topic ? null : textProblem(plan, src);
  if (long) return overPlan(long, plan);
  const use = await takeUse(user.id, topic ? "topic" : "quiz", plan);
  if (use.over) return overPlan(use.over, plan);
  const n = Math.min(Number(numQuestions) || 10, max);

  let questions: Record<string, unknown>[] = [];
  try {
    const material: Material = topic ? (await researchTopic(ai, topic, factsFor(n))).material : { text: src, files: [] };
    questions = await practiceQuestions(ai, material, { n, theory, diff, max });
  } catch (e) {
    await use.undo();
    return topic && declined(e) ? fail(NO_QUIZ_TEXT, 400) : fail(aiError(e), 502);
  }
  if (!questions.length) { await use.undo(); return fail("Kiki couldn't make questions from that. Try adding more of your notes.", 502); }
  try {
    const cbtSetId = await saveQuiz(supabase, user.id, { courseId: courseId || null, handoutId: topic ? null : handoutId || null, theory, diff, questions, title: topic || title, parts: topic ? null : parts });
    return NextResponse.json({ cbtSetId });
  } catch (e) {
    await use.undo();
    console.error("saving quiz failed:", (e as Error).message);
    return fail("Couldn't save the quiz. Try again.", 500);
  }
}
