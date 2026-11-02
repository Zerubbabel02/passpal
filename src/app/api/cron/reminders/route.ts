import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { lagosDay, pushTo } from "@/lib/push";
import { cleanupStorage } from "@/lib/cleanup";
import { goalWords } from "@/lib/goals";

export const maxDuration = 60;

// Runs once a day in the evening (vercel.json, about 7 pm Nigeria time). Students who haven't practised today
// get one reminder: "your streak ends at midnight" if they have one, otherwise a gentle nudge. Only students
// with Study reminder on, who studied in the last 2 weeks (no nagging people who've left), once a day.
// It also runs the daily storage clean-up (src/lib/cleanup.ts): the free Vercel plan allows two daily jobs.
export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}` || !process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "No server key" }, { status: 503 });
  const cleaned = await cleanupStorage(db).catch((e) => ({ error: String(e) }));
  const today = lagosDay();
  const yesterday = new Date(Date.parse(today + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
  const twoWeeks = new Date(Date.parse(today + "T12:00:00Z") - 14 * 86400000).toISOString().slice(0, 10);

  // Only students who have a phone set up for notifications.
  const { data: subs } = await db.from("push_subscriptions").select("user_id");
  const ids = [...new Set(((subs ?? []) as { user_id: string }[]).map((s) => s.user_id))];
  if (!ids.length) return NextResponse.json({ ok: true, sent: 0, cleaned });
  const { data: people } = await db.from("profiles").select("id,display_name,full_name,streak_count,last_practiced_date,daily_goal_minutes,reminder_on")
    .in("id", ids).or("reminder_on.is.null,reminder_on.eq.true").gte("last_practiced_date", twoWeeks).neq("last_practiced_date", today);
  const { data: sentToday } = await db.from("notify_sent").select("user_id").eq("key", "reminder").gte("sent_at", today + "T00:00:00+01:00");
  const skip = new Set(((sentToday ?? []) as { user_id: string }[]).map((r) => r.user_id));

  let sent = 0;
  for (const p of (people ?? []) as { id: string; display_name: string | null; full_name: string | null; streak_count: number | null; last_practiced_date: string | null; daily_goal_minutes: number | null }[]) {
    if (skip.has(p.id)) continue;
    const name = p.display_name || (p.full_name || "").split(" ")[0] || "friend";
    const streak = p.last_practiced_date === yesterday ? p.streak_count ?? 0 : 0;
    await db.from("notify_sent").upsert({ user_id: p.id, key: "reminder", sent_at: new Date().toISOString() });
    sent += await pushTo([p.id], streak > 0 ? {
      kind: "reminder", title: `🔥 Your ${streak}-day streak ends at midnight`, body: `A quick 5-minute quiz keeps it alive, ${name}. Kiki believes in you!`,
      url: "/practice/generate", tag: "reminder", actions: [{ action: "accept", title: "Quick quiz" }], acceptUrl: "/practice/generate",
    } : {
      kind: "reminder", title: "Kiki misses you 🦜", body: `${goalWords(p.daily_goal_minutes ?? 20)} today keeps exam stress away, ${name}.`,
      url: "/home", tag: "reminder",
    }, { ttl: 4 * 3600 });
  }
  return NextResponse.json({ ok: true, sent, cleaned });
}
