import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MODEL, effort, getAI, NO_KEY, textOf, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { filesProblem, overPlan, planOf, takeUse, type Use } from "@/lib/plan";
import { MOST, mostFor, type Plan } from "@/lib/premium";
import { cleanDay, recordPractice } from "@/lib/practice";
import { NO_QUIZ_TEXT, challengeQuestions, declined, factsFor, hasMaterial, practiceQuestions, researchTopic, saveQuiz, type Material } from "@/lib/quizgen";
import { sendChallenge } from "@/lib/challenge";
import { cleanAttachments, fileWord, type ChatAttachment, type ChatCard, type FileText } from "@/lib/chat";

// Up to 2 minutes: a topic quiz first researches the topic (sometimes on the web), big challenges are
// written in parallel batches, and questions about recent events are looked up on the web.
export const maxDuration = 120;

type Row = { role: string; content: string; attachments: ChatAttachment[] | null; files_text: FileText[] | null; card: ChatCard | null };
type Buddy = { id: string; name: string; username: string | null; full: string | null };
const HISTORY = 24;            // messages of this chat Kiki sees
// Files Kiki looks at again with each turn: always the latest message's files, then older ones newest first
// while they fit (about 90,000 of Kiki's tokens, which keeps most chats under the 100,000-token price step).
const FILE_TOKENS = 90_000;
const MAX_SEEN_BYTES = 22 * 1024 * 1024; // pictures sent at once (they grow by a third as base64; the API takes 32 MB)

const TOOLS: Anthropic.Tool[] = [
  {
    name: "make_quiz", strict: true,
    description: "Build a real practice quiz (CBT) in PassPal for the student, from the files they attached in this chat, or on any topic they name (no files needed: Kiki researches it first, using the web for current affairs). PassPal then shows a Start quiz button. Use it when they ask you to make or set a quiz, test, CBT or practice questions for them to take. Don't use it when they want you to ask questions one at a time here in the chat.",
    input_schema: { type: "object", additionalProperties: false, required: ["topic", "num_questions", "question_type", "difficulty", "title"], properties: {
      topic: { type: "string", description: "What the quiz is about when it is NOT from the attached files, in the student's words (e.g. \"Nigeria's current affairs\", \"shoe brands\"). Empty string when the quiz should come from the attached files." },
      num_questions: { type: "integer", description: "How many questions, 3 to 30. Use 10 if they didn't say." },
      question_type: { type: "string", enum: ["objective", "theory"], description: "objective = multiple choice A-D; theory = essay-style with a marking guide" },
      difficulty: { type: "string", enum: ["easy", "medium", "hard", "mixed"] },
      title: { type: "string", description: "A short title for the quiz, like the topic or course (under 60 characters)" },
    } },
  },
  {
    name: "challenge_buddy", strict: true,
    description: "Create a quiz battle (challenge) between the student and one of their study buddies, from the files attached in this chat, or on any topic they name (no files needed). The buddy gets a notification and 12 hours to play. Use it when they want a quiz or challenge for them and a friend.",
    input_schema: { type: "object", additionalProperties: false, required: ["buddy", "topic", "num_questions", "question_type", "title"], properties: {
      topic: { type: "string", description: "What the challenge is about when it is NOT from the attached files, in the student's words. Empty string when it should come from the attached files." },
      buddy: { type: "string", description: "The buddy's name or username, as the student wrote it" },
      num_questions: { type: "integer", description: "How many questions, 3 to 100. Use 10 if they didn't say." },
      question_type: { type: "string", enum: ["objective", "fill"], description: "objective = multiple choice A-D; fill = fill in the gap" },
      title: { type: "string", description: "A short title, like the topic (under 60 characters)" },
    } },
  },
];

// The web, only for questions that need recent or live information (news, results, stats, prices) or a link
// the student shares: at most 3 searches (about 1 US cent each) and 2 opened pages per question. Kept apart
// from TOOLS so they can be left out when the student's plan has no web searches left. One question that uses the web
// counts as one search, however many lookups it takes.
const WEB_TOOLS: Anthropic.ToolUnion[] = [
  { type: "web_search_20250305", name: "web_search", max_uses: 3 },
  { type: "web_fetch_20250910", name: "web_fetch", max_uses: 2, max_content_tokens: 20_000 },
];

