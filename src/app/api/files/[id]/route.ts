import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";

// A link to open (or save offline) an original file, valid for an hour. The student's own session decides
// whether they may see it (files are readable only by their owners and the people they're shared with).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const { data: f } = await supabase.from("files").select("path,mime,size").eq("id", id).maybeSingle();
  if (!f) return fail("That file was removed, or it isn't shared with you.", 404);
  const db = adminClient();
  if (!db) return fail("Files aren't switched on yet.", 503);
  const { data, error } = await db.storage.from("library").createSignedUrl(f.path, 3600);
  if (error || !data) return fail("Couldn't open that file. Try again.", 502);
  return NextResponse.json({ url: data.signedUrl, mime: f.mime, size: f.size }, { headers: { "Cache-Control": "private, no-store" } });
}
