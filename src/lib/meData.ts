import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import { badgesFor } from "@/lib/badges";
import { badgeStats } from "@/lib/badgeStats";
import { liveStreak } from "@/lib/time";
import { myRoles } from "@/lib/classRep";
import { paymentsOpen, premiumUntil } from "@/lib/plan";

// Everything the Profile tab shows, for the page itself and for /api/me, which brings a saved copy up to date.
// `strict`: throw when an answer failed, so a weak moment never replaces good numbers with zeros.
export async function meData(supabase: SupabaseClient, userId: string, p: Profile, strict = false) {
  const at = Date.now(), pay = paymentsOpen(userId);
  const [did, courses, roles, premiumTill] = await Promise.all([
    badgeStats(supabase, userId, p, strict),
    myCourses(supabase, userId, strict),
    myRoles(supabase, userId),
    pay ? premiumUntil(userId).catch((e) => { if (strict) throw e; return null; }) : null,
  ]);
  const stats = await courseStats(supabase, userId, courses, strict);
  const scored = stats.filter((c) => c.attempts); // a course with no quiz yet has no score, which is not 0%
  return {
    at, p, pay, premiumTill, badges: badgesFor(did), quizzes: did.quizzes, buddies: did.buddies, courses: stats.length,
    streak: liveStreak(p.streak_count, p.last_practiced_date),
    avg: scored.length ? Math.round(scored.reduce((s, c) => s + c.readiness, 0) / scored.length) : null,
    roles: roles.map((r) => ({ id: r.id, role: r.role, level: r.level })),
  };
}
export type MeData = Awaited<ReturnType<typeof meData>>;
