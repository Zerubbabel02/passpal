import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, parseJson, textOf } from "@/lib/ai";
import { READ, cut } from "@/lib/parts";
import { mixOptions } from "@/lib/quiz";

// Kiki writes questions only from material: the student's own (typed notes, a typed PDF's words, and/or files
// Kiki looks at directly: photos and scanned PDFs, as Claude content blocks), or a fact sheet Kiki writes first
// for a topic the student typed (researchTopic, below). Used by Make a quiz (/api/generate-cbt), buddy
// challenges (/api/challenge/create) and Kiki's chat (/api/chat).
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

// The most text in one question to Kiki. Longer material is shared out over several (inBatches), so all of it is read.
const MAX_TEXT = READ * 2;
// The student may never have seen the material (a topic quiz), so questions must make sense on their own.
const STANDALONE = "Write every question so it makes sense on its own: never say \"according to the material\", \"the source\", \"the passage\" or \"the notes\". For facts that change over time, put the date in the question (e.g. \"As of October 2026, ...\").";

// Any topic ("Nigeria's current affairs", "shoe brands"): Kiki first writes a fact sheet, then the questions
// come only from it, like from notes. For news and anything that changes (office holders, prices, recent
// results) Kiki searches the web first (at most 3 searches, about 1 US cent each); otherwise it writes from
// what it knows. Throws NO_QUIZ for something a quiz can't or shouldn't be made about.
export async function researchTopic(ai: Anthropic, topic: string, facts = 40): Promise<{ material: Material; searched: boolean }> {
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
  const prompt = `A Nigerian university student wants a quiz on: "${topic.replace(/"/g, "'")}".
Write a fact sheet that a good quiz on this can be written from: about ${facts} short bullet points of specific, checkable facts (names, numbers, dates, definitions), grouped under a few headings.
Today is ${today}. If the topic depends on recent or current events (news, current affairs, who holds an office now, recent results, prices, anything "latest"), search the web first and use only what you found, giving the date for time-sensitive facts. Otherwise write from what you know, without searching.
Only include facts you are confident are true. If the topic is vague, choose the meaning most likely for a Nigerian student and say which at the top.
If this isn't something a quiz can be made about, or it's harmful, reply with exactly: NO_QUIZ`;
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let searched = false, msg: Anthropic.Message | null = null;
  for (let i = 0; i < 3; i++) { // a server-side search can pause the turn; carry on where it stopped
    msg = await ai.messages.create({ model: MODEL, max_tokens: Math.min(12000, 1500 + facts * 80), messages,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }], output_config: { ...effort("low") } });
    if ((msg.usage.server_tool_use?.web_search_requests ?? 0) > 0) searched = true;
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content });
  }
  const text = msg ? textOf(msg) : "";
  if (!text || /^\s*NO_QUIZ/.test(text)) throw new Error("NO_QUIZ");
  return { material: { text, files: [] }, searched };
}
export const NO_QUIZ_TEXT = "Kiki can't make a quiz about that. Try another topic.";
// Kiki declining a topic (NO_QUIZ, or the model's own refusal) reads the same to the student.
export const declined = (e: unknown) => ["NO_QUIZ", "REFUSAL"].includes((e as Error)?.message);
function ask(material: Material, instruction: string, text = material.text): Anthropic.ContentBlockParam[] {
  const src = text.trim().slice(0, MAX_TEXT);
  return [...material.files, { type: "text", text: `${instruction}${src ? `\n\nSource material:\n"""\n${src}\n"""` : "\n\nThe source material is the attached file(s) above."}` }];
}
// How many facts a topic quiz needs for n questions.
export const factsFor = (n: number) => (n > 30 ? Math.min(110, n + 10) : Math.min(60, Math.max(30, n * 2)));
export const hasMaterial = (m: Material) => m.files.length > 0 || m.text.trim().length >= 40;

async function run<T extends z.ZodType>(ai: Anthropic, schema: T, content: Anthropic.ContentBlockParam[], maxTokens: number) {
  const msg = await ai.messages.parse({
    model: MODEL, max_tokens: maxTokens,
    messages: [{ role: "user", content }],
    output_config: { ...effort("low"), format: zodOutputFormat(schema) },
  });
  return (msg.parsed_output ?? parseJson(textOf(msg))) as z.infer<T>;
}

