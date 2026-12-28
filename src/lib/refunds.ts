import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { payMode } from "@/lib/plan";
import { pushTo } from "@/lib/push";
import { closeAlert, notThere, raiseAlert } from "@/lib/alerts";
import { refundable, sendRefund } from "@/lib/paystack";
import { naira } from "@/lib/premium";
import type { Bounce, PaystackEvent } from "@/lib/payRules";

type Pay = { id: string; user_id: string | null; reference: string; amount: number };
const money = (kobo: number | null, currency: string | null) => (kobo === null ? "The wrong amount" : !currency || currency === "NGN" ? naira(kobo) : `${(kobo / 100).toLocaleString("en-NG")} ${currency}`);

// The money that arrived isn't exactly the price of the pass: send it back (minus Paystack's fee), and give no Premium.
// refund_start (034) lets only one caller begin, so the return page and the webhook together can't refund twice.
// True = it's going back. False = it couldn't start (SQL 034 not run yet), so a person has to look.
export async function bounce(db: SupabaseClient, p: Pay, got: { amount: number | null; currency: string | null }, why: Bounce): Promise<boolean> {
  await db.from("payments").update({ got_amount: got.amount, got_currency: got.currency }).eq("id", p.id); // for the page; fine if it isn't there yet
  const { data: began, error } = await db.rpc("refund_start", { p_id: p.id, p_admin: null });
  if (error && !notThere(error)) throw new Error(`starting the refund: ${error.message}`);
  const line = `${money(got.amount, got.currency)} came in for a ${naira(p.amount)} pass.`;
  if (error) {
    await raiseAlert(db, { key: `pay:${p.id}`, kind: "payment", title: "A payment needs a check", body: `${line} No Premium was given, and it wasn't sent back.`, payment_id: p.id });
    return false;
  }
  if (began !== true) return true; // the other caller is doing it
  const sent = await sendBack(db, p, `${line} ${why === "under" ? "Too little" : why === "over" ? "Too much" : "The wrong currency"}, so PassPal is sending it back. No Premium was given.`, got.currency);
  if (sent) {
    if (p.user_id) await pushTo([p.user_id], { kind: "premium", title: "Your payment is on its way back", body: `${line} It has to be exact, so we're sending back ${money(sent.back, got.currency)}${sent.fee ? `. Paystack keeps its ${money(sent.fee, got.currency)} fee` : ""}.`, url: "/me/premium", tag: "premium" }, { ttl: 86400 }).catch(() => 0);
  }
  return true;
}

// Asks Paystack to send a payment back, minus Paystack's own fee. If Paystack can't (often: not enough balance), it stays
// "starting" and the 5-minute job tries again every half hour for 3 days, while the admin can see it on Needs you.
// It can't go back twice: after the first refund less than half is left, and Paystack refuses more than what's left.
export async function sendBack(db: SupabaseClient, p: Pay, line: string, currency: string | null = "NGN"): Promise<{ back: number; fee: number } | null> {
  await db.from("payments").update({ checked_at: new Date().toISOString() }).eq("id", p.id);
  const sum = await refundable(p.reference);
  const r: Awaited<ReturnType<typeof sendRefund>> = sum ? await sendRefund(p.reference, sum.back) : { ok: false };
  // "Already reversed" is what Paystack says when an earlier try did go through.
  const before = !r.ok && /fully reversed|already.{0,20}(refund|revers)|been.{0,12}(refund|revers)/i.test(r.message ?? "");
  if (!r.ok && !before) {
    await raiseAlert(db, { key: `refund-failed:${p.id}`, kind: "refund_failed", title: "Money couldn't be sent back", body: `${line} Paystack didn't accept the refund, often because the balance is too low. PassPal tries again every 30 minutes for 3 days.`, payment_id: p.id });
    return null;
  }
  const { error } = await db.rpc("refund_done", { p_id: p.id, p_refund_id: r.data?.id ?? null, p_status: before ? "processed" : r.data?.status ?? "pending" });
  if (error) throw new Error(`saving the refund: ${error.message}`);
  await closeAlert(db, `refund-failed:${p.id}`);
  await raiseAlert(db, { key: `bounced:${p.id}`, kind: "bounced", title: "A wrong payment was sent back", body: sum ? `${line} ${money(sum.back, currency)} goes to the student${sum.fee ? `, and Paystack keeps its ${money(sum.fee, currency)} fee` : ""}.` : line, payment_id: p.id });
  return sum ?? { back: 0, fee: 0 };
}

