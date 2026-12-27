import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient, currentUser } from "@/lib/supabase/server";

export type Profile = {
  id: string; email: string | null; full_name: string | null; display_name: string | null; username: string | null;
  avatar_url: string | null; school: string | null; department: string | null; level: string | null;
  school_id: string | null; department_id: string | null;
  daily_goal_minutes: number | null; streak_count: number | null; streak_best: number | null; last_practiced_date: string | null;
  xp: number | null; theme: string | null; accent: string | null; kiki_tone: string | null;
  greetings_on: boolean | null; sound_on: boolean | null; reminder_on: boolean | null;
  show_on_leaderboard: boolean | null; created_at?: string | null; share_online: boolean | null; notify_challenges: boolean | null; notify_buddies: boolean | null;
};

// The signed-in student and their profile. Cached so a page and its layout share one lookup per request.
export const getMe = cache(async () => {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const profile = (data ?? { id: user.id, email: user.email }) as Profile;
  return { supabase, user, profile };
});

// Never made from the email address: other students see this name.
export function firstName(p: Pick<Profile, "display_name" | "full_name">) {
  return p.display_name || (p.full_name || "").trim().split(" ")[0] || "Student";
}
