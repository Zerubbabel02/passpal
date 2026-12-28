import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { adminClient } from "@/lib/supabase/admin";
import { payMode, paystackKey } from "@/lib/plan";
import { pushTo } from "@/lib/push";
import { emailOn, sendEmail } from "@/lib/email";
import { PASSES, isPassId, naira, paidWith, premiumDate } from "@/lib/premium";
import { receiptNo, type Receipt } from "@/lib/receiptImage";
import { receiptEmail } from "@/lib/receiptEmail";
import { receiptPng } from "@/lib/receiptPng";
import { firstName } from "@/lib/me";
import { mustBounce } from "@/lib/payRules";
import { bounce } from "@/lib/refunds";
import { raiseAlert } from "@/lib/alerts";

// Server only: talks to Paystack with the secret key. Card details never touch PassPal: the student pays on
// Paystack's own page. Never log keys, whole Paystack answers or card details: references and short reasons only.
// The test script (scripts/test-paystack.mjs) points PAYSTACK_API_URL at a pretend Paystack; a real build ignores it.
const API = (process.env.NODE_ENV !== "production" && process.env.PAYSTACK_API_URL) || "https://api.paystack.co";

async function call<T>(path: string, body?: object): Promise<{ ok: boolean; data?: T; message?: string }> {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${paystackKey()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  const j = await res?.json().catch(() => null);
  return { ok: !!res?.ok && j?.status === true, data: j?.data as T, message: typeof j?.message === "string" ? j.message : undefined };
}

export const initialize = (b: { email: string; amount: number; reference: string; callback_url: string; metadata: object }) =>
  call<{ authorization_url: string }>("/transaction/initialize", { ...b, currency: "NGN", channels: ["card", "bank_transfer", "ussd", "bank"] });

type Verified = { status: string; reference: string; domain: string; amount: number; currency: string; channel: string | null; paid_at: string | null; fees?: number | null };
const verify = (reference: string) => call<Verified>(`/transaction/verify/${encodeURIComponent(reference)}`);

// What a refund returns: what was paid, minus the fee Paystack took. Paystack keeps its fee when a payment is refunded, so
// the student gets the rest (his rule, Dec 2026; /refunds says so), unless it wasn't their fault: then PassPal pays the fee. Asked from Paystack each time, never worked out here.
// null = Paystack couldn't be reached, or there's nothing to send.
export async function refundable(reference: string): Promise<{ back: number; fee: number } | null> {
  const { ok, data: v } = await verify(reference);
  if (!ok || !v || v.reference !== reference || !Number.isSafeInteger(v.amount)) return null;
  const fee = Math.max(0, Math.ceil(Number(v.fees) || 0)), back = v.amount - fee;
  return back > 0 ? { back, fee } : null;
}
export const sendRefund = (reference: string, amount: number) => call<{ id?: number; status?: string }>("/refund", { transaction: reference, amount });

// Is this webhook really from Paystack? (paystack.com/docs/v2/raw/developer-tools/integration/webhooks.md)
// - Paystack-Signature: t=<seconds>,v1=<key id>:<signature>, signed with the webhook secret (whsec_...). There are two
//   v1 values while the secret is being replaced, and one match is enough. Older than 5 minutes is refused.
// - X-Paystack-Signature: the older header, signed with the secret key. Only used when the new one is missing.
const HEX = /^[0-9a-f]{128}$/;
const matches = (key: string, hex: string, ...parts: (string | Buffer)[]) => {
  if (!key || !HEX.test(hex)) return false;
  const h = createHmac("sha512", key);
  for (const p of parts) h.update(p);
  return timingSafeEqual(h.digest(), Buffer.from(hex, "hex"));
};
export function signatureOk(raw: Buffer, headers: Headers, now = Math.floor(Date.now() / 1000)) {
  const header = headers.get("paystack-signature");
  if (header === null) return matches(paystackKey(), headers.get("x-paystack-signature") ?? "", raw);
  const secret = process.env.PAYSTACK_WEBHOOK_SECRET || "";
  if (!secret) { console.error("PAYSTACK_WEBHOOK_SECRET isn't set, so Paystack's webhooks are being refused."); return false; }
  let t: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === "t") { if (t !== null || !/^\d{1,12}$/.test(v)) return false; t = v; }
    else if (k === "v1" && v.includes(":")) signatures.push(v.slice(v.indexOf(":") + 1));
  }
  if (t === null || Math.abs(now - Number(t)) > 300) return false;
  return signatures.some((hex) => matches(secret, hex, `${t}.`, raw));
}

// unfinished = the student left Paystack's page without paying (a late transfer can still turn it into paid).
// refunded = the amount wasn't exact, so it's on its way back (got and price are in kobo, for the message).
export type Settled = { status: "paid" | "pending" | "unfinished" | "failed" | "review" | "refunded" | "unknown"; got?: number | null; price?: number; until?: string | null; receipt?: () => Promise<void> };

