import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, getAI, NO_KEY, textOf, parseJson, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";

export const maxDuration = 60;

const Form = z.object({ courses: z.array(z.object({ code: z.string(), name: z.string() })) });
const READ = "This should be a Nigerian student's course registration form. List every course on it, with its course code and course title exactly as printed. " +
  "Return only codes and titles. Never return the student's name, matric number, or any other personal detail. If this isn't a course form, return an empty list.";
const IMAGES = ["image/jpeg", "image/png", "image/webp"] as const;
type ImgType = (typeof IMAGES)[number];

// Reads the courses off a course form. The photo is only passed to Kiki and is never stored, because the form shows
// a name, a matric number and a passport photo. The student ticks the list before anything saves.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail("No photo received.");
  if (file.size > 4_000_000) return fail("That file is over 4 MB. Try a smaller photo.");
  const isPdf = file.type === "application/pdf";
  if (!isPdf && !IMAGES.includes(file.type as ImgType)) return fail("Please use a photo (JPG or PNG) or a PDF.");

  if (!(await withinLimit(user.id, "form"))) return fail(OVER_LIMIT, 429);

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const block: Anthropic.ContentBlockParam = isPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
    : { type: "image", source: { type: "base64", media_type: file.type as ImgType, data } };

  try {
    const msg = await ai.messages.parse({ model: MODEL, max_tokens: 3000, messages: [{ role: "user", content: [block, { type: "text", text: READ }] }],
      output_config: { ...effort("low"), format: zodOutputFormat(Form) } });
    const out = (msg.parsed_output ?? parseJson(textOf(msg))) as z.infer<typeof Form> | null;
    const courses = (out?.courses ?? [])
      .map((c) => ({ code: c.code.trim().slice(0, 20), name: c.name.trim().slice(0, 120) }))
      .filter((c) => /\d/.test(c.code))
      .slice(0, 40);
    return NextResponse.json({ courses });
  } catch (e) {
    return fail(aiError(e), 502);
  }
}
