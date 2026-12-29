import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { lagosHour } from "@/lib/time";
import type { BadgeStats } from "@/lib/badges";

type Essay = { marks_awarded: number | null; essay_questions: { max_marks: number } | { max_marks: number }[] | null };

// Counts what a student has done, for their badges (lib/badges.ts). `supabase` is their own session. Challenges can only
// be read by the server, so wins come from there.
export async function badgeStats(supabase: SupabaseClient, userId: string, p: { streak_best?: number | null; xp?: number | null }, strict = false): Promise<BadgeStats> {
  const [attempts, essays, buddies, time, wins] = await Promise.all([
    supabase.from("cbt_attempts").select("completed_at,score,total,cbt_set_id").eq("user_id", userId).not("completed_at", "is", null),
    supabase.from("essay_submissions").select("marks_awarded, essay_questions(max_marks)").eq("user_id", userId),
    supabase.from("friendships").select("id", { count: "exact", head: true }).eq("status", "accepted").or(`requester.eq.${userId},addressee.eq.${userId}`),
    supabase.from("study_time").select("seconds").eq("user_id", userId).order("seconds", { ascending: false }),
    adminClient()?.from("challenges").select("id", { count: "exact", head: true }).eq("winner", userId),
  ]);
  if (strict && [attempts, essays, buddies, time, wins].some((r) => r?.error)) throw new Error("The badge numbers couldn't be read.");
  const done = (attempts.data ?? []) as { completed_at: string; score: number | null; total: number | null; cbt_set_id: string }[];
  const essay = ((essays.data ?? []) as Essay[]).map((e) => { const q = Array.isArray(e.essay_questions) ? e.essay_questions[0] : e.essay_questions; return q?.max_marks ? ((e.marks_awarded ?? 0) / q.max_marks) * 100 : 0; });
  return {
    quizzes: done.length,
    perfect: new Set(done.filter((a) => (a.total ?? 0) >= 5 && a.score === a.total).map((a) => a.cbt_set_id)).size, // the same quiz again doesn't count twice
    streak: p.streak_best ?? 0,
    hours: ((time.data ?? []) as { seconds: number }[]).reduce((n, x) => n + x.seconds, 0) / 3600,
    xp: p.xp ?? 0,
    essay: Math.max(0, ...essay),
    buddies: buddies.count ?? 0,
    wins: wins?.count ?? 0,
    owl: done.filter((a) => { const h = lagosHour(a.completed_at); return h >= 21 || h < 4; }).length,
  };
}
