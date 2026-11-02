import type { SupabaseClient } from "@supabase/supabase-js";

export type Course = { id: string; code: string; name: string };

// Tidies "cs324" into "CS 324" so the same course isn't added twice under different spellings.
export function normaliseCode(raw: string) {
  const s = raw.trim().toUpperCase().replace(/\s+/g, " ");
  const m = s.match(/^([A-Z]{2,5})\s?(\d{3,4}[A-Z]?)$/);
  return m ? `${m[1]} ${m[2]}` : s;
}

// Finds a course by code at the student's school, or adds it there. Each school has its own courses
// (migration 010): "CS 324" at ATBU is not "CS 324" at UNILAG. Returns the course or an error message.
// schoolId: pass it when the student has just picked a school that isn't saved on their profile yet.
export async function findOrAddCourse(sb: SupabaseClient, userId: string, codeRaw: string, nameRaw: string, schoolId?: string | null): Promise<Course | string> {
  const code = normaliseCode(codeRaw);
  const name = nameRaw.trim() || code;
  if (code.length < 3) return "Type a course code, like CS 324.";
  const sid = schoolId !== undefined ? schoolId
    : ((await sb.from("profiles").select("school_id").eq("id", userId).maybeSingle()).data?.school_id as string | null) ?? null;
  if (!sid) return "Pick your school first (Profile, then Edit profile).";
  const { data: found } = await sb.from("courses").select("id,code,name").eq("school_id", sid).ilike("code", code).limit(1).maybeSingle();
  if (found) return found as Course;
  const { data, error } = await sb.from("courses").insert({ code, name, created_by: userId, school_id: sid }).select("id,code,name").single();
  if (error?.message.includes("course_limit")) return "You've added a lot of courses today. Try again tomorrow.";
  if (error) return /duplicate|unique/i.test(error.message) ? "That course is already on the list. Search for it instead." : "Couldn't add that course. Try again.";
  return data as Course;
}
