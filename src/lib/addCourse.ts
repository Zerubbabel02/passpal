import type { SupabaseClient } from "@supabase/supabase-js";

export type Course = { id: string; code: string; name: string };

// Tidies "cs324" into "CS 324" so the same course isn't added twice under different spellings.
export function normaliseCode(raw: string) {
  const s = raw.trim().toUpperCase().replace(/\s+/g, " ");
  const m = s.match(/^([A-Z]{2,5})\s?(\d{3,4}[A-Z]?)$/);
  return m ? `${m[1]} ${m[2]}` : s;
}

// Finds a course by code, or creates it (needs migration 004). Returns the course or an error message.
export async function findOrAddCourse(sb: SupabaseClient, userId: string, codeRaw: string, nameRaw: string): Promise<Course | string> {
  const code = normaliseCode(codeRaw);
  const name = nameRaw.trim() || code;
  if (code.length < 3) return "Type a course code, like CS 324.";
  const { data: found } = await sb.from("courses").select("id,code,name").ilike("code", code).maybeSingle();
  if (found) return found as Course;
  const { data, error } = await sb.from("courses").insert({ code, name, created_by: userId }).select("id,code,name").single();
  if (error) return /policy|permission/i.test(error.message) ? "Adding new courses isn't switched on yet (the owner needs to run migration 004)." : error.message;
  return data as Course;
}