// Premium's quizzes can be longer, so Kiki is told so.
const BIG_TOOLS: Anthropic.Tool[] = JSON.parse(JSON.stringify(TOOLS).replace("How many questions, 3 to 30.", `How many questions, 3 to ${MOST.premium.objective} (theory: up to ${MOST.premium.theory}).`));

// Kiki's answer is the text after its last web lookup; anything before it was "let me check" chatter.
function answerOf(msg: Anthropic.Message) {
  let from = 0;
  msg.content.forEach((b, i) => { if (b.type === "web_search_tool_result" || b.type === "web_fetch_tool_result") from = i + 1; });
  return textOf({ ...msg, content: msg.content.slice(from) });
}

// Kiki chat. Each conversation is a chat (migration 016); the history panel lists them. A message can carry up
// to 5 files: Kiki reads typed PDFs (their text), photos and scanned PDFs (it looks at them). Kiki can also build
// a practice quiz or send a buddy challenge from those files (tools above); the result shows as a card. For
// recent events, results and stats it looks things up on the web (WEB_TOOLS).
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const body = await request.json().catch(() => ({}));
  const text = String(body.message ?? "").trim().slice(0, 8000);
  const { attachments, texts } = cleanAttachments(body.attachments, user.id);
  if (!text && !attachments.length) return fail("Type a message first.");
  if (!(await withinLimit(user.id, "chat"))) return fail(OVER_LIMIT, 429);
  // Free and Premium limits: files per message and their size, messages a day, web searches. A use is taken first
  // (so two messages at once can't share the last one) and given back if the AI fails.
  const plan = await planOf(user.id);
  const tooBig = filesProblem(plan, attachments, texts);
  if (tooBig) return overPlan(tooBig, plan);
  const use = await takeUse(user.id, "chat", plan);
  if (use.over) return overPlan(use.over, plan);
  const tone = String(body.tone ?? "");

  // The chat: an existing one of yours, or a new one named after this message.
  let chat: { id: string; course_id: string | null } | null = null;
  if (typeof body.chatId === "string" && body.chatId) {
    const { data } = await supabase.from("chats").select("id,course_id").eq("id", body.chatId).maybeSingle();
    chat = data;
  }
  if (!chat) {
    const title = (text || attachments.map((a) => a.name).join(", ")).replace(/\s+/g, " ").trim().slice(0, 60) || "Chat with Kiki";
    const courseId = typeof body.courseId === "string" && body.courseId ? body.courseId : null;
    const { data, error } = await supabase.from("chats").insert({ user_id: user.id, course_id: courseId, title }).select("id,course_id").single();
    if (error || !data) { await use.undo(); return fail("Couldn't start a chat. Try again.", 500); }
    chat = data;
  }
  const chatId = chat.id;

  const [{ data: pastDesc }, label, buddies] = await Promise.all([
    supabase.from("chat_messages").select("role,content,attachments,files_text,card").eq("chat_id", chatId).order("created_at", { ascending: false }).limit(HISTORY - 1),
    courseLabel(supabase, chat.course_id),
    myBuddies(supabase, user.id),
  ]);
  const rows: Row[] = [...((pastDesc ?? []) as Row[])].reverse();
  const mine: Row = { role: "user", content: text, attachments: attachments.length ? attachments : null, files_text: texts.length ? texts : null, card: null };
  const { error: insErr } = await supabase.from("chat_messages").insert({ user_id: user.id, chat_id: chatId, role: "user", content: text,
    attachments: mine.attachments, files_text: mine.files_text, course_id: chat.course_id });
  if (insErr) { await use.undo(); return fail("Couldn't send that. Try again.", 500); }
  const paths = attachments.flatMap((a) => [...(a.path ? [a.path] : []), ...(a.pics ?? []).map((p) => p.path)]);
  if (paths.length) await supabase.from("chat_files").upsert(paths.map((path) => ({ path, user_id: user.id })));
  rows.push(mine);

  // Files Kiki looks at again this turn (newest first, within limits); older ones become a note.
  const shown = filesShown(rows);
  const files = await loadFiles(supabase, rows, shown);
  const messages = toMessages(rows, files, shown);
  const material = materialOf(rows, files, shown);
  const web = await takeUse(user.id, "web", plan); // given back below if Kiki doesn't search

  const style = tone === "naija"
    ? " You may sprinkle light, friendly Nigerian pidgin (like 'oya', 'no wahala'), but keep explanations in clear English."
    : tone === "focused" ? " Be brief and to the point. No small talk." : " Be warm and encouraging.";
  const system = `You are Kiki, PassPal's African grey parrot study buddy, helping a Nigerian university student.${label ?` The student is studying ${label}; keep study answers relevant to that course.` : ""}
Explain clearly and simply, like a patient senior student. Use short paragraphs, **bold** for key terms and lists where they help. For small diagrams (automata, tables, worked steps) use a short code block.
The student can attach files (PDF, Word, PowerPoint, Excel, text) and photos: lecture notes, slides, past questions, handwritten work. A file's words come to you as a document, where [Picture N] marks where each picture sits; its pictures follow, each labelled with where it is (page, slide or sheet). Diagrams, chemical structures, charts and tables in the pictures matter as much as the words, so look at them carefully and use them. The student doesn't see the picture numbers: mention a picture by what it shows or where it is ("the flow diagram on slide 3"), never as "Picture 2". Answer from the files when the student asks about them.
If asked to quiz the student here in the chat, ask one question at a time and wait for their answer. If they want a quiz to take in PassPal (or say "make me a quiz", "set a CBT"), use make_quiz: from their files, or on any topic they name even with no files (put it in topic). If they want a quiz for them and a friend, use challenge_buddy; their study buddies are: ${buddies.length ? buddies.map((b) => `${b.name}${b.username ? ` (@${b.username})` : ""}`).join(", ") : "none yet (they can add buddies in Study buddies)"}. If they didn't say which buddy, ask. PassPal shows what a tool made, so don't list the questions yourself.
You can also chat about everyday things (sport, news, entertainment, life), not only study. PassPal ends each message with the current Nigeria time from its own clock; trust it. What you know yourself stops at a date in the past, so for anything recent or live (news, match results, fixtures, league tables, player or team stats, who holds an office now, prices, exchange rates, anything "latest" or "today") search the web first, and open a page when you need the full details or the student shares a link. For a match or event happening now, search for it, then always open the most recent live page you found (like live text commentary) with web_fetch for the current score, and say what minute or time that score is from; if you can't find a live figure, say so and give the latest you found. Give the date of time-sensitive facts and say where they came from in plain words (like "BBC Sport, 3 November"), without pasting links. Don't use the web for anything else: explaining course work, answering from the student's files and quizzes from their files never need it, and make_quiz and challenge_buddy research a topic themselves. When asked for a prediction (a match result, a trend, what will likely happen), give your best guess with the reasons from recent facts, and say plainly that it's a guess, not a sure thing.
Never invent facts; say so if you're unsure. Refer to other students by name; don't guess whether someone is "he" or "she".${style}`;

  // The time goes after the chat, not in the system prompt, so the cached part stays the same; Kiki needs it to
  // tell whether a match is on now.
  const now = new Date().toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
  messages.push({ role: "system", content: `PassPal's clock: it is now ${now}, Nigeria time (WAT, UTC+1).` });
  if (web.over) messages.push({ role: "system", content: `You can't search the web or open pages this turn (${web.over}). Still answer. If the question needs live or recent facts, answer from what you know, say plainly that it may be out of date, and mention in one short sentence that the web searches have run out. Otherwise don't bring it up.` });

  let reply = "", card: ChatCard | null = null, searched = false, premium = false;
  try {
    let msg: Anthropic.Message;
    for (let i = 0; ; i++) { // a web lookup can pause the turn; carry on where it stopped
      msg = await ai.messages.create({ model: MODEL, max_tokens: 4000, system, messages, tools: [...(plan === "premium" ? BIG_TOOLS : TOOLS), ...(web.over ? [] : WEB_TOOLS)], tool_choice: { type: "auto" },
        cache_control: { type: "ephemeral" }, output_config: { ...effort("low") } });
      searched ||= msg.content.some((b) => b.type === "server_tool_use");
      if (msg.stop_reason !== "pause_turn" || i === 2) break;
      messages.push({ role: "assistant", content: msg.content });
    }
    reply = answerOf(msg);
    const call = msg.stop_reason === "tool_use" ? msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use") : undefined;
    if (call) {
      const r = await runTool(call, { ai, supabase, userId: user.id, courseId: chat.course_id, material, buddies, plan });
      reply = [reply, r.text].filter(Boolean).join("\n\n");
      card = r.card ?? null;
      premium = !!r.premium;
    }
    reply ||= "Hmm, I lost my train of thought. Could you ask that again?";
    if (!searched) await web.undo();
  } catch (e) {
    await Promise.all([use.undo(), web.undo()]);
    return fail(aiError(e), 502);
  }
  await supabase.from("chat_messages").insert({ user_id: user.id, chat_id: chatId, role: "assistant", content: reply, card, course_id: chat.course_id });
  await supabase.from("chats").update({ updated_at: new Date().toISOString() }).eq("id", chatId);

  // Studying with Kiki counts for the streak: from the 3rd answered question of the day, practice is recorded
  // (+5 XP). The "chat:<day>" key makes sure that happens only once a day, even if a reply failed earlier.
  const d = cleanDay(body.day);
  const dayStart = new Date(`${d}T00:00:00+01:00`).toISOString(); // Nigeria time (UTC+1)
  const { count } = await supabase.from("chat_messages").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("role", "assistant").gte("created_at", dayStart);
  if ((count ?? 0) >= 3) await recordPractice(user.id, { key: `chat:${d}`, xp: 5, seconds: 0, day: d, kind: "chat", text: "studied with Kiki", courseId: chat.course_id });
  return NextResponse.json({ reply, card, chatId, premium });
}

