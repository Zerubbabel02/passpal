import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, getAI, NO_KEY, textOf, parseJson, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { correctLetterOf, optionPairs, shuffle } from "@/lib/quiz";
import { allowing, pushTo } from "@/lib/push";

export const maxDuration = 60;

type Q = { question_text: string; options: Record<string, string> | null; answer: string; accept?: string[]; explanation?: string };

const Objective = z.object({ questions: z.array(z.object({
  question_text: z.string(), options: z.object({ A: z.string(), B: z.string(), C: z.string(), D: z.string() }),
  correct_answer: z.enum(["A", "B", "C", "D"]), explanation: z.string(),
})) });
const Fill = z.object({ questions: z.array(z.object({
  sentence: z.string(), answer: z.string(), also_accept: z.array(z.string()), explanation: z.string(),
})) });

// Creates a buddy challenge: questions come from one of your quizzes, or Kiki writes fresh ones from your notes.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const body = await request.json().catch(() => ({}));
  const opponentId = String(body.opponentId ?? "");
  const n = Math.max(3, Math.min(15, Number(body.n) || 5));
  let qtype: "objective" | "fill" = body.qtype === "fill" ? "fill" : "objective";
  let courseId: string | null = body.courseId || null;
  let title = String(body.title ?? "").trim().slice(0, 80);
  let questions: Q[] = [];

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
    const prompt = qtype === "fill"
      ? `Write exactly ${n} fill-in-the-gap questions for a friendly quiz battle between two Nigerian university students, using ONLY the material below.
Each "sentence" is one clear sentence from the material with the key term replaced by "____" (exactly one gap). "answer" is the missing word or short phrase (1 to 3 words) that the material uses. "also_accept" lists other correct ways to write it (e.g. abbreviations, singular/plural) or is empty. "explanation" is one short sentence.`
      : `Write exactly ${n} multiple-choice questions (options A to D, exactly one correct) for a friendly quiz battle between two Nigerian university students, using ONLY the material below. Make wrong options plausible. "explanation" is one short sentence.`;
    try {
      const msg = await ai.messages.parse({
        model: MODEL, max_tokens: 8000,
        messages: [{ role: "user", content: `${prompt}\n\nMaterial:\n"""\n${src.slice(0, 30000)}\n"""` }],
        output_config: { ...effort("low"), format: zodOutputFormat(qtype === "fill" ? Fill : Objective) },
      });
      const parsed = (msg.parsed_output ?? parseJson(textOf(msg))) as { questions: Record<string, unknown>[] };
      questions = (parsed?.questions ?? []).slice(0, n).map((q) => qtype === "fill"
        ? { question_text: String(q.sentence), options: null, answer: String(q.answer).slice(0, 80), accept: ((q.also_accept as string[]) ?? []).slice(0, 5), explanation: String(q.explanation ?? "") }
        : { question_text: String(q.question_text), options: q.options as Record<string, string>, answer: String(q.correct_answer), explanation: String(q.explanation ?? "") });
    } catch (e) {
      return fail(aiError(e), 502);
    }
    if (questions.length < 3) return fail("Kiki couldn't write enough questions from that. Try more notes.", 502);
  }

  const { data: id, error } = await supabase.rpc("create_challenge", {
    p_opponent: opponentId, p_qtype: qtype, p_course: courseId, p_title: title, p_questions: questions,
  });
  if (error || !id) return fail(error?.message?.includes("buddies") ? "You can only challenge your study buddies." : "Couldn't create the challenge. Try again.", 400);

  // Ring the buddy's phone. A live invite is urgent and stays on screen like an incoming call (and is useless
  // after 2 minutes); a take-turns challenge is a normal notification that keeps for the 12 hours.
  if (await allowing([opponentId], "notify_challenges").then((x) => x.length)) {
    const { data: me } = await supabase.from("profiles").select("display_name,full_name,username").eq("id", user.id).maybeSingle();
    const name = me?.display_name || (me?.full_name || "").split(" ")[0] || me?.username || "A buddy";
    const live = body.live === true;
    await pushTo([opponentId], live ? {
      kind: "invite", title: `⚡ ${name} is challenging you!`, body: `Live quiz race: ${questions.length} questions${title ? ` · ${title}` : ""}. Tap to play now.`,
      url: `/challenge/${id}?live=1`, acceptUrl: `/challenge/${id}?live=1`, challengeId: String(id), tag: `challenge-${id}`,
      actions: [{ action: "accept", title: "Accept" }, { action: "decline", title: "Decline" }],
      requireInteraction: true, vibrate: [600, 300, 600, 300, 600, 300, 600],
    } : {
      kind: "challenge", title: `${name} challenged you 🎯`, body: `${questions.length} questions${title ? ` · ${title}` : ""}. You have 12 hours to play your turn.`,
      url: `/challenge/${id}`, acceptUrl: `/challenge/${id}`, challengeId: String(id), tag: `challenge-${id}`,
      actions: [{ action: "accept", title: "Play" }, { action: "decline", title: "Decline" }],
    }, live ? { ttl: 120, urgency: "high" } : { ttl: 12 * 3600, urgency: "normal" });
  }
  return NextResponse.json({ id });
}
