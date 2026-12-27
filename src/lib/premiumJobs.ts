import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { payMode, paystackKey } from "@/lib/plan";
import { pushTo } from "@/lib/push";
import { settle } from "@/lib/paystack";
import { retryRefunds } from "@/lib/refunds";
import { GRACE_HOURS, canBuy, graceEnds, premiumDate, premiumTime, type PremiumNotice } from "@/lib/premium";

const DAY = 86_400_000;
// grace = the pass is over but Premium stays on a little longer (lib/premium.ts).
const stepOf = (until: string) => { const left = Date.parse(until) - Date.now(); return left <= -GRACE_HOURS * 3_600_000 ? "ended" : left <= 0 ? "grace" : left <= DAY ? "1d" : left <= 3 * DAY ? "3d" : null; };

// Runs every 5 minutes, from /api/cron/sessions.
export async function premiumJobs(db: SupabaseClient) {
  const mode = payMode(), done = { reminded: 0, settled: 0, refunded: 0 };

  // 3 days and 1 day before the end, once when the pass is over (the grace period), and once when Premium is off. The end date is part of the key and is read fresh,
  // so after a renewal the old reminders never go out and the new end date gets its own.
  const { data: ending } = await db.from("premium").select("user_id,until").eq("mode", mode)
    .gt("until", new Date(Date.now() - GRACE_HOURS * 3_600_000 - DAY).toISOString()).lte("until", new Date(Date.now() + 3 * DAY).toISOString()).limit(1000);
  for (const p of ending ?? []) {
    const step = stepOf(p.until);
    if (!step) continue;
    const { data: first } = await db.rpc("notice_once", { p_user: p.user_id, p_key: `premium-${step}:${mode}:${p.until}` });
    if (first !== true) continue;
    await pushTo([p.user_id], step === "ended"
      ? { kind: "premium", url: "/me/premium", tag: "premium", title: "Your Premium has ended", body: "You're back on Free. Your chats, library, XP and streaks are all still here." }
      : step === "grace"
      ? { kind: "premium", url: "/me/premium", tag: "premium", title: "Your pass has ended", body: `Premium stays on until ${premiumTime(graceEnds(p.until))}, so you have time to renew.`, actions: [{ action: "open", title: "Renew" }] }
      : { kind: "premium", url: "/me/premium", tag: "premium", title: step === "1d" ? "Premium ends in 1 day" : "Premium ends in 3 days",
          body: canBuy(p.until) ? "It ends today. You can renew now." : `It ends on ${premiumDate(p.until)}. You can renew on that day.`,
          ...(canBuy(p.until) ? { actions: [{ action: "open", title: "Renew" }] } : {}) },
      { ttl: 86400 }).catch(() => 0);
    done.reminded++;
  }

  // Slow bank transfers: ask Paystack again about payments from the last 3 days that never finished, in case its
  // webhook didn't reach us. The ones checked longest ago go first.
  if (paystackKey()) {
    const { data: open } = await db.from("payments").select("reference").eq("mode", mode).in("status", ["pending", "failed"])
      .gt("created_at", new Date(Date.now() - 3 * DAY).toISOString()).lt("created_at", new Date(Date.now() - 2 * 60_000).toISOString())
      .order("checked_at", { ascending: true, nullsFirst: true }).limit(10);
    await Promise.all((open ?? []).map(async ({ reference }) => {
      await db.from("payments").update({ checked_at: new Date().toISOString() }).eq("reference", reference);
      const r = await settle(reference).catch(() => null); // not started or not reachable: tried again later
      if (r?.receipt) { done.settled++; await r.receipt().catch(() => {}); }
    }));
    done.refunded = await retryRefunds(db);
  }
  return done;
}

// What to tell this student once inside the app: a receipt, "ends soon", or "has ended". Seen ones are remembered in
// notify_sent, so every student gets them even with phone notifications off.
export async function noticeFor(db: SupabaseClient, userId: string): Promise<PremiumNotice | null> {
  const mode = payMode(), week = new Date(Date.now() - 7 * DAY).toISOString();
  const [{ data: pays }, { data: prem }, { data: back }] = await Promise.all([
    db.from("payments").select("reference,pass,amount,premium_until").eq("user_id", userId).eq("mode", mode).eq("status", "paid").gt("paid_at", week).order("paid_at", { ascending: false }).limit(3),
    db.from("premium").select("until").eq("user_id", userId).eq("mode", mode).gt("until", week).maybeSingle(),
    db.from("payments").select("reference,amount,got_amount,refund_at").eq("user_id", userId).eq("mode", mode).eq("status", "refunded").gt("refund_at", week).order("refund_at", { ascending: false }).limit(3),
  ]);
  const list: PremiumNotice[] = (pays ?? []).map((p) => ({ key: `seen-pay:${p.reference}`, kind: "receipt", until: p.premium_until, pass: p.pass, kobo: p.amount }));
  for (const p of back ?? []) list.push({ key: `seen-back:${p.reference}`, kind: "refunded", until: p.refund_at, kobo: p.amount, got: p.got_amount });
  const step = prem && stepOf(prem.until);
  if (prem && step) list.push({ key: `seen-${step}:${mode}:${prem.until}`, kind: step === "ended" || step === "grace" ? step : "ending", until: prem.until });
  if (!list.length) return null;
  const { data: seen } = await db.from("notify_sent").select("key").eq("user_id", userId).in("key", list.map((x) => x.key));
  const had = new Set((seen ?? []).map((x) => x.key));
  return list.find((x) => !had.has(x.key)) ?? null;
}