// A practice quiz: objective (A-D) or theory (essay-style with a marking guide). Up to 30 questions from material Kiki
// can read in one go are written together. Bigger quizzes (`max`, up to 100) and long handouts are written in batches,
// each from its own part of the material, like big challenges.
export async function practiceQuestions(ai: Anthropic, material: Material, o: { n: number; theory: boolean; diff: string; max?: number }) {
  const n = Math.max(3, Math.min(o.theory ? 30 : o.max ?? 30, Math.round(o.n) || 10));
  const promptFor = (n: number, focus = "") => `You are setting a ${o.theory ? "theory" : "CBT"} practice test for a Nigerian university student.
Create exactly ${n} ${o.theory ? "theory (essay-style) questions" : "objective multiple-choice questions with options A to D and exactly one correct answer"}.
Difficulty: ${o.diff === "mixed" ? "a mix of easy, medium and hard" : o.diff}.${focus}
Use ONLY the source material. Do not add facts that are not in it.
${o.theory ? "For each question give max_marks (5 to 15) and a marking_guide: a short numbered list of the points a strong answer must cover, with the marks for each point." :
"Make wrong options plausible. For each question give a one or two sentence explanation of why the answer is right."}
topic_tag is a short topic name (2 to 4 words) from the material, so the student can see which topics they are weak in.
${STANDALONE}`;
  if (n > 30 || material.text.trim().length > READ) return (await inBatches(material, n, async (count, focus, text) => {
    const got = await run(ai, o.theory ? Theory : Objective, ask(material, promptFor(count, focus), text), Math.min(16000, 600 + count * (o.theory ? 700 : 450)));
    return ((got?.questions ?? []) as Record<string, unknown>[]).slice(0, count);
  }, (q) => String(q.question_text))).map(mixed);
  const parsed = await run(ai, o.theory ? Theory : Objective, ask(material, promptFor(n)), 16000);
  return ((parsed?.questions ?? []) as Record<string, unknown>[]).slice(0, n).map(mixed);
}
// Kiki puts the right answer under B far too often, so the options are shuffled before a quiz is saved.
const wordsOf = (q: Record<string, unknown>) => `${q.question_text} ${q.explanation ?? ""}`;
function mixed(q: Record<string, unknown>) {
  if (!q.options) return q;
  const m = mixOptions({ options: q.options, answer: String(q.correct_answer) }, wordsOf(q));
  return { ...q, options: m.options, correct_answer: m.answer };
}

