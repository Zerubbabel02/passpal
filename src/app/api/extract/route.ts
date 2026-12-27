import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL, effort, getAI, NO_KEY, textOf, parseJson, aiError } from "@/lib/ai";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";

export const maxDuration = 120;

const Described = z.object({ pictures: z.array(z.object({ n: z.number(), text: z.string() })) });
const LOOK = "For each picture, write down everything a student needs from it, so it can be studied and quizzed on without seeing the picture:\n" +
  "- copy every word in it exactly (including handwriting, labels, numbers and units), keeping headings, lists and question numbers;\n" +
  "- describe any diagram, chemical structure, graph, chart or table fully: what it shows, every label, how the parts connect (arrows, steps, flow), and every value.\n" +
  "Don't add anything that isn't in the picture. Give one entry per picture, with its number.";

// Two ways in:
//  - JSON { name, pics: [{ n, path, label }] }: pictures a file's reader uploaded (diagrams, slide pictures, PDF
//    pages, scanned pages, photos). Kiki describes each one in full (up to 24 per call; the phone sends more in
//    turns) and the phone puts the descriptions into the file's text.
//  - a form with one PDF or photo (older app versions): Kiki transcribes it.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const ai = getAI();
  if (!ai) return fail(NO_KEY, 503);
  if (!(await withinLimit(user.id, "read"))) return fail(OVER_LIMIT, 429);

  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const b = await request.json().catch(() => ({}));
    const name = String(b.name ?? "your file").replace(/["\r\n]+/g, " ").slice(0, 120);
    const ok = new RegExp(`^${user.id}/[0-9a-f-]{36}\\.jpg$`);
    const pics = (Array.isArray(b.pics) ? b.pics : []).slice(0, 24)
      .filter((p: Record<string, unknown>) => typeof p?.path === "string" && ok.test(p.path) && Number.isInteger(p?.n))
      .map((p: Record<string, unknown>) => ({ n: p.n as number, path: p.path as string, label: String(p.label ?? "").replace(/[\r\n]+/g, " ").slice(0, 160) }));
    if (!pics.length) return NextResponse.json({ pictures: [] });
    const data = await Promise.all(pics.map(async (p: { path: string }) => {
      const { data } = await supabase.storage.from("chat").download(p.path);
      return data ? Buffer.from(await data.arrayBuffer()).toString("base64") : null;
    }));
    // Six pictures per question to Kiki, all at once.
    const groups: { n: number; label: string; data: string }[][] = [];
    pics.forEach((p: { n: number; label: string }, i: number) => {
      if (!data[i]) return;
      if (!groups.length || groups[groups.length - 1].length >= 6) groups.push([]);
      groups[groups.length - 1].push({ n: p.n, label: p.label, data: data[i]! });
    });
    try {
      const done = await Promise.all(groups.map(async (g) => {
        const content: Anthropic.ContentBlockParam[] = g.flatMap((p) => [
          { type: "text" as const, text: `${p.label || `Picture ${p.n}`} (number ${p.n}):` },
          { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: p.data } },
        ]);
        content.push({ type: "text", text: `These pictures come from the study material "${name}".\n${LOOK}` });
        const msg = await ai.messages.parse({ model: MODEL, max_tokens: 16000, messages: [{ role: "user", content }],
          output_config: { ...effort("low"), format: zodOutputFormat(Described) } });
        const out = (msg.parsed_output ?? parseJson(textOf(msg))) as z.infer<typeof Described> | null;
        return (out?.pictures ?? []).filter((x) => g.some((p) => p.n === x.n) && x.text.trim());
      }));
      return NextResponse.json({ pictures: done.flat() });
    } catch (e) {
      return fail(aiError(e), 502);
    }
  }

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
        "Describe each diagram, structure, chart or table fully in [brackets]: what it shows, every label, how the parts connect, and every value. Output only the transcribed text, with no introduction." }] }],
    });
    const text = textOf(msg);
    if (!text) return fail("Kiki couldn't find any text in that file.");
    return NextResponse.json({ text });
  } catch (e) {
    return fail(aiError(e), 502);
  }
}
