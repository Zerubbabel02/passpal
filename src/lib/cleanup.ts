import type { SupabaseClient } from "@supabase/supabase-js";

// Daily storage clean-up (called by the daily cron, /api/cron/reminders), so storage never fills up with files
// nobody can use:
//  - uploads that were started but never finished (no files row) after 3 hours;
//  - class rep proof files that no application uses, after a day (an application takes the files with it).
export async function cleanupStorage(db: SupabaseClient) {
  let uploads = 0, proofs = 0;
  const old = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  const { data: stale } = await db.from("pending_uploads").select("path").lt("created_at", old).limit(500);
  const paths = (stale ?? []).map((r) => r.path as string);
  if (paths.length) {
    // A file record may point at one of them (the commit finished but the pending row stayed): keep those.
    const { data: used } = await db.from("files").select("path").in("path", paths);
    const keep = new Set((used ?? []).map((r) => r.path as string));
    const gone = paths.filter((p) => !keep.has(p));
    if (gone.length) await db.storage.from("library").remove(gone);
    await db.from("pending_uploads").delete().in("path", paths);
    uploads = gone.length;
  }
  const { data: apps } = await db.from("rep_applications").select("proofs");
  const wanted = new Set((apps ?? []).flatMap((a) => (a.proofs as string[]) ?? []));
  const dayAgo = Date.now() - 86400000;
  const { data: folders } = await db.storage.from("proofs").list("", { limit: 1000 });
  for (const f of folders ?? []) {
    const { data: files } = await db.storage.from("proofs").list(f.name, { limit: 1000 });
    const drop = (files ?? []).filter((x) => x.created_at && Date.parse(x.created_at) < dayAgo && !wanted.has(`${f.name}/${x.name}`)).map((x) => `${f.name}/${x.name}`);
    if (drop.length) { await db.storage.from("proofs").remove(drop); proofs += drop.length; }
  }
  return { uploads, proofs };
}
