import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { FILE_TYPES, MAX_FILE, TOO_BIG, isSha256, uploadPath } from "@/lib/fileRules";

// Step 1 of an upload. The phone sends the file's fingerprint (SHA-256), size and type.
// Already stored (someone uploaded the same file before)? The student gets it at once, nothing is uploaded.
// Otherwise they get a one-time link to upload it straight to storage, then call /api/files/commit.
export async function POST(request: Request) {
  const { user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const db = adminClient();
  if (!db) return fail("Uploads aren't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const sha = String(b.sha256 || "").toLowerCase(), size = Number(b.size), mime = String(b.mime || "");
  if (!isSha256(sha)) return fail("Couldn't read that file. Try again.");
  if (!FILE_TYPES[mime]) return fail("Upload a PDF or a photo (JPG, PNG or WebP).");
  if (!(size > 0) || size > MAX_FILE) return fail(TOO_BIG);

  const { data: found } = await db.from("files").select("id").eq("sha256", sha).maybeSingle();
  if (found) {
    await db.from("file_owners").upsert({ file_id: found.id, user_id: user.id }, { onConflict: "file_id,user_id", ignoreDuplicates: true });
    return NextResponse.json({ fileId: found.id });
  }
  // Fair use: up to 60 new files a day per student.
  const { count } = await db.from("files").select("id", { count: "exact", head: true })
    .eq("created_by", user.id).gte("created_at", new Date(Date.now() - 86400000).toISOString());
  if ((count ?? 0) >= 60) return fail("That's a lot of uploads for one day. Try again tomorrow.", 429);

  const path = uploadPath(sha, mime);
  const { data, error } = await db.storage.from("library").createSignedUploadUrl(path, { upsert: false });
  if (error || !data) return fail("Couldn't start the upload. Try again.", 502);
  return NextResponse.json({ path, token: data.token });
}
