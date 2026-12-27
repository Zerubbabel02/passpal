import { NextResponse, after } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { pushTo } from "@/lib/push";

const TYPES = ["past_question", "handout", "notes"];

// Adds an official item to a class's School library. Only that class's rep or assistant reps (while their
// role lasts) and admins can. The same file can't be added to a school's library twice.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("The School library isn't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const title = String(b.title || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const itemType = TYPES.includes(b.item_type) ? b.item_type : "handout";
  const level = String(b.level || ""), deptId = String(b.department_id || ""), session = String(b.session || "");
  const content = typeof b.content === "string" ? b.content.trim().slice(0, 400000) : "";
  const fileId = b.fileId ? String(b.fileId) : null;
  if (title.length < 3) return fail("Give it a title.");
  if (!/^\d{3}$/.test(level) || !deptId) return fail("Pick the class (department and level).");
  if (!/^\d{4}\/\d{4}$/.test(session)) return fail("Pick the session.");
  if (!fileId && content.length < 20) return fail("Upload a PDF or photo, or type the content.");

  const { data: me } = await supabase.from("profiles").select("school_id,display_name,full_name").eq("id", user.id).maybeSingle();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  const schoolId = me?.school_id;
  if (!schoolId) return fail("Pick your school first.");
  const { data: dept } = await db.from("departments").select("id,school_id").eq("id", deptId).maybeSingle();
  if (!dept || (dept.school_id && dept.school_id !== schoolId)) return fail("That department isn't at your school.");
  const { data: role } = await db.from("class_roles").select("role").eq("user_id", user.id).eq("status", "active").gt("ends_at", new Date().toISOString())
    .eq("school_id", schoolId).eq("department_id", deptId).eq("level", level).limit(1).maybeSingle();
  if (!role && !isAdmin) return fail("Only this class's rep and assistant reps can add to its library.", 403);

  if (fileId) {
    const { data: owns } = await db.from("file_owners").select("file_id").eq("file_id", fileId).eq("user_id", user.id).maybeSingle();
    if (!owns) return fail("Upload the file again, then try.");
    const { data: dup } = await db.from("library_items").select("id,title").eq("school_id", schoolId).eq("file_id", fileId).neq("status", "removed").limit(1).maybeSingle();
    if (dup) return NextResponse.json({ error: `This file is already in the library as "${dup.title}".`, id: dup.id }, { status: 409 });
  }
  let courseId: string | null = b.course_id ? String(b.course_id) : null;
  if (courseId) {
    const { data: c } = await db.from("courses").select("school_id").eq("id", courseId).maybeSingle();
    if (!c || c.school_id !== schoolId) courseId = null;
  }
  const full = (me?.full_name || "").trim().split(" ");
  const name = me?.display_name || (full[0] ? `${full[0]}${full[1] ? " " + full[1][0] + "." : ""}` : "Class rep");
  const { data: item, error } = await db.from("library_items").insert({
    uploaded_by: user.id, uploader_name: name, uploader_role: role?.role ?? "admin", school_id: schoolId, department_id: deptId, level, session,
    course_id: courseId, title, item_type: itemType, year: typeof b.year === "string" ? b.year.trim().slice(0, 9) || null : null,
    content: content || null, file_id: fileId, status: "active",
  }).select("id").single();
  if (error || !item) return fail(/library_items_school_file/.test(error?.message || "") ? "This file is already in the library." : "Couldn't add it. Try again.", 502);
  await db.from("library_moderation").insert({ item_id: item.id, action: "add", by_user: user.id });
  if (courseId) after(() => arrived(item.id, { school_id: schoolId, department_id: deptId, level, course_id: courseId!, kind: itemType }, user.id));
  return NextResponse.json({ id: item.id });
}

// Classmates who asked for this (AskFiles) hear that it's here, and their request is done.
async function arrived(itemId: string, what: { school_id: string; department_id: string; level: string; course_id: string; kind: string }, by: string) {
  const db = adminClient()!;
  const { data } = await db.from("library_requests").update({ done_at: new Date().toISOString() }).match(what).is("done_at", null).select("user_id");
  const to = (data ?? []).map((r) => r.user_id as string).filter((x) => x !== by);
  if (!to.length) return;
  const { data: c } = await db.from("courses").select("code").eq("id", what.course_id).maybeSingle();
  await pushTo(to, { kind: "share", title: `${c?.code ?? "Your course"}: ${what.kind === "past_question" ? "a past question is" : what.kind === "notes" ? "notes are" : "a handout is"} here`,
    body: "You asked for it, and it's in the School library now.", url: `/library/item/${itemId}?k=p`, tag: `file-${what.course_id}` }, { ttl: 3 * 86400 }).catch(() => 0);
}
