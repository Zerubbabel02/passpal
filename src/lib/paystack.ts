import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { adminClient } from "@/lib/supabase/admin";
import { paystackKey } from "@/lib/plan";
import { pushTo } from "@/lib/push";
import { emailOn, sendEmail } from "@/lib/email";
import { PASSES, isPassId, naira, premiumDate } from "@/lib/premium";

// Server only: talks to Paystack with the secret key (PAYSTACK_SECRET_KEY: sk_test_ while building, sk_live_ at
// stage 5). Card numbers never touch PassPal: the student pays on Paystack's own page.
const API = "https://api.paystack.co";

async function call<T>(path: string, body?: object): Promise<{ ok: boolean; data?: T; message?: string }> {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${paystackKey()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!res) return { ok: false, message: "Couldn't reach Paystack." };
  const j = await res.json().catch(() => null);
  return { ok: res.ok && j?.status === true, data: j?.data as T, message: j?.message };
}

export const initialize = (b: { email: string; amount: number; reference: string; callback_url: string; metadata: object }) =>
  call<{ authorization_url: string }>("/transaction/initialize", { ...b, currency: "NGN", channels: ["card", "bank_transfer", "ussd", "bank"] });

type Verified = { status: string; amount: number; currency: string; channel: string; paid_at: string | null };
export const verify = (reference: string) => call<Verified>(`/transaction/verify/${encodeURIComponent(reference)}`);

// Paystack signs every webhook with the secret key (HMAC SHA512 of the raw body).
export function signatureOk(raw: string, sig: string | null) {
  if (!sig || !paystackKey()) return false;
  const mine = Buffer.from(createHmac("sha512", paystackKey()).update(raw).digest("hex"));
  const theirs = Buffer.from(sig);
  return mine.length === theirs.length && timingSafeEqual(mine, theirs);
}

export type Settled = { status: "paid" | "pending" | "failed" | "unknown"; until?: string | null };

// Checks a checkout with Paystack and, if the money really arrived (right amount, naira), adds the days. Called by
// the webhook and by the student's return to PassPal; grant_pass counts each payment once, so only the first
// caller sends the receipt.
export async function settle(reference: string): Promise<Settled> {
  const db = adminClient();
  if (!db) return { status: "pending" };
  const { data: p } = await db.from("payments").select("user_id,pass,amount,status,premium_until").eq("reference", reference).maybeSingle();
  if (!p) return { status: "unknown" };
  if (p.status === "paid") return { status: "paid", until: p.premium_until };
  const v = await verify(reference);
  if (!v.ok || !v.data) return { status: "pending" };
  if (v.data.status === "failed" || v.data.status === "reversed") {
    await db.from("payments").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
    return { status: "failed" };
  }
  if (v.data.status !== "success") return { status: "pending" };
  const { data: g, error } = await db.rpc("grant_pass", { p_reference: reference, p_amount: v.data.amount, p_currency: v.data.currency,
    p_channel: v.data.channel ?? "", p_paid_at: v.data.paid_at }).single<{ new_until: string; fresh: boolean }>();
  if (error || !g) { console.error("grant_pass failed:", reference, error?.message); return { status: "pending" }; }
  if (g.fresh && p.user_id) await receipt(p.user_id, p.pass, p.amount, g.new_until, reference);
  return { status: "paid", until: g.new_until };
}

// The receipt: a phone notification, and an email when PassPal's email is set up. Paystack also emails its own.
async function receipt(userId: string, pass: string | null, kobo: number, until: string, reference: string) {
  const name = isPassId(pass) ? PASSES[pass].name : "Premium";
  const body = `${name} · ${naira(kobo / 100)} paid. Premium until ${premiumDate(until)}.`;
  await pushTo([userId], { kind: "premium", title: "You're Premium now", body, url: "/me/premium", tag: "premium" }, { ttl: 86400 }).catch(() => 0);
  if (!emailOn()) return;
  const { data: prof } = await adminClient()!.from("profiles").select("email").eq("id", userId).maybeSingle();
  if (prof?.email) await sendEmail(prof.email, `PassPal receipt: ${name}`,
    `Thank you for paying for PassPal Premium.\n\n${name}: ${naira(kobo / 100)}\nPremium until: ${premiumDate(until)}\nReference: ${reference}\n\nYour payments are in PassPal under Profile > PassPal Premium.\n\nPassPal`);
}
