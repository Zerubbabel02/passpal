import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { adminClient } from "@/lib/supabase/admin";
import { NEWS, needs } from "@/lib/needs";
import AdminView, { type AdminData } from "./AdminView";

// Admin screen: class rep applications (with their proof), hidden School library items, school and department
// requests, tutors waiting for a check, and reports from tutor chats (a chat is read only here, after a report). Only admins (the owner for now); everyone else gets "not found".
export default async function AdminPage() {
  const { supabase } = await getMe();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) notFound();
  const db = adminClient();
  if (!db) return <main className="pgf"><p className="mu">The server key (SUPABASE_SERVICE_ROLE_KEY) isn&apos;t set, so the admin screen can&apos;t load.</p></main>;

  const [apps, roles, hidden, schools, depts, tutors, reports, comments, todo] = await Promise.all([
    db.from("rep_applications").select("id,user_id,role,level,session,note,proofs,created_at,schools(short,name),departments(name)").eq("status", "pending").order("created_at"),
    db.from("class_roles").select("id,user_id,role,level,session,ends_at,schools(short),departments(name)").eq("status", "active").order("created_at", { ascending: false }).limit(200),
    db.from("library_items").select("id,title,level,hidden_reason,hidden_at,hidden_by,schools(short),departments(name)").eq("status", "hidden").order("hidden_at", { ascending: false }),
    db.from("schools").select("id,name,short,kind,state,requested_by,created_at").eq("status", "pending").order("created_at"),
    db.from("departments").select("id,name,requested_by,created_at,schools(short)").eq("status", "pending").order("created_at"),
    db.from("tutors").select("id,bio,hourly_rate,subjects,verification_status,created_at").or("verification_status.is.null,verification_status.eq.pending").is("left_at", null).order("created_at"),
    db.from("booking_reports").select("id,booking_id,reporter_id,against_id,kind,reason,created_at").eq("status", "open").order("created_at"),
    db.from("tutor_ratings").select("id,tutor_id,student_id,stars,comment,created_at").not("comment", "is", null).is("comment_removed_at", null).order("created_at", { ascending: false }).limit(30),
    needs(db),
  ]);
  const reported = [...new Set((reports.data ?? []).map((r) => r.booking_id).filter(Boolean))] as string[];
  const { data: chat } = reported.length ? await db.from("booking_messages").select("id,booking_id,sender_id,kind,body,created_at").in("booking_id", reported).order("created_at") : { data: [] };
  const ids = [...new Set([...(apps.data ?? []).map((a) => a.user_id), ...(roles.data ?? []).map((r) => r.user_id), ...(hidden.data ?? []).map((h) => h.hidden_by),
    ...(schools.data ?? []).map((s) => s.requested_by), ...(depts.data ?? []).map((d) => d.requested_by), ...(tutors.data ?? []).map((t) => t.id),
    ...(reports.data ?? []).flatMap((r) => [r.reporter_id, r.against_id]), ...(comments.data ?? []).flatMap((c) => [c.tutor_id, c.student_id])].filter(Boolean))] as string[];
  const { data: people } = ids.length ? await db.from("profiles").select("id,full_name,display_name,email,school,department,level").in("id", ids) : { data: [] };
  const proofUrls: Record<string, string> = {};
  const paths = (apps.data ?? []).flatMap((a) => a.proofs as string[]);
  if (paths.length) {
    const { data } = await db.storage.from("proofs").createSignedUrls(paths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) proofUrls[s.path] = s.signedUrl;
  }
  const data = { apps: apps.data ?? [], roles: roles.data ?? [], hidden: hidden.data ?? [], schools: schools.data ?? [], depts: depts.data ?? [],
    tutors: tutors.data ?? [], reports: reports.data ?? [], comments: comments.data ?? [], chat: chat ?? [], people: people ?? [], proofUrls } as unknown as AdminData;
  return <AdminView data={data} waiting={todo.filter((n) => !NEWS.includes(n.kind)).length} />;
}
