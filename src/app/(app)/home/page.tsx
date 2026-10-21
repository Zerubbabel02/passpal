import { getMe, firstName } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import HomeView from "./HomeView";

// Home: everything loads in parallel so the page is ready in one round trip.
export default async function Home() {
  const { supabase, user, profile } = await getMe();
  const since = new Date(Date.now() - 16 * 86400000).toISOString().slice(0, 10);
  const [days, courses, pend] = await Promise.all([
    supabase.from("practice_days").select("day,seconds").eq("user_id", user.id).gte("day", since),
    myCourses(supabase, user.id),
    supabase.from("friendships").select("id", { count: "exact", head: true }).eq("addressee", user.id).eq("status", "pending"),
  ]);
  const stats = await courseStats(supabase, user.id, courses);
  return (
    <HomeView
      name={firstName(profile)}
      avatar={profile.avatar_url ?? null}
      streak={profile.streak_count ?? 0}
      xp={profile.xp ?? 0}
      last={profile.last_practiced_date ?? null}
      goal={profile.daily_goal_minutes ?? 20}
      days={(days.data ?? []) as { day: string; seconds: number }[]}
      pending={pend.count ?? 0}
      needSchool={!profile.school_id || !profile.department_id}
      courses={stats.map((c) => ({ id: c.id, code: c.code, name: c.name, pct: c.readiness, exam: c.exam_date }))}
    />
  );
}
