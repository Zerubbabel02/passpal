import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { FILE_TYPES, MAX_FILE, TOO_BIG, isSha256, uploadPath } from "@/lib/fileRules";

// Step 1 of an upload. The phone sends the file's fingerprint (SHA-256), size and type.
// Already stored (someone uploaded the same file before)? The student gets it at once, nothing is uploaded.
// Otherwise they get a one-time link to upload it straight to storage, then call /api/files/commit.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("Uploads aren't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const sha = String(b.sha256 || "").toLowerCase(), size = Number(b.size), mime = String(b.mime || "");
  if (!isSha256(sha)) return fail("Couldn't read that file. Try again.");
  if (!FILE_TYPES[mime]) return fail("That kind of file can't be kept in the library. Try a PDF, an Office file or a photo.");
  if (!(size > 0) || size > MAX_FILE) return fail(TOO_BIG);

  const { data: found } = await db.from("files").select("id,size").eq("sha256", sha).maybeSingle();
  if (found) {
    if (Number(found.size) !== size) return fail("Couldn't read that file. Try again.");
    await db.from("file_owners").upsert({ file_id: found.id, user_id: user.id }, { onConflict: "file_id,user_id", ignoreDuplicates: true });
    return NextResponse.json({ fileId: found.id });
  }
  // Fair use: up to 60 new uploads a day per student, counting ones started but never finished (the daily job
  // in /api/cron/reminders removes those after a few hours).
  const since = new Date(Date.now() - 86400000).toISOString();
  const [{ data: done }, { count: started }] = await Promise.all([
    db.from("files").select("size").eq("created_by", user.id).gte("created_at", since),
    db.from("pending_uploads").select("path", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since),
  ]);
  // And up to 500 MB a day, so one student can't fill the storage.
  const stored = (done ?? []).reduce((sum, f) => sum + Number(f.size), 0);
  if ((done?.length ?? 0) + (started ?? 0) >= 60 || stored + size > 500 * 1048576) return fail("That's a lot of uploads for one day. Try again tomorrow.", 429);

  const path = uploadPath(sha, mime);
  const { data, error } = await db.storage.from("library").createSignedUploadUrl(path, { upsert: false });
  if (error || !data) return fail("Couldn't start the upload. Try again.", 502);
  await db.from("pending_uploads").insert({ path, user_id: user.id });
  return NextResponse.json({ path, token: data.token });
}
