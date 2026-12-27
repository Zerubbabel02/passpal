import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { cleanDay, recordPractice } from "@/lib/practice";

const SOURCES = ["read", "kiki", "timer"];
const READING_KEEPS_STREAK = 600; // 10 minutes

// Adds study time from the phone: live time, or a batch saved while offline. It fills the daily goal and earns no XP.
// Time older than two days is dropped, because the app can't place it on the right day any more.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { entries } = await request.json().catch(() => ({ entries: null }));
  if (!Array.isArray(entries)) return fail("No study time received.");

  for (const e of entries.slice(0, 20) as { day?: string; source?: string; seconds?: number }[]) {
    const seconds = Math.round(Number(e?.seconds) || 0);
    if (!SOURCES.includes(String(e?.source)) || seconds <= 0 || cleanDay(e.day) !== e.day) continue;
    const { data: total, error } = await supabase.rpc("add_study_time", { p_day: e.day, p_source: e.source, p_seconds: Math.min(seconds, 5 * 3600) });
    if (error) return fail("Couldn't save your study time.", 500);
    if (e.source === "read" && (total as number) >= READING_KEEPS_STREAK) {
      await recordPractice(user.id, { key: `read:${e.day}`, xp: 0, seconds: 0, day: e.day, kind: "read", text: "read for 10 minutes" });
    }
  }
  return NextResponse.json({ ok: true });
}