// The Refund button on the Money tab. "mistake" = they bought it by mistake, so Paystack's fee comes off. "fault" = it
// wasn't their fault (charged twice, Premium never came on), so they get all of it and PassPal pays the fee.
// It can't go back twice: refund_start (034) lets one tap begin, and Paystack refuses more than what's left of a payment.
export async function refundPass(db: SupabaseClient, id: string, admin: string, why: "mistake" | "fault"): Promise<{ back: number; fee: number } | { error: string }> {
  const { data: p } = await db.from("payments").select("id,user_id,reference,pass,amount,mode,status,refund_status,refund_at").eq("id", id).maybeSingle();
  if (!p || p.mode !== payMode() || p.status !== "paid") return { error: "That payment can't be refunded here. It may already be refunded." };
  // A try that stopped half way (the server went away) can start again after 2 minutes.
  if (p.refund_status === "starting" && Date.now() - Date.parse(p.refund_at) > 120_000) await db.from("payments").update({ refund_status: null }).eq("id", id).eq("status", "paid").eq("refund_at", p.refund_at);
  const { data: began, error } = await db.rpc("refund_start", { p_id: id, p_admin: admin });
  if (error) return { error: "Couldn't start the refund. Try again." };
  if (began !== true) return { error: "A refund on this payment has already started. Wait two minutes, then check it again." };
  const stop = async (error: string) => { await db.from("payments").update({ refund_status: null, refund_at: null, refund_by: null }).eq("id", id).eq("status", "paid"); return { error }; };

  const sum = await refundable(p.reference);
  if (!sum) return stop("Paystack didn't answer, so nothing was sent. Try again in a minute.");
  const fee = why === "fault" ? 0 : sum.fee, back = sum.back + sum.fee - fee;
  const r = await sendRefund(p.reference, back);
  const before = !r.ok && /fully reversed|already.{0,20}(refund|revers)|been.{0,12}(refund|revers)/i.test(r.message ?? "");
  if (!r.ok && !before) return stop(r.message ? "Paystack didn't accept the refund. Check that your Paystack balance is enough, then try again." : "No answer came back from Paystack. Look at this payment on Paystack first: if it shows a refund, PassPal catches up by itself.");
  await db.from("payments").update({ review_note: `${naira(back)} sent back. ${why === "fault" ? "Not the student's fault, so PassPal paid the fee." : `Bought by mistake. Paystack kept ${naira(fee)}.`}` }).eq("id", id);
  // If this fails, Paystack's own "refund done" message switches the pass off a little later.
  const { error: e2 } = await db.rpc("refund_done", { p_id: id, p_refund_id: r.data?.id ?? null, p_status: before ? "processed" : r.data?.status ?? "pending" });
  if (e2) { console.error("saving the refund failed:", p.reference, e2.message); return { error: "The money is going back, but the pass is still on. It switches off when Paystack finishes the refund." }; }
  if (p.user_id) await pushTo([p.user_id], { kind: "premium", title: "Your refund is on its way", body: `${naira(back)} is going back to the way you paid${fee ? `. Paystack keeps its ${naira(fee)} fee` : ""}. That pass is switched off.`, url: "/me/premium", tag: "premium" }, { ttl: 86400 }).catch(() => 0);
  return { back, fee };
}

