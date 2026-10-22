import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, parseJson, textOf } from "@/lib/ai";

// Kiki writes questions only from the student's own material: text (typed notes, a typed PDF's words) and/or
// files Kiki looks at directly (photos and scanned PDFs, as Claude content blocks). Used by Make a quiz
// (/api/generate-cbt), buddy challenges (/api/challenge/create) and Kiki's chat (/api/chat).
export type Material = { text: string; files: Anthropic.ContentBlockParam[] };
export type ChallengeQ = { question_text: string; options: Record<string, string> | null; answer: string; accept?: string[]; explanation?: string };

const Objective = z.object({ questions: z.array(z.object({
  question_text: z.string(), options: z.object({ A: z.string(), B: z.string(), C: z.string(), D: z.string() }),
  correct_answer: z.enum(["A", "B", "C", "D"]), explanation: z.string(), topic_tag: z.string(),
})) });
const Theory = z.object({ questions: z.array(z.object({
  question_text: z.string(), max_marks: z.number(), marking_guide: z.string(), topic_tag: z.string(),
})) });
const Fill = z.object({ questions: z.array(z.object({
  sentence: z.string(), answer: z.string(), also_accept: z.array(z.string()), explanation: z.string(),
})) });

const MAX_TEXT = 40000;
function ask(material: Material, instruction: string, text = material.text): Anthropic.ContentBlockParam[] {
  const src = text.trim().slice(0, MAX_TEXT);
  return [...material.files, { type: "text", text: `${instruction}${src ? `\n\nSource material:\n"""\n${src}\n"""` : "\n\nThe source material is the attached file(s) above."}` }];
}
export const hasMaterial = (m: Material) => m.files.length > 0 || m.text.trim().length >= 40;

async function run<T extends z.ZodType>(ai: Anthropic, schema: T, content: Anthropic.ContentBlockParam[], maxTokens: number) {
  const msg = await ai.messages.parse({
    model: MODEL, max_tokens: maxTokens,
    messages: [{ role: "user", content }],
    output_config: { ...effort("low"), format: zodOutputFormat(schema) },
  });
  return (msg.parsed_output ?? parseJson(textOf(msg))) as z.infer<T>;
}

// A practice quiz: objective (A-D) or theory (essay-style with a marking guide), up to 30 questions.
export async function practiceQuestions(ai: Anthropic, material: Material, o: { n: number; theory: boolean; diff: string }) {
  const n = Math.max(3, Math.min(30, Math.round(o.n) || 10));
  const prompt = `You are setting a ${o.theory ? "theory" : "CBT"} practice test for a Nigerian university student.
Create exactly ${n} ${o.theory ? "theory (essay-style) questions" : "objective multiple-choice questions with options A to D and exactly one correct answer"}.
Difficulty: ${o.diff === "mixed" ? "a mix of easy, medium and hard" : o.diff}.
Use ONLY the source material. Do not add facts that are not in it.
${o.theory ? "For each question give max_marks (5 to 15) and a marking_guide: a short numbered list of the points a strong answer must cover, with the marks for each point." :
"Make wrong options plausible. For each question give a one or two sentence explanation of why the answer is right."}
topic_tag is a short topic name (2 to 4 words) from the material, so the student can see which topics they are weak in.`;
  const parsed = await run(ai, o.theory ? Theory : Objective, ask(material, prompt), 16000);
  return ((parsed?.questions ?? []) as Record<string, unknown>[]).slice(0, n);
}

// Saves a practice quiz and its questions; returns the quiz id (the student then plays /practice/take/<id>).
export async function saveQuiz(sb: SupabaseClient, userId: string, o: { courseId: string | null; handoutId: string | null; theory: boolean; diff: string; questions: Record<string, unknown>[]; title?: string | null }) {
  const { data: set, error } = await sb.from("cbt_sets").insert({
    user_id: userId, course_id: o.courseId, handout_id: o.handoutId, title: o.title?.slice(0, 80) || null,
    question_type: o.theory ? "theory" : "objective", difficulty: o.diff, num_questions: o.questions.length,
  }).select("id").single();
  if (error) throw error;
  const rows = o.questions.map((q, i) => o.theory
    ? { cbt_set_id: set.id, order_index: i, question_text: String(q.question_text), options: null,
        correct_answer: `${Number(q.max_marks) || 10} marks`, explanation: String(q.marking_guide ?? ""), topic_tag: String(q.topic_tag ?? "") }
    : { cbt_set_id: set.id, order_index: i, question_text: String(q.question_text), options: q.options,
        correct_answer: String(q.correct_answer), explanation: String(q.explanation ?? ""), topic_tag: String(q.topic_tag ?? "") });
  const { error: qErr } = await sb.from("cbt_questions").insert(rows);
  if (qErr) throw qErr;
  return set.id as string;
}

