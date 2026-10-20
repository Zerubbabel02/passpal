import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { MODEL, effort, getAI, NO_KEY, textOf, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { cleanDay, recordPractice } from "@/lib/practice";

export const maxDuration = 60;

// Kiki chat. Saves both sides of the conversation so it shows up again next time.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const { message, courseId, history, tone, day } = await request.json().catch(() => ({}));
  const text = String(message ?? "").trim().slice(0, 8000);
  if (!text) return fail("Type a message first.");

  let label = "";
  if (courseId) {
    const { data: c } = await supabase.from("courses").select("code, name").eq("id", courseId).maybeSingle();
    if (c) label = `${c.code} - ${c.name}`;
  }
  await supabase.from("chat_messages").insert({ user_id: user.id, role: "user", content: text, course_id: courseId || null });

  const style = tone === "naija"
    ? " You may sprinkle light, friendly Nigerian pidgin (like 'oya', 'no wahala'), but keep explanations in clear English."
    : tone === "focused" ? " Be brief and to the point. No small talk." : " Be warm and encouraging.";
  const system = `You are Kiki, PassPal's African grey parrot study buddy, helping a Nigerian university student.${label ? ` The student is studying ${label}; keep answers relevant to that course.` : ""}
Explain clearly and simply, like a patient senior student. Use short paragraphs, **bold** for key terms and lists where they help. For small diagrams (automata, tables, worked steps) use a short code block.
If asked to quiz the student, ask one question at a time and wait for their answer. Never invent facts; say so if you're unsure.${style}`;

  // Rebuild recent history: start with a user turn and merge back-to-back turns from the same side.
  const past: Anthropic.MessageParam[] = [];
  for (const m of (Array.isArray(history) ? history : []).slice(-16) as { role: string; content: string }[]) {
    const role = m.role === "assistant" ? "assistant" : "user";
    const content = String(m.content ?? "").slice(0, 6000);
    if (!content) continue;
    const prev = past[past.length - 1];
    if (prev && prev.role === role) prev.content = `${prev.content}\n\n${content}`;
    else if (past.length || role === "user") past.push({ role, content });
  }
  if (past.length && past[past.length - 1].role === "user") past[past.length - 1].content = `${past[past.length - 1].content}\n\n${text}`;
  else past.push({ role: "user", content: text });

  let reply = "";
  try {
    const msg = await ai.messages.create({ model: MODEL, max_tokens: 4000, system, messages: past, output_config: { ...effort("low") } });
    reply = textOf(msg) || "Hmm, I lost my train of thought. Could you ask that again?";
  } catch (e) {
    return fail(aiError(e), 502);
  }
  await supabase.from("chat_messages").insert({ user_id: user.id, role: "assistant", content: reply, course_id: courseId || null });

  // Studying with Kiki counts for the streak: from the 3rd answered question of the day, practice is recorded
  // (+5 XP). The "chat:<day>" key makes sure that happens only once a day, even if a reply failed earlier.
  const d = cleanDay(day);
  const dayStart = new Date(`${d}T00:00:00+01:00`).toISOString(); // Nigeria time (UTC+1)
  const { count } = await supabase.from("chat_messages").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("role", "assistant").gte("created_at", dayStart);
  if ((count ?? 0) >= 3) await recordPractice(supabase, user.id, { key: `chat:${d}`, xp: 5, seconds: 180, day: d, kind: "chat", text: "studied with Kiki", courseId: courseId || null });
  return NextResponse.json({ reply });
}