// The 5-minute job: refunds that couldn't go out yet.
export async function retryRefunds(db: SupabaseClient) {
  const { data } = await db.from("payments").select("id,user_id,reference,amount,checked_at").eq("mode", payMode()).eq("status", "review").eq("refund_status", "starting")
    .gt("refund_at", new Date(Date.now() - 3 * 86400000).toISOString()).limit(20);
  let sent = 0;
  for (const p of (data ?? []) as (Pay & { checked_at: string | null })[]) {
    if (p.checked_at && Date.now() - Date.parse(p.checked_at) < 30 * 60000) continue;
    if (await sendBack(db, p, `The amount didn't match a ${naira(p.amount)} pass. No Premium was given.`).catch((e) => { console.error("refund retry failed:", p.reference, (e as Error).message); return null; })) sent++;
  }
  return sent;
}

// Paystack says a refund moved on (also one the admin made on Paystack's own site), or a student's bank opened a
// dispute. Throws when our database can't be reached, so Paystack sends it again.
export async function refundOrDispute(db: SupabaseClient, ev: Extract<PaystackEvent, { kind: "refund" | "dispute" }>) {
  const { data: p, error } = await db.from("payments").select("id,user_id,reference,amount,mode,status").eq("reference", ev.reference).maybeSingle();
  if (error) throw new Error(`reading the payment: ${error.message}`);
  if (!p || p.mode !== payMode()) return;

  if (ev.kind === "dispute") {
    const key = `dispute:${ev.id}`;
    if (!ev.open) return closeAlert(db, key);
    const fresh = await raiseAlert(db, { key, kind: "dispute", title: "A dispute on Paystack", body: `Someone told their bank they didn't agree to a ${naira(p.amount)} payment. Answer it on Paystack in time, or the money goes back.`, payment_id: p.id, due_at: ev.dueAt });
    if (!fresh && ev.dueAt) await db.from("admin_alerts").update({ due_at: ev.dueAt }).eq("key", key);
    return;
  }

  if (ev.status === "failed" || ev.status === "needs-attention") {
    await db.from("payments").update({ refund_status: ev.status }).eq("id", p.id);
    await raiseAlert(db, { key: `refund-stuck:${p.id}`, kind: "refund_failed", title: "A refund is stuck", body: `Paystack couldn't finish sending back ${naira(ev.amount ?? p.amount)}. Open the payment on Paystack: it may need the student's bank details.`, payment_id: p.id });
    return;
  }
  if (ev.status !== "processed") { if (p.status === "refunded") await db.from("payments").update({ refund_status: ev.status }).eq("id", p.id); return; }

  await closeAlert(db, `refund-stuck:${p.id}`);
  await closeAlert(db, `refund-failed:${p.id}`);
  // A refund minus Paystack's fee is the whole refund, so the pass goes off (up to ₦1 less is only rounding).
  let fee = 0;
  if (p.status === "paid" && ev.amount !== null && ev.amount < p.amount) {
    const sum = await refundable(p.reference);
    if (!sum) throw new Error("Paystack couldn't say what its fee was");
    fee = sum.fee;
  }
  if (p.status === "paid" && ev.amount !== null && ev.amount < p.amount - fee - 100) {
    await raiseAlert(db, { key: `refund-part:${p.id}:${ev.id ?? ev.amount}`, kind: "refund", title: "Part of a payment was sent back", body: `${naira(ev.amount)} of ${naira(p.amount)} went back. Premium was left on.`, payment_id: p.id });
    return;
  }
  if (!["paid", "review", "refunded"].includes(p.status)) return;
  const { error: e2 } = await db.rpc("refund_done", { p_id: p.id, p_refund_id: ev.id, p_status: "processed" });
  if (e2 && !notThere(e2)) throw new Error(`saving the refund: ${e2.message}`);
  if (p.status === "paid") await raiseAlert(db, { key: `refund:${p.id}`, kind: "refund", title: "A payment was refunded", body: `${naira(ev.amount ?? p.amount)} went back from Paystack. ${e2 ? "Premium is still on, so check it." : "That pass has been switched off."}`, payment_id: p.id });
}