// Questions for a buddy challenge (3 to 100). Big sets are written in batches of up to 20 at the same time, each
// from a different part of the material, so 100 questions take about as long as 20 and don't repeat.
const BATCH = 20;
export async function challengeQuestions(ai: Anthropic, material: Material, o: { n: number; qtype: "objective" | "fill" }): Promise<ChallengeQ[]> {
  const n = Math.max(3, Math.min(100, Math.round(o.n) || 5));
  const k = Math.ceil(n / BATCH);
  const parts = splitText(material.text.slice(0, MAX_TEXT * 2), k);
  const sizes = Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  const batches = await Promise.all(sizes.map(async (size, i) => {
    const focus = k > 1 ? (parts.length === k
      ? `\nThis is part ${i + 1} of ${k} of the student's material, so cover the points in this part.`
      : `\nThe questions are being written in ${k} batches; this is batch ${i + 1}. Work through the material in order and take your questions from part ${i + 1} of ${k} of it, so batches don't overlap.`) : "";
    const prompt = o.qtype === "fill"
      ? `Write exactly ${size} fill-in-the-gap questions for a friendly quiz battle between two Nigerian university students, using ONLY the material.${focus}
Each "sentence" is one clear sentence from the material with the key term replaced by "____" (exactly one gap). "answer" is the missing word or short phrase (1 to 3 words) that the material uses. "also_accept" lists other correct ways to write it (e.g. abbreviations, singular/plural) or is empty. "explanation" is one short sentence.`
      : `Write exactly ${size} multiple-choice questions (options A to D, exactly one correct) for a friendly quiz battle between two Nigerian university students, using ONLY the material.${focus} Make wrong options plausible. "explanation" is one short sentence. topic_tag is a 2 to 4 word topic name.`;
    try {
      const parsed = await run(ai, o.qtype === "fill" ? Fill : Objective, ask(material, prompt, parts.length === k ? parts[i] : material.text), Math.min(16000, 600 + size * 450));
      return ((parsed?.questions ?? []) as Record<string, unknown>[]).slice(0, size);
    } catch (e) {
      if (k === 1) throw e;
      console.error(`challenge batch ${i + 1}/${k} failed:`, e);
      return []; // one batch failing still leaves the others
    }
  }));
  const seen = new Set<string>();
  return batches.flat().map((q) => o.qtype === "fill"
    ? { question_text: String(q.sentence), options: null, answer: String(q.answer).slice(0, 80), accept: ((q.also_accept as string[]) ?? []).slice(0, 5), explanation: String(q.explanation ?? "") }
    : { question_text: String(q.question_text), options: q.options as Record<string, string>, answer: String(q.correct_answer), explanation: String(q.explanation ?? "") })
    .filter((q) => { const key = q.question_text.toLowerCase().replace(/\W+/g, " ").trim(); return key && !seen.has(key) && (seen.add(key), true); })
    .slice(0, n);
}

// Splits text into k parts of similar length at paragraph (or line) breaks. Returns [] when the text is too
// short to share out (then every batch sees all of it).
function splitText(text: string, k: number): string[] {
  const t = text.trim();
  if (k <= 1) return [t];
  if (t.length < k * 1500) return [];
  const paras = t.split(/\n\s*\n|\n/);
  const target = t.length / k, out: string[] = [];
  let cur = "";
  for (const p of paras) {
    cur += (cur ? "\n" : "") + p;
    if (cur.length >= target && out.length < k - 1) { out.push(cur); cur = ""; }
  }
  if (cur) out.push(cur);
  return out.length === k ? out : [];
}
