import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { broadcast, pushTo } from "@/lib/push";
import { emailOn, sendEmail } from "@/lib/email";
import { roomLog, roomsOn } from "@/lib/daily";
import { premiumDate } from "@/lib/premium";
import { CHAT_AFTER_DONE_MS, lengthText, ROOM_AFTER_MS, sessionEnd, whenText } from "@/lib/sessions";

export const maxDuration = 60;

// Runs every 5 minutes, called by the database's own clock (pg_cron, migration 025), because the free Vercel plan
// only allows daily jobs. Each step is safe to run twice: notifications are remembered in notify_sent.
// It expires old requests, sends session reminders, closes finished chats, emails unread chats, saves who joined
// an online room, and deletes chats 90 days after they lock.
export async function POST(request: Request) {
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "No server key" }, { status: 503 });
  const { data: tok } = await db.from("cron_token").select("token").limit(1).maybeSingle();
  if (!tok?.token || request.headers.get("x-tick") !== tok.token) return NextResponse.json({ error: "Not allowed" }, { status: 401 });

  const now = new Date(), iso = now.toISOString();
  const count = { expired: 0, reminded: 0, closed: 0, emailed: 0, rooms: 0, premium: 0 };
  const once = async (user: string, key: string) => {
    const { data } = await db.from("notify_sent").select("user_id").eq("user_id", user).eq("key", key).maybeSingle();
    if (data) return false;
    await db.from("notify_sent").upsert({ user_id: user, key, sent_at: iso });
    return true;
  };

  // No agreement within 3 days: the request expires and its chat locks.
  const { data: late } = await db.from("bookings").select("id,student_id").eq("status", "requested").lt("expires_at", iso).limit(50);
  for (const b of late ?? []) {
    await db.from("bookings").update({ status: "expired", chat_locked_at: iso }).eq("id", b.id).eq("status", "requested");
    await db.from("booking_offers").update({ status: "closed" }).eq("booking_id", b.id).eq("status", "open");
    await db.from("booking_messages").insert({ booking_id: b.id, kind: "system", body: "This request expired because no session was agreed within 3 days." });
    await broadcast(`booking:${b.id}`, "changed");
    await pushTo([b.student_id], { kind: "session", url: `/tutors/sessions/${b.id}`, tag: `chat-${b.id}`, title: "Your session request expired", body: "No session was agreed within 3 days. You can ask again or try another tutor." }, { ttl: 86400 }).catch(() => 0);
    count.expired++;
  }

  // Reminders 1 hour and 10 minutes before. The key has the start time in it, so a changed time reminds again.
  const soon = new Date(now.getTime() + 60 * 60000).toISOString();
  const { data: coming } = await db.from("bookings").select("id,student_id,tutor_id,starts_at,minutes,mode").eq("status", "accepted").gt("starts_at", iso).lte("starts_at", soon).limit(100);
  for (const b of coming ?? []) {
    const left = Date.parse(b.starts_at) - now.getTime();
    const which = left <= 10 * 60000 ? "10" : left > 15 * 60000 ? "60" : null;
    if (!which) continue;
    for (const u of [b.student_id, b.tutor_id]) {
      if (!await once(u, `remind${which}:${b.id}:${b.starts_at}`)) continue;
      await pushTo([u], { kind: "session", url: `/tutors/sessions/${b.id}`, tag: `remind-${b.id}`, title: which === "10" ? "Your session starts in 10 minutes" : "Your session starts in an hour",
        body: `${whenText(b.starts_at)} · ${lengthText(b.minutes ?? 60)}${b.mode === "online" ? ". Join from the chat." : ""}` }, { ttl: 1800, urgency: "high" }).catch(() => 0);
      count.reminded++;
    }
  }

  // 48 hours after Done with no answer counts as done, and the chat locks. An open problem keeps it open for the admin.
  const { data: ended } = await db.from("bookings").select("id,confirmed_at").eq("status", "completed").is("chat_locked_at", null).not("done_at", "is", null).lt("done_at", new Date(now.getTime() - CHAT_AFTER_DONE_MS).toISOString()).limit(100);
  for (const b of ended ?? []) {
    const { count: open } = await db.from("booking_reports").select("id", { count: "exact", head: true }).eq("booking_id", b.id).eq("kind", "problem").eq("status", "open");
    if (open) continue;
    await db.from("bookings").update({ chat_locked_at: iso, confirmed_at: b.confirmed_at ?? iso }).eq("id", b.id);
    await broadcast(`booking:${b.id}`, "changed");
    count.closed++;
  }

  // A message still unread after 15 minutes gets one email, at most every 6 hours per chat.
  if (emailOn()) {
    const { data: unread } = await db.rpc("chats_to_email");
    for (const u of (unread ?? []) as { booking_id: string; to_user: string; email: string; from_name: string }[]) {
      await db.from("notify_sent").upsert({ user_id: u.to_user, key: `chatmail:${u.booking_id}`, sent_at: iso });
      if (await sendEmail(u.email, `${u.from_name} sent you a message on PassPal`, `${u.from_name} is waiting for your reply about a tutoring session.\n\nOpen the chat: https://passpal.ng/tutors/sessions/${u.booking_id}\n\nYou can only reply inside PassPal.`)) count.emailed++;
    }
  }

  // Once a room has closed, save who joined it and for how long.
  if (roomsOn()) {
    const { data: rooms } = await db.from("bookings").select("id,room_name,starts_at,minutes").not("room_name", "is", null).is("room_log", null).limit(10);
    for (const b of rooms ?? []) {
      if (sessionEnd(b) + ROOM_AFTER_MS > now.getTime()) continue;
      const log = await roomLog(b.room_name!).catch(() => null);
      if (log) { await db.from("bookings").update({ room_log: log }).eq("id", b.id); count.rooms++; }
    }
  }

  // Chats are deleted 90 days after they lock. The booking and any rating stay.
  const { data: old } = await db.from("bookings").select("id").lt("chat_locked_at", new Date(now.getTime() - 90 * 86400000).toISOString()).limit(200);
  if (old?.length) await db.from("booking_messages").delete().in("booking_id", old.map((b) => b.id));

  // Premium passes: a reminder 3 days and 1 day before the end (with Renew), and a note once it has ended. The key
  // holds the end date, so buying more days (a new end date) reminds again later. Nothing switches Premium off:
  // a past end date simply means Free.
  const DAY = 86400000;
  const { data: ending } = await db.from("premium").select("user_id,until")
    .gt("until", new Date(now.getTime() - DAY).toISOString()).lte("until", new Date(now.getTime() + 3 * DAY).toISOString()).limit(200);
  for (const p of ending ?? []) {
    const left = new Date(p.until).getTime() - now.getTime();
    const step = left <= 0 ? "ended" : left <= DAY ? "1d" : "3d";
    if (!(await once(p.user_id, `premium-${step}:${p.until}`))) continue;
    await pushTo([p.user_id], step === "ended"
      ? { kind: "premium", url: "/me/premium", tag: "premium", title: "Your Premium has ended", body: "You're back on Free. Your chats, library, XP and streaks are all still here. Renew any time." }
      : { kind: "premium", url: "/me/premium", tag: "premium", title: step === "1d" ? "Premium ends tomorrow" : "Premium ends in 3 days",
          body: `Your Premium runs until ${premiumDate(p.until)}. Tap to renew; new days are added on top.`, actions: [{ action: "open", title: "Renew" }] },
      { ttl: 86400 }).catch(() => 0);
    count.premium++;
  }

  return NextResponse.json(count);
}
