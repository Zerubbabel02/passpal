"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAny, type Got } from "./index";
import { uploadPics, type SentPic } from "./upload";

// For places that keep notes as text (Make a quiz, the library): the file's words, with each picture replaced
// by Kiki's full description of it ("[Picture 3: a diagram of ...]"), so quizzes can come from diagrams too.
// If Kiki can't look at the pictures right now, the words are still returned (`described` is false).
export async function readForText(f: File, sb: SupabaseClient, userId: string, step?: (s: string) => void): Promise<{ got: Got; text: string; described: boolean }> {
  const got = await readAny(f, step);
  if (!got.pics.length) return { got, text: got.text, described: true };
  const pics = await uploadPics(sb, userId, got.pics, (d, t) => step?.(`Uploading pictures ${d} of ${t}...`));
  try {
    const d = await describePics(f.name, pics, step);
    return { got, text: mergeDescriptions(got.text, d), described: d.size > 0 };
  } catch (e) {
    console.error("Describing pictures failed:", e);
    return { got, text: got.text, described: false };
  }
}

export async function describePics(name: string, pics: SentPic[], step?: (s: string) => void) {
  const out = new Map<number, string>();
  for (let k = 0; k < pics.length; k += 24) {
    step?.(`Kiki is looking at the pictures (${Math.min(k + 24, pics.length)} of ${pics.length})...`);
    const part = pics.slice(k, k + 24).map((p, j) => ({ n: k + j + 1, path: p.path, label: p.label }));
    const res = await fetch("/api/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, pics: part }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Kiki couldn't look at the pictures. Try again.");
    for (const p of (d.pictures ?? []) as { n: number; text: string }[]) out.set(p.n, p.text.trim());
  }
  return out;
}

// "[Picture 3]" -> "[Picture 3: <description>]"; a picture with no mark in the text goes at the end. A photo on
// its own, or a whole scanned page, becomes plain text (it *is* the notes, not a picture inside them).
export function mergeDescriptions(text: string, d: Map<number, string>) {
  const seen = new Set<number>();
  const onlyPictures = !text.replace(/\[Picture \d+(?:: [^\]]*)?\]/g, "").replace(/--- Page \d+ ---/g, "").trim();
  const t = text.replace(/\[Picture (\d+)(?:: [^\]]*)?\]/g, (m, s: string) => {
    const x = d.get(+s);
    if (!x) return m;
    seen.add(+s);
    return onlyPictures || /whole page/.test(m) ? x : `[Picture ${s}: ${x}]`;
  });
  const rest = [...d.entries()].filter(([n]) => !seen.has(n)).map(([n, x]) => `[Picture ${n}: ${x}]`);
  return rest.length ? `${t}\n\n${rest.join("\n\n")}` : t;
}
