import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, getAI, NO_KEY, textOf, parseJson, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";

export const maxDuration = 60;

const Objective = z.object({
  questions: z.array(z.object({
    question_text: z.string(),
    options: z.object({ A: z.string(), B: z.string(), C: z.string(), D: z.string() }),
    correct_answer: z.enum(["A", "B", "C", "D"]),
    explanation: z.string(),
    topic_tag: z.string(),
  })),
});
const Theory = z.object({
  questions: z.array(z.object({
    question_text: z.string(),
    max_marks: z.number(),
    marking_guide: z.string(),
    topic_tag: z.string(),
  })),
});

// Makes a practice quiz (CBT) only from the student's own material, then saves it.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { sourceText, courseId, handoutId, numQuestions, difficulty, questionType } = await request.json().catch(() => ({}));
  const src = String(sourceText ?? "").trim();
  if (src.length < 40) return fail("Add a bit more material first (at least a paragraph).");
  const n = Math.max(3, Math.min(30, Number(numQuestions) || 10));
  const theory = questionType === "theory";
  const diff = ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "mixed";

  const prompt = `You are setting a ${theory ? "theory" : "CBT"} practice test for a Nigerian university student.
Create exactly ${n} ${theory ? "theory (essay-style) questions" : "objective multiple-choice questions with options A to D and exactly one correct answer"}.
Difficulty: ${diff === "mixed" ? "a mix of easy, medium and hard" : diff}.
Use ONLY the source material below. Do not add facts that are not in it.
${theory ? "For each question give max_marks (5 to 15) and a marking_guide: a short numbered list of the points a strong answer must cover, with the marks for each point." :
"Make wrong options plausible. For each question give a one or two sentence explanation of why the answer is right."}
topic_tag is a short topic name (2 to 4 words) from the material, so the student can see which topics they are weak in.

Source material:
"""
${src.slice(0, 40000)}
"""`;

  let questions: Record<string, unknown>[] = [];
  try {
    const msg = await ai.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      messages: [{ role: "user", content: prompt }],
      output_config: { ...effort("low"), format: zodOutputFormat(theory ? Theory : Objective) },
    });
    const parsed = msg.parsed_output ?? parseJson<{ questions: Record<string, unknown>[] }>(textOf(msg));
    questions = (parsed?.questions ?? []) as Record<string, unknown>[];
  } catch (e) {
    return fail(aiError(e), 502);
  }
  if (!questions.length) return fail("Kiki couldn't make questions from that. Try adding more of your notes.", 502);

  const { data: set, error: setErr } = await supabase.from("cbt_sets").insert({
    user_id: user.id, course_id: courseId || null, handout_id: handoutId || null,
    question_type: theory ? "theory" : "objective", difficulty: diff, num_questions: questions.length,
  }).select("id").single();
  if (setErr) return fail(setErr.message, 500);

  const rows = questions.map((q, i) => theory
    ? { cbt_set_id: set.id, order_index: i, question_text: String(q.question_text), options: null,
        correct_answer: `${Number(q.max_marks) || 10} marks`, explanation: String(q.marking_guide ?? ""), topic_tag: String(q.topic_tag ?? "") }
    : { cbt_set_id: set.id, order_index: i, question_text: String(q.question_text), options: q.options,
        correct_answer: String(q.correct_answer), explanation: String(q.explanation ?? ""), topic_tag: String(q.topic_tag ?? "") });
  const { error: qErr } = await supabase.from("cbt_questions").insert(rows);
  if (qErr) return fail(qErr.message, 500);
  return NextResponse.json({ cbtSetId: set.id });
}
