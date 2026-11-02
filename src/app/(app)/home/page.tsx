import { getMe, firstName } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import { myRoles, roleName } from "@/lib/classRep";
import HomeView from "./HomeView";
import { levelLabel } from "@/lib/levels";

// Home: everything loads in parallel so the page is ready in one round trip.
export default async function Home() {
  const { supabase, user, profile } = await getMe();
  const since = new Date(Date.now() - 16 * 86400000).toISOString().slice(0, 10);
  const [days, courses, pend, roles, asks, study, chats] = await Promise.all([
    supabase.from("practice_days").select("day,seconds").eq("user_id", user.id).gte("day", since),
    myCourses(supabase, user.id),
    supabase.from("friendships").select("id", { count: "exact", head: true }).eq("addressee", user.id).eq("status", "pending"),
    myRoles(supabase, user.id),
    supabase.from("bookings").select("id", { count: "exact", head: true }).eq("tutor_id", user.id).eq("status", "requested"),
    supabase.from("study_time").select("day,seconds").eq("user_id", user.id).gte("day", since),
    supabase.rpc("my_chats"),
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
      study={(study.data ?? []) as { day: string; seconds: number }[]}
      pending={pend.count ?? 0}
      asks={asks.count ?? 0}
      unread={((chats.data ?? []) as { unread: number }[]).filter((c) => c.unread > 0).length}
      needSchool={!profile.school_id || !profile.department_id || !profile.level}
      rep={roles[0] ? { id: roles[0].id, title: `You're now ${roles[0].role === "rep" ? "the class rep" : "an assistant class rep"}`, sub: `${roles[0].department} ${levelLabel(roles[0].level)} · ${roleName(roles[0])} powers are on` } : null}
      courses={stats.map((c) => ({ id: c.id, code: c.code, name: c.name, pct: c.readiness, exam: c.exam_date }))}
    />
  );
}