// The one place that turns a payment into Premium: the return page, the webhook and the 5-minute job all call it.
// It asks Paystack itself, then grant_pass (033) checks mode, currency and amount and adds the days once. Money that isn't
// exactly the price goes straight back, minus Paystack's fee (lib/refunds.ts), and gives no Premium. Only the
// call that added them gets a `receipt` to send, after it has answered.
// Throws when Paystack or our database couldn't be reached, so the webhook can ask Paystack to try again.
export async function settle(reference: string): Promise<Settled> {
  const db = adminClient();
  if (!db) throw new Error("no server key");
  const { data: p, error } = await db.from("payments").select("id,user_id,reference,pass,amount,currency,mode,status,premium_until").eq("reference", reference).maybeSingle();
  if (error) throw new Error(`reading the payment: ${error.message}`);
  if (!p) return { status: "unknown" };
  if (p.status === "paid") return { status: "paid", until: p.premium_until };
  if (p.status === "review" || p.status === "refunded") { const back = await sentBack(p); if (back) return back; }
  if (p.mode !== payMode()) { console.error("payment ignored, it belongs to the other Paystack mode:", reference); return { status: "unknown" }; }

  const { ok, data: v } = await verify(reference);
  if (!ok || !v || v.reference !== reference) throw new Error("Paystack couldn't confirm the payment");
  if (v.status === "failed" || v.status === "reversed") {
    await db.from("payments").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
    return { status: "failed" };
  }
  if (v.status !== "success") return { status: v.status === "abandoned" ? "unfinished" : "pending" };

  const { data: g, error: ge } = await db.rpc("grant_pass", { p_reference: reference, p_mode: v.domain ?? null, p_amount: v.amount ?? null,
    p_currency: v.currency ?? null, p_channel: v.channel ?? null, p_paid_at: v.paid_at ?? null }).single<{ result: string; new_until: string | null }>();
  if (ge || !g) throw new Error(`giving the pass: ${ge?.message ?? "no answer"}`);
  if (g.result === "refunded") return (await sentBack({ ...p, status: "refunded" }))!;
  if (g.result === "review") {
    console.error("PAYMENT DOESN'T MATCH, no Premium given:", reference);
    const why = mustBounce(p, v), got = { amount: v.amount ?? null, currency: v.currency ?? null };
    if (why && why !== "mode" && await bounce(db, p, got, why)) return { status: "refunded", got: got.amount, price: p.amount };
    if (!why || why === "mode") await raiseAlert(db, { key: `pay:${p.id}`, kind: "payment", title: "A payment needs a check", body: why ? "A test payment and a live one got mixed up. No Premium was given." : `${naira(p.amount)} arrived for an account that was deleted. No Premium was given.`, payment_id: p.id });
    return { status: "review" };
  }
  return { status: "paid", until: g.new_until,
    receipt: g.result === "granted" ? () => sendReceipt(p.user_id, p.pass, p.amount, g.new_until!, reference, v.channel, v.paid_at) : undefined };
}

// Asked again about a payment that didn't match: is it already going back? If not, settle carries on and starts it
// (an earlier try may have stopped half way).
async function sentBack(p: { id: string; status: string; amount: number }): Promise<Settled | null> {
  const { data } = await adminClient()!.from("payments").select("refund_status,got_amount").eq("id", p.id).maybeSingle();
  return p.status === "refunded" || data?.refund_status ? { status: "refunded", got: data?.got_amount ?? null, price: p.amount } : null;
}

// The receipt: a phone notification, and an email when PassPal's email is on. The app also shows it once
// (PremiumPopup) and keeps it on the Go Premium page.
async function sendReceipt(userId: string, pass: string, kobo: number, until: string, reference: string, channel?: string | null, paidAt?: string | null) {
  const name = isPassId(pass) ? PASSES[pass].name : "Premium";
  await pushTo([userId], { kind: "premium", title: "You're Premium now", body: `${name}: ${naira(kobo)} paid. Premium until ${premiumDate(until)}.`,
    url: "/me/premium", tag: "premium" }, { ttl: 86400 }).catch(() => 0);
  if (!emailOn()) return;
  const { data: prof } = await adminClient()!.from("profiles").select("email,display_name,full_name").eq("id", userId).maybeSingle();
  if (!prof?.email) return;
  const r: Receipt = { reference, pass, passName: name, days: isPassId(pass) ? PASSES[pass].days : 0, amount: naira(kobo), name: firstName(prof),
    paid: premiumDate(paidAt ?? new Date().toISOString()), how: paidWith(channel), until: premiumDate(until), test: payMode() === "test" };
  // If the picture can't be made, the email still goes: the details are written in it too.
  const png = await receiptPng(r).catch((e) => { console.error("receipt picture failed:", (e as Error).message); return null; });
  const mail = receiptEmail(r, !!png);
  await sendEmail(prof.email, mail.subject, mail.text, { html: mail.html, pictures: png ? [{ cid: "receipt", name: `PassPal-receipt-${receiptNo(reference)}.png`, png }] : [] });
}
