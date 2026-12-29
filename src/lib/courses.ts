import type { SupabaseClient } from "@supabase/supabase-js";

export type MyCourse = { id: string; code: string; name: string; exam_date: string | null };
export type CourseStat = MyCourse & { readiness: number; attempts: number; quizzes: number; essays: number; handouts: number; papers: number };

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? x[0] ?? null : x ?? null);

// The student's courses. Falls back gracefully if migration 004 (exam_date) has not been run yet.
export async function myCourses(supabase: SupabaseClient, userId: string, strict = false): Promise<MyCourse[]> {
  const first = await supabase.from("profile_courses").select("exam_date, courses(id,code,name)").eq("profile_id", userId);
  const res = first.error ? await supabase.from("profile_courses").select("courses(id,code,name)").eq("profile_id", userId) : first;
  if (strict && res.error) throw new Error("The courses couldn't be read.");
  return ((res.data ?? []) as { exam_date?: string | null; courses: unknown }[])
    .map((r) => {
      const c = one(r.courses as MyCourse | MyCourse[]);
      return c ? { id: c.id, code: c.code, name: c.name, exam_date: r.exam_date ?? null } : null;
    })
    .filter((c): c is MyCourse => !!c)
    .sort((a, b) => a.code.localeCompare(b.code));
}

// Readiness = average quiz accuracy for the course, plus how much material exists for it.
export async function courseStats(supabase: SupabaseClient, userId: string, courses: MyCourse[], strict = false): Promise<CourseStat[]> {
  if (!courses.length) return [];
  const ids = courses.map((c) => c.id);
  const [atts, sets, essays, hand, papers] = await Promise.all([
    supabase.from("cbt_attempts").select("score,total,cbt_sets!inner(course_id)").eq("user_id", userId).not("completed_at", "is", null).in("cbt_sets.course_id", ids),
    supabase.from("cbt_sets").select("course_id").eq("user_id", userId).in("course_id", ids),
    supabase.from("essay_questions").select("course_id").eq("user_id", userId).in("course_id", ids),
    supabase.from("handouts").select("course_id").eq("user_id", userId).in("course_id", ids),
    supabase.from("library_items").select("course_id").in("course_id", ids),
  ]);
  if (strict && atts.error) throw new Error("The scores couldn't be read.");
  const count = (rows: { course_id: string | null }[] | null, id: string) => (rows ?? []).filter((r) => r.course_id === id).length;
  const acc: Record<string, { s: number; n: number }> = {};
  for (const a of (atts.data ?? []) as { score: number | null; total: number | null; cbt_sets: unknown }[]) {
    const cid = one(a.cbt_sets as { course_id: string } | { course_id: string }[])?.course_id;
    if (!cid || !a.total) continue;
    acc[cid] ||= { s: 0, n: 0 };
    acc[cid].s += Math.min(1, Math.max(0, (a.score ?? 0) / a.total)); // a saved score can never count above 100%
    acc[cid].n += 1;
  }
  return courses.map((c) => ({
    ...c,
    readiness: acc[c.id] ? Math.round((acc[c.id].s / acc[c.id].n) * 100) : 0,
    attempts: acc[c.id]?.n ?? 0,
    quizzes: count(sets.data, c.id),
    essays: count(essays.data, c.id),
    handouts: count(hand.data, c.id),
    papers: count(papers.data, c.id),
  }));
}

export const COURSE_COLORS = ["var(--p)", "var(--sky)", "var(--grape)", "var(--gold)", "var(--tail)"];
export const courseColor = (i: number) => COURSE_COLORS[i % COURSE_COLORS.length];
export const shortCode = (code: string) => (code.match(/\d+/)?.[0] ?? code.slice(0, 3)).slice(0, 3);
