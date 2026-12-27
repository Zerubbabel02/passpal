import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, getAI, NO_KEY, textOf, parseJson, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { overPlan, planOf, takeUse, textProblem } from "@/lib/plan";
import { READ, handoutParts } from "@/lib/parts";

export const maxDuration = 60;

const Essay = z.object({
  question_text: z.string(),
  points: z.array(z.object({ point: z.string(), marks: z.number() })),
});

// Writes one theory question with a marking guide, from the student's material.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { sourceText, courseId, handoutId, difficulty } = await request.json().catch(() => ({}));
  const src = String(sourceText ?? "").trim();
  if (src.length < 40) return fail("Add a bit more material first (at least a paragraph).");
  const diff = ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "medium";
  if (!(await withinLimit(user.id, "essay"))) return fail(OVER_LIMIT, 429);
  const plan = await planOf(user.id), long = textProblem(plan, src); // Free and Premium limits
  if (long) return overPlan(long, plan);
  const use = await takeUse(user.id, "essay", plan);
  if (use.over) return overPlan(use.over, plan);

  // One question comes from one part of a long handout, a different one each time, so every part gets its turn.
  const parts = src.length > READ ? handoutParts(src) : [];
  const text = parts.length ? parts[Math.floor(Math.random() * parts.length)].text : src;

  const prompt = `You are writing ONE theory exam question for a Nigerian university student, at ${diff} difficulty, using ONLY the source material below.
Also write the marking guide as 2 to 5 gradeable points, each with its marks. The marks should add up to 10 (or 15 or 20 for a big question).
Each point is a short instruction to the marker, e.g. "Defines a DFA correctly".

Source material:
"""
${text}
"""`;

  let q: z.infer<typeof Essay>;
  try {
    const msg = await ai.messages.parse({
      model: MODEL,
      max_tokens: 6000,
      messages: [{ role: "user", content: prompt }],
      output_config: { ...effort("low"), format: zodOutputFormat(Essay) },
    });
    q = msg.parsed_output ?? parseJson<z.infer<typeof Essay>>(textOf(msg));
  } catch (e) {
    await use.undo();
    return fail(aiError(e), 502);
  }
  if (!q?.question_text || !q.points?.length) { await use.undo(); return fail("Kiki couldn't write a question from that. Try adding more notes.", 502); }

  const max = q.points.reduce((s, p) => s + (Number(p.marks) || 0), 0) || 10;
  const guide = q.points.map((p, i) => `${i + 1}. ${p.point} (${Number(p.marks) || 0} marks)`).join("\n");
  const { data: row, error } = await supabase.from("essay_questions").insert({
    user_id: user.id, course_id: courseId || null, handout_id: handoutId || null, question_text: q.question_text, max_marks: max, marking_guide: guide,
  }).select("id").single();
  if (error) { await use.undo(); console.error("saving question failed:", error.message); return fail("Couldn't save the question. Try again.", 500); }
  return NextResponse.json({ essayQuestionId: row.id });
}