async function courseLabel(sb: SupabaseClient, courseId: string | null) {
  if (!courseId) return "";
  const { data: c } = await sb.from("courses").select("code, name").eq("id", courseId).maybeSingle();
  return c ? `${c.code} - ${c.name}` : "";
}

async function myBuddies(sb: SupabaseClient, uid: string): Promise<Buddy[]> {
  const { data: fr } = await sb.from("friendships").select("requester,addressee").eq("status", "accepted").or(`requester.eq.${uid},addressee.eq.${uid}`);
  const ids = (fr ?? []).map((f) => (f.requester === uid ? f.addressee : f.requester));
  if (!ids.length) return [];
  const { data: ps } = await sb.from("public_profiles").select("id,display_name,full_name,username").in("id", ids);
  return ((ps ?? []) as { id: string; display_name: string | null; full_name: string | null; username: string | null }[])
    .map((p) => ({ id: p.id, name: p.display_name || (p.full_name || "").split(" ")[0] || (p.username ? `@${p.username}` : "Buddy"), username: p.username, full: p.full_name }));
}

// Kiki's tokens for a picture (one per 28x28 square) and, roughly, for text.
const picTokens = (w: number, h: number) => Math.ceil(w / 28) * Math.ceil(h / 28);
const textTokens = (s: string) => Math.ceil(s.length / 3);

