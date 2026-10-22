import { NextResponse } from "next/server";
import { getAI, NO_KEY, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { practiceQuestions, saveQuiz } from "@/lib/quizgen";

export const maxDuration = 60;

// Makes a practice quiz (CBT) only from the student's own material, then saves it.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { sourceText, courseId, handoutId, numQuestions, difficulty, questionType } = await request.json().catch(() => ({}));
  const src = String(sourceText ?? "").trim();
  if (src.length < 40) return fail("Add a bit more material first (at least a paragraph).");
  const theory = questionType === "theory";
  const diff = ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "mixed";

  let questions: Record<string, unknown>[] = [];
  try {
    questions = await practiceQuestions(ai, { text: src, files: [] }, { n: Number(numQuestions) || 10, theory, diff });
  } catch (e) {
    return fail(aiError(e), 502);
  }
  if (!questions.length) return fail("Kiki couldn't make questions from that. Try adding more of your notes.", 502);
  try {
    const cbtSetId = await saveQuiz(supabase, user.id, { courseId: courseId || null, handoutId: handoutId || null, theory, diff, questions });
    return NextResponse.json({ cbtSetId });
  } catch (e) {
    return fail((e as Error).message, 500);
  }
}
