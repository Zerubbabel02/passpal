import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";

const re = /^\d{4}-\d{2}-\d{2}$/;
const prevDay = (d: string) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

// The client sends its local date (YYYY-MM-DD) so Nigeria's timezone is respected. Accept it if within 2 days.
export function cleanDay(d?: string) {
  if (d && re.test(d) && Math.abs(new Date(d + "T00:00:00Z").getTime() - Date.now()) < 2 * 86400000) return d;
  return new Date().toISOString().slice(0, 10);
}

// Saves practice time, moves the streak, adds XP and posts a buddy event.
// `key` names the activity ("quiz:<attempt id>", "chat:<day>"...): each key counts once, however often it's sent.
// XP goes through grant_xp with the server's key (capped at 150 per activity and 800 a day, and it updates the
// profile total in the same step), so it can't be faked from the browser.
export async function recordPractice(
  supabase: SupabaseClient,
  userId: string,
  o: { key: string; xp: number; seconds: number; day?: string; text: string; kind: string; courseId?: string | null },
) {
  const day = cleanDay(o.day);
  const admin = adminClient();
  let granted: number | null = 0;
  if (admin) {
    const { data, error } = await admin.rpc("grant_xp", { p_user: userId, p_key: o.key, p_xp: Math.round(o.xp), p_course: o.courseId ?? null, p_kind: o.kind });
    if (error) console.error("grant_xp failed:", error.message);
    else granted = typeof data === "number" ? data : null;
  } else {
    console.error("SUPABASE_SERVICE_ROLE_KEY is not set, so no XP was granted.");
  }
  if (granted === null) {
    // Already counted (a double tap or a repeated request): nothing more to do.
    const { data: p } = await supabase.from("profiles").select("streak_count,streak_best,xp").eq("id", userId).maybeSingle();
    return p ? { streak: p.streak_count ?? 0, best: p.streak_best ?? 0, xp: p.xp ?? 0, already: true } : null;
  }

  const seconds = Math.max(0, Math.min(Math.round(Number(o.seconds) || 0), 4 * 3600));
  const { data: pd } = await supabase.from("practice_days").select("seconds").eq("user_id", userId).eq("day", day).maybeSingle();
  await supabase.from("practice_days").upsert({ user_id: userId, day, seconds: (pd?.seconds ?? 0) + seconds });

  const { data: p } = await supabase.from("profiles").select("streak_count,streak_best,last_practiced_date,xp").eq("id", userId).maybeSingle();
  if (!p) return null;
  let streak = p.streak_count ?? 0;
  if (p.last_practiced_date !== day) streak = p.last_practiced_date === prevDay(day) ? streak + 1 : 1;
  if (streak < 1) streak = 1;
  const best = Math.max(p.streak_best ?? 0, streak);
  // XP isn't written here: grant_xp already added it, and writing a total back could undo a +20 win bonus.
  await supabase.from("profiles").update({ streak_count: streak, streak_best: best, last_practiced_date: day }).eq("id", userId);

  const events = [{ user_id: userId, kind: o.kind, text: o.text }];
  if (streak !== p.streak_count && [3, 7, 14, 30, 50, 100].includes(streak)) {
    events.push({ user_id: userId, kind: "streak", text: `hit a ${streak} day streak` });
  }
  await supabase.from("buddy_events").insert(events);
  return { streak, best, xp: p.xp ?? 0 };
}
