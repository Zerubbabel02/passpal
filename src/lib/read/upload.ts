"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pic } from "./pics";

// Pictures from a file go up to the private "chat" storage (the student's own folder), a few at a time, so
// Kiki can look at them. The daily clean-up deletes them after 30 days (or after a day if never sent).
export type SentPic = { path: string; w: number; h: number; label: string };

export async function uploadPics(sb: SupabaseClient, userId: string, pics: Pic[], progress?: (done: number, total: number) => void): Promise<SentPic[]> {
  const out: SentPic[] = new Array(pics.length);
  let next = 0, done = 0;
  const one = async () => {
    while (next < pics.length) {
      const i = next++, p = pics[i], path = `${userId}/${crypto.randomUUID()}.jpg`;
      let err: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const { error } = await sb.storage.from("chat").upload(path, p.blob, { contentType: "image/jpeg", upsert: false });
        err = error;
        if (!error) break;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
      if (err) throw new Error("Couldn't upload the file's pictures. Check your connection and try again.");
      out[i] = { path, w: p.w, h: p.h, label: p.label };
      progress?.(++done, pics.length);
    }
  };
  await Promise.all([one(), one(), one()]);
  return out;
}
