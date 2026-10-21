import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { FILE_TYPES, MAX_FILE, TOO_BIG, isSha256, isUploadPath } from "@/lib/fileRules";

export const maxDuration = 60;

// What each kind of file starts with. A file whose first bytes don't match its type is refused.
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  "application/pdf": (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

// Step 2 of an upload. The server reads back what was uploaded (to the one-time path step 1 gave out) and
// checks it really is the file the phone described (same fingerprint, right type, not too big) before anyone
// can be given it in place of their own copy. Then the file is recorded and the student owns it.
export async function POST(request: Request) {
  const { user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const db = adminClient();
  if (!db) return fail("Uploads aren't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const sha = String(b.sha256 || "").toLowerCase(), mime = String(b.mime || ""), path = String(b.path || "");
  const pages = Number.isInteger(b.pages) && b.pages > 0 && b.pages < 5000 ? b.pages : null;
  if (!isSha256(sha) || !FILE_TYPES[mime] || !isUploadPath(path, sha, mime)) return fail("Couldn't read that file. Try again.");

  const done = () => db.from("pending_uploads").delete().eq("path", path);
  const own = async (fileId: string) => {
    await done();
    await db.from("file_owners").upsert({ file_id: fileId, user_id: user.id }, { onConflict: "file_id,user_id", ignoreDuplicates: true });
    return NextResponse.json({ fileId });
  };
  // Someone finished uploading the same file first: use theirs and drop this copy.
  const { data: found } = await db.from("files").select("id,path").eq("sha256", sha).maybeSingle();
  if (found) {
    if (found.path !== path) await db.storage.from("library").remove([path]);
    return own(found.id);
  }

  const { data: blob } = await db.storage.from("library").download(path);
  if (!blob) return fail("The upload didn't arrive. Try again.");
  const buf = Buffer.from(await blob.arrayBuffer());
  const bad = async (msg: string) => { await db.storage.from("library").remove([path]); await done(); return fail(msg); };
  if (buf.length > MAX_FILE) return bad(TOO_BIG);
  if (createHash("sha256").update(buf).digest("hex") !== sha) return bad("The upload didn't arrive complete. Try again.");
  if (!MAGIC[mime](buf)) return bad("That doesn't look like a real PDF or photo.");

  await db.from("files").upsert({ sha256: sha, path, mime, size: buf.length, pages, created_by: user.id }, { onConflict: "sha256", ignoreDuplicates: true });
  const { data: row } = await db.from("files").select("id,path").eq("sha256", sha).maybeSingle();
  if (!row) return fail("Couldn't save that file. Try again.", 502);
  if (row.path !== path) await db.storage.from("library").remove([path]); // lost a race to an identical upload
  return own(row.id);
}
