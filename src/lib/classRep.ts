import type { SupabaseClient } from "@supabase/supabase-js";
import { levelLabel } from "@/lib/levels";

// Class rep roles (migration 012). Used on Home, Profile, Settings, the Library and the class rep page.
export type Role = {
  id: string; role: "rep" | "assistant"; level: string; session: string; ends_at: string;
  school_id: string; department_id: string; school: string; department: string;
};
export type TeamMember = { user_id: string; role: "rep" | "assistant"; name: string; avatar_url: string | null; ends_at: string };

const one = <T,>(x: unknown) => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;

// The student's roles that are still running (powers last one session, about 12 months).
export async function myRoles(sb: SupabaseClient, userId: string): Promise<Role[]> {
  const { data } = await sb.from("class_roles").select("id,role,level,session,ends_at,school_id,department_id,schools(short),departments(name)")
    .eq("user_id", userId).eq("status", "active").gt("ends_at", new Date().toISOString()).order("starts_at", { ascending: false });
  return (data ?? []).map((r) => ({
    id: r.id, role: r.role, level: r.level, session: r.session, ends_at: r.ends_at, school_id: r.school_id, department_id: r.department_id,
    school: one<{ short: string }>(r.schools)?.short ?? "", department: one<{ name: string }>(r.departments)?.name ?? "",
  }));
}

export const roleName = (r: Pick<Role, "role">) => (r.role === "rep" ? "Class rep" : "Assistant class rep");
export const classLabel = (r: Pick<Role, "school" | "department" | "level">) => `${r.school} · ${r.department} · ${levelLabel(r.level)}`;
export const untilLabel = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });
