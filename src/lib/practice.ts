import { adminClient } from "@/lib/supabase/admin";
import { nextStreak } from "@/lib/rules";

const re = /^\d{4}-\d{2}-\d{2}$/;

// The client sends its local date (YYYY-MM-DD) so Nigeria's timezone is respected. Accept it if within 2 days.
export function cleanDay(d?: string) {
  if (d && re.test(d) && Math.abs(new Date(d + "T00:00:00Z").getTime() - Date.now()) < 2 * 86400000) return d;
  return new Date().toISOString().slice(0, 10);
}

// Saves practice time, moves the streak, adds XP and posts a buddy event.
// `key` names the activity ("quiz:<attempt id>", "chat:<day>"...): each key counts once, however often it's sent.
// Everything here is written with the server's key: students can't write their own XP, streak, practice days or
// buddy-feed posts (migration 008). XP goes through grant_xp (capped at 150 per activity and 800 a day).
// Callers must have checked that the activity really happened for `userId`. `withUser` (challenges) names the other
// player: only those two see a challenge in "This week" (migration 016).
export async function recordPractice(
  userId: string,
  o: { key: string; xp: number; seconds: number; day?: string; text: string; kind: string; courseId?: string | null; withUser?: string | null },
) {
  const db = adminClient();
  if (!db) { console.error("SUPABASE_SERVICE_ROLE_KEY is not set, so practice can't be recorded."); return null; }
  const day = cleanDay(o.day);
  const { data: granted, error } = await db.rpc("grant_xp", { p_user: userId, p_key: o.key, p_xp: Math.round(o.xp), p_course: o.courseId ?? null, p_kind: o.kind });
  if (error) { console.error("grant_xp failed:", error.message); return null; }
  if (granted === null) {
    // Already counted (a double tap or a repeated request): nothing more to do.
    const { data: p } = await db.from("profiles").select("streak_count,streak_best,xp").eq("id", userId).maybeSingle();
    return p ? { streak: p.streak_count ?? 0, best: p.streak_best ?? 0, xp: p.xp ?? 0, already: true } : null;
  }

  const seconds = Math.max(0, Math.min(Math.round(Number(o.seconds) || 0), 4 * 3600));
  const { data: pd } = await db.from("practice_days").select("seconds").eq("user_id", userId).eq("day", day).maybeSingle();
  await db.from("practice_days").upsert({ user_id: userId, day, seconds: (pd?.seconds ?? 0) + seconds });

  const [{ data: p }, { data: past }] = await Promise.all([
    db.from("profiles").select("streak_count,streak_best,last_practiced_date,xp").eq("id", userId).maybeSingle(),
    db.from("practice_days").select("day").eq("user_id", userId).order("day", { ascending: false }).limit(400),
  ]);
  if (!p) return null;
  // Practice for an older day (reading done offline, sent later) can fill a gap but never resets the streak.
  const { streak, last } = nextStreak({ streak: p.streak_count ?? 0, last: p.last_practiced_date, day, days: (past ?? []).map((x) => x.day as string) });
  const best = Math.max(p.streak_best ?? 0, streak);
  // XP isn't written here: grant_xp already added it, and writing a total back could undo a +20 win bonus.
  await db.from("profiles").update({ streak_count: streak, streak_best: best, last_practiced_date: last }).eq("id", userId);

  const events: { user_id: string; kind: string; text: string; with_user?: string | null }[] = [{ user_id: userId, kind: o.kind, text: o.text, with_user: o.withUser ?? null }];
  if (streak !== p.streak_count && [3, 7, 14, 30, 50, 100].includes(streak)) {
    events.push({ user_id: userId, kind: "streak", text: `hit a ${streak} day streak` });
  }
  await db.from("buddy_events").insert(events);
  return { streak, best, xp: p.xp ?? 0 };
}
