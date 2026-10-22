import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MODEL, effort, getAI, NO_KEY, textOf, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { cleanDay, recordPractice } from "@/lib/practice";
import { NO_QUIZ_TEXT, challengeQuestions, declined, hasMaterial, practiceQuestions, researchTopic, saveQuiz, type Material } from "@/lib/quizgen";
import { sendChallenge } from "@/lib/challenge";
import { cleanAttachments, type ChatAttachment, type ChatCard, type FileText } from "@/lib/chat";

// Up to 2 minutes: a topic quiz first researches the topic (sometimes on the web), and big challenges are
// written in parallel batches.
export const maxDuration = 120;

type Row = { role: string; content: string; attachments: ChatAttachment[] | null; files_text: FileText[] | null; card: ChatCard | null };
type Buddy = { id: string; name: string; username: string | null; full: string | null };
const HISTORY = 24;            // messages of this chat Kiki sees
const MAX_SEEN_FILES = 8;      // photos/scanned PDFs re-sent with each turn (newest first)
const MAX_SEEN_BYTES = 20 * 1024 * 1024;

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

// Kiki chat. Each conversation is a chat (migration 016); the history panel lists them. A message can carry up
// to 5 files: Kiki reads typed PDFs (their text), photos and scanned PDFs (it looks at them). Kiki can also build
// a practice quiz or send a buddy challenge from those files (tools above); the result shows as a card.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const body = await request.json().catch(() => ({}));
  const text = String(body.message ?? "").trim().slice(0, 8000);
  const { attachments, texts } = cleanAttachments(body.attachments, user.id);
  if (!text && !attachments.length) return fail("Type a message first.");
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
    if (error || !data) return fail("Couldn't start a chat. Try again.", 500);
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
  if (insErr) return fail("Couldn't send that. Try again.", 500);
  const paths = attachments.flatMap((a) => (a.path ? [a.path] : []));
  if (paths.length) await supabase.from("chat_files").upsert(paths.map((path) => ({ path, user_id: user.id })));
  rows.push(mine);

  // Files Kiki looks at again this turn (newest first, within limits); older ones become a note.
  const files = await loadFiles(supabase, rows);
  const messages = toMessages(rows, files);
  const material = materialOf(rows, files);

  const style = tone === "naija"
    ? " You may sprinkle light, friendly Nigerian pidgin (like 'oya', 'no wahala'), but keep explanations in clear English."
    : tone === "focused" ? " Be brief and to the point. No small talk." : " Be warm and encouraging.";
  const system = `You are Kiki, PassPal's African grey parrot study buddy, helping a Nigerian university student.${label ? ` The student is studying ${label}; keep answers relevant to that course.` : ""}
Explain clearly and simply, like a patient senior student. Use short paragraphs, **bold** for key terms and lists where they help. For small diagrams (automata, tables, worked steps) use a short code block.
The student can attach PDFs and photos (lecture notes, past questions, handwritten work). Read them carefully and answer from them when they ask about them.
If asked to quiz the student here in the chat, ask one question at a time and wait for their answer. If they want a quiz to take in PassPal (or say "make me a quiz", "set a CBT"), use make_quiz: from their files, or on any topic they name even with no files (put it in topic). If they want a quiz for them and a friend, use challenge_buddy; their study buddies are: ${buddies.length ? buddies.map((b) => `${b.name}${b.username ? ` (@${b.username})` : ""}`).join(", ") : "none yet (they can add buddies in Study buddies)"}. If they didn't say which buddy, ask. PassPal shows what a tool made, so don't list the questions yourself.
Never invent facts; say so if you're unsure. Refer to other students by name; don't guess whether someone is "he" or "she".${style}`;

  let reply = "", card: ChatCard | null = null;
  try {
    const msg = await ai.messages.create({ model: MODEL, max_tokens: 4000, system, messages, tools: TOOLS, tool_choice: { type: "auto" },
      cache_control: { type: "ephemeral" }, output_config: { ...effort("low") } });
    reply = textOf(msg);
    const call = msg.stop_reason === "tool_use" ? msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use") : undefined;
    if (call) {
      const r = await runTool(call, { ai, supabase, userId: user.id, courseId: chat.course_id, material, buddies });
      reply = [reply, r.text].filter(Boolean).join("\n\n");
      card = r.card ?? null;
    }
    reply ||= "Hmm, I lost my train of thought. Could you ask that again?";
  } catch (e) {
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
  if ((count ?? 0) >= 3) await recordPractice(user.id, { key: `chat:${d}`, xp: 5, seconds: 180, day: d, kind: "chat", text: "studied with Kiki", courseId: chat.course_id });
  return NextResponse.json({ reply, card, chatId });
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

// Photos and scanned PDFs from this chat, newest first, as Claude content blocks keyed by storage path.
async function loadFiles(sb: SupabaseClient, rows: Row[]) {
  const out = new Map<string, Anthropic.ContentBlockParam>();
  let bytes = 0;
  const wanted = rows.slice().reverse().flatMap((r) => r.attachments ?? []).filter((a) => a.path);
  for (const a of wanted) {
    if (out.size >= MAX_SEEN_FILES || bytes >= MAX_SEEN_BYTES) break;
    const { data } = await sb.storage.from("chat").download(a.path!);
    if (!data) continue;
    const buf = Buffer.from(await data.arrayBuffer());
    if (bytes + buf.length > MAX_SEEN_BYTES) continue;
    bytes += buf.length;
    out.set(a.path!, a.kind === "image"
      ? { type: "image", source: { type: "base64", media_type: a.mime as "image/jpeg" | "image/png" | "image/webp", data: buf.toString("base64") } }
      : { type: "document", title: a.name, source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
  }
  return out;
}

// The chat as Claude messages: each student turn = its files (or a note when no longer attached) + its words.
// Starts with a student turn; turns from the same side are merged.
function toMessages(rows: Row[], files: Map<string, Anthropic.ContentBlockParam>): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const r of rows) {
    const role = r.role === "assistant" ? "assistant" : "user";
    let blocks: Anthropic.ContentBlockParam[];
    if (role === "user") {
      blocks = [];
      for (const t of r.files_text ?? []) blocks.push({ type: "document", title: t.name, source: { type: "text", media_type: "text/plain", data: t.text } });
      const missing: string[] = [];
      for (const a of r.attachments ?? []) {
        if (!a.path) continue;
        const b = files.get(a.path);
        if (b) blocks.push(b); else missing.push(`${a.kind === "image" ? "photo" : "PDF"} "${a.name}"`);
      }
      const words = r.content.trim() || "(I've attached these files.)";
      blocks.push({ type: "text", text: missing.length ? `[Earlier in this chat I attached ${missing.join(", ")}; it's no longer shown to you.]\n\n${words}` : words });
    } else {
      const note = r.card ? `\n\n[PassPal: you ${r.card.type === "quiz" ? `made a ${r.card.n}-question quiz "${r.card.title}" for the student` : `sent ${r.card.buddy} a ${r.card.n}-question challenge "${r.card.title}"`}.]` : "";
      blocks = [{ type: "text", text: (r.content.trim() || "...") + note }];
    }
    const prev = out[out.length - 1];
    if (prev && prev.role === role) (prev.content as Anthropic.ContentBlockParam[]).push(...blocks);
    else if (out.length || role === "user") out.push({ role, content: blocks });
  }
  return out;
}

// What a quiz or challenge is made from: the chat's files, or (with none) the conversation itself.
function materialOf(rows: Row[], files: Map<string, Anthropic.ContentBlockParam>): Material {
  const texts = rows.flatMap((r) => r.files_text ?? []).map((t) => `=== ${t.name} ===\n${t.text}`);
  const blocks = [...files.values()];
  if (texts.length || blocks.length) return { text: texts.join("\n\n"), files: blocks };
  return { text: rows.map((r) => r.content).join("\n\n"), files: [] };
}

type ToolCtx = { ai: Anthropic; supabase: SupabaseClient; userId: string; courseId: string | null; material: Material; buddies: Buddy[] };
async function runTool(call: Anthropic.ToolUseBlock, c: ToolCtx): Promise<{ text: string; card?: ChatCard }> {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const title = String(input.title ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || "Kiki's quiz";
  const noNotes = !hasMaterial(c.material) || (!c.material.files.length && c.material.text.length < 400);
  // Kiki sometimes names the topic only in the title ("AFCON History Challenge"); with no notes, that's the topic.
  const fromTitle = noNotes ? String(input.title ?? "").replace(/\b(challenge|quiz|showdown|battle|test)\b/gi, " ") : "";
  const topic = (String(input.topic ?? "").trim() || fromTitle).replace(/\s+/g, " ").trim().slice(0, 300);
  const n0 = Math.round(Number(input.num_questions)) || 10;
  if (topic) {
    // Any topic: a fact sheet first (with a web search for current affairs), then questions from it.
    try { c.material = (await researchTopic(c.ai, topic, call.name === "challenge_buddy" ? Math.min(110, Math.max(30, n0 + 10)) : Math.min(60, Math.max(30, n0 * 2)))).material; }
    catch (e) { if (declined(e)) return { text: NO_QUIZ_TEXT }; throw e; }
  } else if (noNotes) {
    return { text: "Tell me a topic (like \"Nigerian history\" or \"current affairs\"), or tap **+** to attach your notes, and I'll make the quiz." };
  }

  if (call.name === "make_quiz") {
    const n = Math.max(3, Math.min(30, Math.round(Number(input.num_questions)) || 10));
    const theory = input.question_type === "theory";
    const diff = ["easy", "medium", "hard"].includes(String(input.difficulty)) ? String(input.difficulty) : "mixed";
    const questions = await practiceQuestions(c.ai, c.material, { n, theory, diff });
    if (questions.length < 3) return { text: "I couldn't make enough questions from that. Try attaching more of your notes." };
    const id = await saveQuiz(c.supabase, c.userId, { courseId: c.courseId, handoutId: null, theory, diff, questions, title });
    return { text: `Done! Your ${questions.length}-question ${theory ? "theory" : "objective"} quiz is ready. Tap **Start quiz** when you're set.`,
      card: { type: "quiz", id, n: questions.length, title, theory } };
  }

  if (call.name === "challenge_buddy") {
    const b = findBuddy(c.buddies, String(input.buddy ?? ""));
    if ("ask" in b) return { text: b.ask };
    const n = Math.max(3, Math.min(100, Math.round(Number(input.num_questions)) || 10));
    const qtype = input.question_type === "fill" ? "fill" : "objective";
    const questions = await challengeQuestions(c.ai, c.material, { n, qtype });
    if (questions.length < 3) return { text: "I couldn't make enough questions from that. Try attaching more of your notes." };
    const r = await sendChallenge(c.supabase, c.userId, { opponentId: b.buddy.id, qtype, courseId: c.courseId, title, questions });
    if ("error" in r) return { text: r.error };
    return { text: `Challenge sent to ${b.buddy.name}: ${questions.length} questions${questions.length < n ? (topic ? " (all I could make on this topic)" : " (all I could make from your notes)") : ""}. Play your turn now; ${b.buddy.name} has 12 hours to play theirs.`,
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
