import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, getAI, NO_KEY, textOf, parseJson, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { recordPractice } from "@/lib/practice";

export const maxDuration = 60;

const Marked = z.object({
  marks_awarded: z.number(),
  feedback: z.string(),
  breakdown: z.array(z.object({ point: z.string(), awarded: z.number(), max: z.number() })),
});

// Marks a typed (or photographed, already transcribed) answer strictly against the marking guide.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { essayQuestionId, answerText, seconds, day } = await request.json().catch(() => ({}));
  const answer = String(answerText ?? "").trim();
  if (answer.length < 5) return fail("Write your answer first.");
  const { data: q } = await supabase.from("essay_questions").select("question_text, max_marks, marking_guide, course_id").eq("id", essayQuestionId).maybeSingle();
  if (!q) return fail("Question not found.", 404);
  const max = q.max_marks || 10;
  if (!(await withinLimit(user.id, "essay"))) return fail(OVER_LIMIT, 429);

  const prompt = `You are marking a Nigerian university student's exam answer, strictly using the marking guide. Be fair but firm; award marks only for points actually made.

Question: ${q.question_text}
Max marks: ${max}
Marking guide:
${q.marking_guide}

Student's answer:
"""
${answer.slice(0, 12000)}
"""

Return the total marks, a breakdown with one entry per marking-guide point (point, awarded, max), and feedback: 2 or 3 encouraging sentences that say exactly what to add for full marks. Speak to the student as "you".`;

  let r: z.infer<typeof Marked>;
  try {
    const msg = await ai.messages.parse({
      model: MODEL,
      max_tokens: 6000,
      messages: [{ role: "user", content: prompt }],
      output_config: { ...effort("medium"), format: zodOutputFormat(Marked) },
    });
    r = msg.parsed_output ?? parseJson<z.infer<typeof Marked>>(textOf(msg));
  } catch (e) {
    return fail(aiError(e), 502);
  }

  const marks = Math.max(0, Math.min(Math.round(Number(r.marks_awarded) || 0), max));
  const { data: sub, error } = await supabase.from("essay_submissions").insert({
    user_id: user.id, essay_question_id: essayQuestionId, answer_text: answer, marks_awarded: marks, feedback: r.feedback, breakdown: r.breakdown ?? [],
  }).select("id").single();
  if (error) { console.error("saving marks failed:", error.message); return fail("Couldn't save your marks. Try again.", 500); }

  await recordPractice(user.id, {
    key: `essay:${sub.id}`, xp: 10 + Math.round((20 * marks) / max), seconds: Number(seconds) || 0, day, kind: "essay", text: `scored ${marks}/${max} on an essay`, courseId: q.course_id ?? null,
  });
  return NextResponse.json({ submissionId: sub.id });
}
