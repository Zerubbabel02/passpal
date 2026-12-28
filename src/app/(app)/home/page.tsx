import { getMe, firstName } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import { myRoles } from "@/lib/classRep";
import { homeSignals } from "@/lib/homeSignals";
import { cookies } from "next/headers";
import HomeView from "./HomeView";
import type { Steps } from "./FirstSteps";
import { levelLabel } from "@/lib/levels";

// First steps are for new students: the first 14 days, unless they skipped them or finished.
async function firstSteps(sb: Awaited<ReturnType<typeof getMe>>["supabase"], id: string, since: string | null | undefined, courses: Promise<unknown[]>): Promise<Steps | null> {
  if (!since || Date.now() - Date.parse(since) > 14 * 86400000 || (await cookies()).get("pp-first")?.value) return null;
  const [mine, quiz, asked, buddies] = await Promise.all([
    courses,
    sb.from("cbt_attempts").select("id", { count: "exact", head: true }).eq("user_id", id).not("completed_at", "is", null),
    sb.from("friendships").select("id", { count: "exact", head: true }).eq("requester", id),
    sb.from("friendships").select("id", { count: "exact", head: true }).eq("addressee", id).eq("status", "accepted"),
  ]);
  if (quiz.error || asked.error || buddies.error) return null;
  return { courses: mine.length > 0, quiz: !!quiz.count, buddy: !!(asked.count || buddies.count) };
}

// Home: everything loads in parallel so the page is ready in one round trip.
export default async function Home() {
  const { supabase, user, profile } = await getMe();
  const since = new Date(Date.now() - 16 * 86400000).toISOString().slice(0, 10);
  const my = myCourses(supabase, user.id);
  const [days, courses, signals, roles, study, steps] = await Promise.all([
    supabase.from("practice_days").select("day,seconds").eq("user_id", user.id).gte("day", since),
    my,
    homeSignals(supabase, user.id),
    myRoles(supabase, user.id),
    supabase.from("study_time").select("day,seconds").eq("user_id", user.id).gte("day", since),
    firstSteps(supabase, user.id, profile.created_at, my),
  ]);
  const stats = await courseStats(supabase, user.id, courses);
  return (
    <HomeView
      name={firstName(profile)}
      avatar={profile.avatar_url ?? null}
      streak={profile.streak_count ?? 0}
      xp={profile.xp ?? 0}
      now={new Date(Date.now() + 3600000).toISOString().slice(0, 10)}
      last={profile.last_practiced_date ?? null}
      goal={profile.daily_goal_minutes ?? 20}
      days={(days.data ?? []) as { day: string; seconds: number }[]}
      study={(study.data ?? []) as { day: string; seconds: number }[]}
      steps={steps}
      signals={signals ?? { asks: 0, unread: 0, pending: 0 }}
      needSchool={!profile.school_id || !profile.department_id || !profile.level}
      rep={roles[0] ? { id: roles[0].id, title: `You're now ${roles[0].role === "rep" ? "the class rep" : "an assistant class rep"}`, sub: `${roles[0].department} ${levelLabel(roles[0].level)}` } : null}
      courses={stats.map((c) => ({ id: c.id, code: c.code, name: c.name, pct: c.attempts ? c.readiness : null, exam: c.exam_date }))}
    />
  );
}