// Saves a practice quiz and its questions; returns the quiz id (the student then plays /practice/take/<id>).
export async function saveQuiz(sb: SupabaseClient, userId: string, o: { courseId: string | null; handoutId: string | null; theory: boolean; diff: string; questions: Record<string, unknown>[]; title?: string | null; parts?: number[] | null }) {
  const row = {
    user_id: userId, course_id: o.courseId, handout_id: o.handoutId, title: o.title?.slice(0, 80) || null,
    question_type: o.theory ? "theory" : "objective", difficulty: o.diff, num_questions: o.questions.length,
  };
  let made = await sb.from("cbt_sets").insert((o.parts?.length ? { ...row, parts: o.parts } : row) as typeof row).select("id").single();
  if (made.error && o.parts?.length) made = await sb.from("cbt_sets").insert(row).select("id").single(); // the quiz matters more than which parts it covers
  const { data: set, error } = made;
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

// Big sets of questions (up to 100) are written in batches of up to 20 at the same time, each
// from a different part of the material, so 100 questions take about as long as 20 and don't repeat. A long handout is
// shared out the same way, so its last pages count as much as its first. Each batch
// writes a few spare questions, so a batch that comes back short or repeats another batch's question never
// leaves the set short; if it still is (a batch failed), one more batch fills the gap while there's time.
const BATCH = 20;
const spare = (size: number) => size + Math.max(2, Math.ceil(size * 0.15));
type Write = (count: number, focus: string, text: string) => Promise<Record<string, unknown>[]>;
async function inBatches(material: Material, n: number, write: Write, textOfQ: (q: Record<string, unknown>) => string) {
  const started = Date.now();
  // Enough batches that each reads a comfortable amount (more at once when there are pictures, which go with every batch).
  const text = material.text.trim(), k = Math.min(n, 10, Math.max(Math.ceil(n / BATCH), Math.ceil(text.length / (material.files.length ? MAX_TEXT : READ))));
  const parts = splitText(text, k);
  const sizes = Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  const batches = await Promise.all(sizes.map(async (size, i) => {
    const focus = k > 1 ? (parts.length === k
      ? `\nThis is part ${i + 1} of ${k} of the student's material, so cover the points in this part.`
      : `\nThe questions are being written in ${k} batches; this is batch ${i + 1}. Work through the material in order and take your questions from part ${i + 1} of ${k} of it, so batches don't overlap.`) : "";
    try {
      return await write(spare(size), focus, parts.length === k ? parts[i] : material.text);
    } catch (e) {
      if (k === 1) throw e;
      console.error(`question batch ${i + 1}/${k} failed:`, e);
      return []; // one batch failing still leaves the others
    }
  }));
  const seen = new Set<string>();
  const fresh = (q: Record<string, unknown>) => { const key = textOfQ(q).toLowerCase().replace(/\W+/g, " ").trim(); return !!key && !seen.has(key) && (seen.add(key), true); };
  // Each batch's own share first (so every part of the material is covered), then the spares fill any gaps.
  const out = [...batches.flatMap((b, i) => b.slice(0, sizes[i])), ...batches.flatMap((b, i) => b.slice(sizes[i]))].filter(fresh);
  if (out.length < n && Date.now() - started < 60000) {
    const gap = n - out.length, have = out.map((q) => `- ${textOfQ(q)}`).join("\n").slice(0, 12000);
    try {
      const more = await write(spare(gap), `\nThese questions are already in the set, so write different ones:\n${have}`, parts.length ? parts[Math.floor(Math.random() * parts.length)] : material.text);
      out.push(...more.filter(fresh));
    } catch (e) { console.error("question top-up failed:", e); }
  }
  return out.slice(0, n);
}

// Questions for a buddy challenge (3 to 100).
export async function challengeQuestions(ai: Anthropic, material: Material, o: { n: number; qtype: "objective" | "fill" }): Promise<ChallengeQ[]> {
  const n = Math.max(3, Math.min(100, Math.round(o.n) || 5));
  const write: Write = async (count, focus, text) => {
    const prompt = o.qtype === "fill"
      ? `Write exactly ${count} fill-in-the-gap questions for a friendly quiz battle between two Nigerian university students, using ONLY the material.${focus}
Each "sentence" is one clear sentence from the material with the key term replaced by "____" (exactly one gap). "answer" is the missing word or short phrase (1 to 3 words) that the material uses. "also_accept" lists other correct ways to write it (e.g. abbreviations, singular/plural) or is empty. "explanation" is one short sentence.
${STANDALONE}`
      : `Write exactly ${count} multiple-choice questions (options A to D, exactly one correct) for a friendly quiz battle between two Nigerian university students, using ONLY the material.${focus} Make wrong options plausible. "explanation" is one short sentence. topic_tag is a 2 to 4 word topic name.
${STANDALONE}`;
    const parsed = await run(ai, o.qtype === "fill" ? Fill : Objective, ask(material, prompt, text), Math.min(16000, 600 + count * 450));
    return ((parsed?.questions ?? []) as Record<string, unknown>[]).slice(0, count);
  };
  const toQ = (q: Record<string, unknown>): ChallengeQ => o.qtype === "fill"
    ? { question_text: String(q.sentence), options: null, answer: String(q.answer).slice(0, 80), accept: ((q.also_accept as string[]) ?? []).slice(0, 5), explanation: String(q.explanation ?? "") }
    : mixOptions({ question_text: String(q.question_text), options: q.options as Record<string, string>, answer: String(q.correct_answer), explanation: String(q.explanation ?? "") }, wordsOf(q));
  return (await inBatches(material, n, write, (q) => String(o.qtype === "fill" ? q.sentence : q.question_text))).map(toQ);
}

// Splits text into k parts of similar length at paragraph (or line) breaks. Returns [] when the text is too
// short to share out (then every batch sees all of it).
function splitText(text: string, k: number): string[] {
  const t = text.trim();
  if (k <= 1) return [t];
  return t.length < k * 1500 ? [] : cut(t, k);
}
