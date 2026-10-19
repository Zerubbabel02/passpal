import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { MODEL, effort, getAI, NO_KEY, textOf, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";

export const maxDuration = 60;

// Reads a PDF or a photo (including handwriting) and returns the text.
export async function POST(request: Request) {
  const { user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail("No file received.");
  if (file.size > 4_000_000) return fail("That file is over 4 MB. Try a smaller one or split the PDF.");

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const images = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
  type ImgType = (typeof images)[number];
  if (!isPdf && !images.includes(file.type as ImgType)) return fail("Please upload a PDF or a photo (JPG or PNG).");

  const block: Anthropic.ContentBlockParam = isPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
    : { type: "image", source: { type: "base64", media_type: file.type as ImgType, data } };

  try {
    const msg = await ai.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { ...effort("low") },
      messages: [{ role: "user", content: [block, { type: "text", text:
        "Transcribe all the text in this study material exactly as written, including any handwriting. Keep headings, numbering and lists. " +
        "Describe diagrams in one short line in [brackets]. Output only the transcribed text, with no introduction." }] }],
    });
    const text = textOf(msg);
    if (!text) return fail("Kiki couldn't find any text in that file.");
    return NextResponse.json({ text });
  } catch (e) {
    return fail(aiError(e), 502);
  }
}