// Which messages' files Kiki sees this turn: the latest message with files always (so follow-up questions about
// it work), then older ones, newest first, while they fit in FILE_TOKENS.
function filesShown(rows: Row[]) {
  const shown = new Set<number>();
  let used = 0, latest = true;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.role === "assistant" || (!r.attachments?.length && !r.files_text?.length)) continue;
    const cost = (r.files_text ?? []).reduce((s, t) => s + textTokens(t.text), 0)
      + (r.attachments ?? []).reduce((s, a) => s + (a.path ? 1600 : 0) + (a.pics ?? []).reduce((p, x) => p + picTokens(x.w, x.h), 0), 0);
    if (latest || used + cost <= FILE_TOKENS) { shown.add(i); used += cost; }
    latest = false;
  }
  return shown;
}

// Photos, pictures from files and (in older chats) whole scanned PDFs, as Claude content blocks keyed by
// storage path: the latest files first, while they fit in one request.
async function loadFiles(sb: SupabaseClient, rows: Row[], shown: Set<number>) {
  type Want = { path: string; kind: "image" | "pdf"; mime: string; name: string };
  const want: Want[] = [];
  for (const i of [...shown].sort((a, b) => b - a)) {
    for (const a of rows[i].attachments ?? []) {
      if (a.path) want.push({ path: a.path, kind: a.kind === "image" ? "image" : "pdf", mime: a.mime, name: a.name });
      for (const p of a.pics ?? []) want.push({ path: p.path, kind: "image", mime: "image/jpeg", name: a.name });
    }
  }
  const got = new Map<string, Buffer>();
  for (let k = 0; k < want.length; k += 8) {
    const batch = want.slice(k, k + 8);
    const bufs = await Promise.all(batch.map(async (w) => {
      const { data } = await sb.storage.from("chat").download(w.path);
      return data ? Buffer.from(await data.arrayBuffer()) : null;
    }));
    batch.forEach((w, j) => { if (bufs[j]) got.set(w.path, bufs[j]!); });
  }
  const out = new Map<string, Anthropic.ContentBlockParam>();
  let bytes = 0;
  for (const w of want) {
    const buf = got.get(w.path);
    if (!buf || bytes + buf.length > MAX_SEEN_BYTES) continue;
    bytes += buf.length;
    out.set(w.path, w.kind === "image"
      ? { type: "image", source: { type: "base64", media_type: w.mime as "image/jpeg" | "image/png" | "image/webp", data: buf.toString("base64") } }
      : { type: "document", title: w.name, source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
  }
  return out;
}

// One message's files for Kiki: each file's words (a document) and its pictures in order, each with its label.
function fileParts(r: Row, files: Map<string, Anthropic.ContentBlockParam>) {
  const docs: FileText[] = [], blocks: Anthropic.ContentBlockParam[] = [], missing: string[] = [];
  const used = new Set<FileText>();
  (r.attachments ?? []).forEach((a, i) => {
    // Older messages stored a typed PDF's words without saying which file they belong to: match by name.
    const t = (r.files_text ?? []).find((x) => x.at === i) ?? (a.kind === "pdf" && !a.path && !a.pics ? (r.files_text ?? []).find((x) => x.at === undefined && x.name === a.name && !used.has(x)) : undefined);
    if (t) { used.add(t); docs.push(t); }
    if (a.path) { const b = files.get(a.path); if (b) blocks.push(b); else missing.push(`${fileWord(a)} "${a.name}"`); }
    const pics = a.pics ?? [], have = pics.filter((p) => files.has(p.path));
    if (have.length) {
      blocks.push({ type: "text", text: `The pictures in "${a.name}" (in its text, [Picture N] shows where each one sits):` });
      for (const p of have) blocks.push({ type: "text", text: `${p.label || "Picture"}:` }, files.get(p.path)!);
    }
    if (have.length < pics.length) blocks.push({ type: "text", text: `[${pics.length - have.length} of the ${pics.length} pictures in "${a.name}" aren't shown to you right now.]` });
  });
  for (const t of r.files_text ?? []) if (!used.has(t)) docs.push(t);
  return { docs, blocks, missing };
}

// The chat as Claude messages: each student turn = its files (or a note when no longer shown) + its words.
// Starts with a student turn; turns from the same side are merged.
function toMessages(rows: Row[], files: Map<string, Anthropic.ContentBlockParam>, shown: Set<number>): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  rows.forEach((r, i) => {
    const role = r.role === "assistant" ? "assistant" : "user";
    let blocks: Anthropic.ContentBlockParam[];
    if (role === "user") {
      blocks = [];
      let missing: string[] = [];
      if (shown.has(i)) {
        const f = fileParts(r, files);
        for (const t of f.docs) blocks.push({ type: "document", title: t.name, source: { type: "text", media_type: "text/plain", data: t.text } });
        blocks.push(...f.blocks);
        missing = f.missing;
      } else missing = (r.attachments ?? []).map((a) => `${fileWord(a)} "${a.name}"`);
      const words = r.content.trim() || "(I've attached these files.)";
      blocks.push({ type: "text", text: missing.length ? `[Earlier in this chat I attached ${missing.join(", ")}; it's no longer shown to you.]\n\n${words}` : words });
    } else {
      const note = r.card ? `\n\n[PassPal: you ${r.card.type === "quiz" ? `made a ${r.card.n}-question quiz "${r.card.title}" for the student` : `sent ${r.card.buddy} a ${r.card.n}-question challenge "${r.card.title}"`}.]` : "";
      blocks = [{ type: "text", text: (r.content.trim() || "...") + note }];
    }
    const prev = out[out.length - 1];
    if (prev && prev.role === role) (prev.content as Anthropic.ContentBlockParam[]).push(...blocks);
    else if (out.length || role === "user") out.push({ role, content: blocks });
  });
  return out;
}

// What a quiz or challenge is made from: the files Kiki can see (words and pictures), or (with none) the
// conversation itself.
function materialOf(rows: Row[], files: Map<string, Anthropic.ContentBlockParam>, shown: Set<number>): Material {
  const texts: string[] = [], blocks: Anthropic.ContentBlockParam[] = [];
  rows.forEach((r, i) => {
    if (!shown.has(i)) return;
    const f = fileParts(r, files);
    texts.push(...f.docs.map((t) => `=== ${t.name} ===\n${t.text}`));
    blocks.push(...f.blocks);
  });
  if (texts.length || blocks.some((b) => b.type !== "text")) return { text: texts.join("\n\n"), files: blocks };
  return { text: rows.map((r) => r.content).join("\n\n"), files: [] };
}

type ToolCtx = { ai: Anthropic; supabase: SupabaseClient; userId: string; courseId: string | null; material: Material; buddies: Buddy[]; plan: Plan | null };
type ToolResult = { text: string; card?: ChatCard; premium?: boolean }; // premium: a Free limit ran out, show Go Premium
// Runs the tool, and gives the quiz or challenge back to the student's limit if nothing was made.
async function runTool(call: Anthropic.ToolUseBlock, c: ToolCtx): Promise<ToolResult> {
  const used: { use?: Use } = {};
  try {
    const r = await makeIt(call, c, used);
    if (!r.card) await used.use?.undo();
    return r;
  } catch (e) { await used.use?.undo(); throw e; }
}
async function makeIt(call: Anthropic.ToolUseBlock, c: ToolCtx, used: { use?: Use }): Promise<ToolResult> {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const title = String(input.title ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || "Kiki's quiz";
  const noNotes = !hasMaterial(c.material) || (!c.material.files.length && c.material.text.length < 400);
  // Kiki sometimes names the topic only in the title ("AFCON History Challenge"); with no notes, that's the topic.
  const fromTitle = noNotes ? String(input.title ?? "").replace(/\b(challenge|quiz|showdown|battle|test)\b/gi, " ") : "";
  const topic = (String(input.topic ?? "").trim() || fromTitle).replace(/\s+/g, " ").trim().slice(0, 300);
  // How many: what they asked for, up to the tool's own most and their plan's most.
  const quiz = call.name === "make_quiz", theory = input.question_type === "theory", most = mostFor(c.plan);
  const max = quiz ? (theory ? most.theory : most.objective) : most.challenge;
  const asked = Math.round(Number(input.num_questions)) || 10, n = Math.max(3, Math.min(max, asked));
  const capped = c.plan === "free" && asked > max ? ` (Free goes up to ${max} questions. Premium goes up to ${quiz && theory ? MOST.premium.theory : 100}.)` : "";
  // Who is it for? Checked first: research and writing cost money, and the student would only be refused afterwards.
  const rival = quiz ? null : findBuddy(c.buddies, String(input.buddy ?? ""));
  if (rival && "ask" in rival) return { text: rival.ask };
  if ((topic || !noNotes) && !(await withinLimit(c.userId, "quiz"))) return { text: OVER_LIMIT };
  if (topic || !noNotes) {
    used.use = await takeUse(c.userId, quiz ? (topic ? "topic" : "quiz") : "challenge", c.plan);
    if (used.use.over) return { text: used.use.over, premium: c.plan === "free" };
  }
  if (topic) {
    // Any topic: a fact sheet first (with a web search for current affairs), then questions from it.
    try { c.material = (await researchTopic(c.ai, topic, quiz ? factsFor(n) : Math.min(110, Math.max(30, n + 10)))).material; }
    catch (e) { if (declined(e)) return { text: NO_QUIZ_TEXT }; throw e; }
  } else if (noNotes) {
    return { text: "Tell me a topic (like \"Nigerian history\" or \"current affairs\"), or tap **+** to attach your notes, and I'll make the quiz." };
  }

  if (call.name === "make_quiz") {
    const diff = ["easy", "medium", "hard"].includes(String(input.difficulty)) ? String(input.difficulty) : "mixed";
    const questions = await practiceQuestions(c.ai, c.material, { n, theory, diff, max });
    if (questions.length < 3) return { text: "I couldn't make enough questions from that. Try attaching more of your notes." };
    const id = await saveQuiz(c.supabase, c.userId, { courseId: c.courseId, handoutId: null, theory, diff, questions, title });
    return { text: `Done! Your ${questions.length}-question ${theory ? "theory" : "objective"} quiz is ready. Tap **Start quiz** when you're set.${capped}`,
      card: { type: "quiz", id, n: questions.length, title, theory } };
  }

  if (rival) {
    const b = rival;
    const qtype = input.question_type === "fill" ? "fill" : "objective";
    const questions = await challengeQuestions(c.ai, c.material, { n, qtype });
    if (questions.length < 3) return { text: "I couldn't make enough questions from that. Try attaching more of your notes." };
    const r = await sendChallenge(c.supabase, c.userId, { opponentId: b.buddy.id, qtype, courseId: c.courseId, title, questions });
    if ("error" in r) return { text: r.error };
    return { text: `Challenge sent to ${b.buddy.name}: ${questions.length} questions${questions.length < n ? (topic ? " (all I could make on this topic)" : " (all I could make from your notes)") : ""}. Play your turn now; ${b.buddy.name} has 12 hours to play theirs.${capped}`,
      card: { type: "challenge", id: r.id, n: questions.length, title, buddy: b.buddy.name } };
  }
  return { text: "" };
}

// Matches "Anto", "@anto", "anto okafor"... to one of the student's buddies.
function findBuddy(buddies: Buddy[], raw: string): { buddy: Buddy } | { ask: string } {
  const norm = (s: string | null | undefined) => (s || "").toLowerCase().replace(/^@/, "").replace(/\s+/g, " ").trim();
  const want = norm(raw);
  const list = buddies.map((b) => `${b.name}${b.username ? ` (@${b.username})` : ""}`).join(", ");
  if (!buddies.length) return { ask: "You don't have any study buddies yet. Add a friend in **Study buddies** (Profile → Study buddies), then I can set you both a challenge." };
  const keys = (b: Buddy) => [norm(b.name), norm(b.username), norm(b.full), norm(b.full).split(" ")[0]].filter(Boolean);
  let hits = buddies.filter((b) => keys(b).includes(want));
  if (!hits.length && want) hits = buddies.filter((b) => keys(b).some((k) => k.includes(want) || want.includes(k)));
  if (hits.length === 1) return { buddy: hits[0] };
  if (hits.length > 1) return { ask: `Which buddy did you mean: ${hits.map((b) => `${b.name}${b.username ? ` (@${b.username})` : ""}`).join(" or ")}?` };
  return { ask: `I couldn't find a buddy called "${raw}". Your study buddies are: ${list}. Who should I challenge?` };
}
