import type { SupabaseClient } from "@supabase/supabase-js";
import type { Course } from "./addCourse";

export type ClassCourse = Course & { level: string; picks: number; official: boolean; can_verify: boolean };

// Every course on the student's department's lists, at any level (migration 020).
export async function classCourses(sb: SupabaseClient): Promise<ClassCourse[]> {
  const { data } = await sb.rpc("class_courses");
  return (data ?? []) as ClassCourse[];
}

// One entry per course, for screens that don't care which level linked it.
export function uniqueCourses<T extends Course>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((c) => !seen.has(c.id) && !!seen.add(c.id));
}

// For course dropdowns: the student's own courses, then everything else at their school.
export async function splitCourses(sb: SupabaseClient): Promise<{ mine: Course[]; rest: Course[] }> {
  const [{ data: all }, { data: picks }] = await Promise.all([
    sb.rpc("school_courses").select("id,code,name"),
    sb.from("profile_courses").select("course_id"),
  ]);
  const ids = new Set(((picks ?? []) as { course_id: string }[]).map((p) => p.course_id));
  const list = (all ?? []) as Course[];
  return { mine: list.filter((c) => ids.has(c.id)), rest: list.filter((c) => !ids.has(c.id)) };
}

// For Kiki when a student has picked nothing: their class's list, or the school's if the class has none yet.
export async function classOrSchoolCourses(sb: SupabaseClient, level: string | null): Promise<Course[]> {
  const cls = uniqueCourses((await classCourses(sb)).filter((c) => c.level === level));
  if (cls.length) return cls;
  const { data } = await sb.rpc("school_courses").select("id,code,name");
  return (data ?? []) as Course[];
}
