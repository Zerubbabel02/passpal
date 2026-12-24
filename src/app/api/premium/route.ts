import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { canPay, paystackLive } from "@/lib/plan";
import { initialize, settle } from "@/lib/paystack";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { PASSES, isPassId } from "@/lib/premium";

// Go Premium (number 4, stage 1).
// - checkout { pass }: records a pending payment with the server's own price and days, then asks Paystack for its
//   payment page (card, bank transfer, USSD). The phone only says which pass.
// - verify { reference }: when Paystack sends the student back, checks that payment (theirs only) and turns
//   Premium on if the webhook hasn't already.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN();
  const body = await request.json().catch(() => ({}));

  if (body.action === "verify") {
    const reference = String(body.reference ?? "").slice(0, 100);
    const { data: mine } = await supabase.from("payments").select("id").eq("reference", reference).maybeSingle(); // RLS: own only
    if (!mine) return fail("We couldn't find that payment.", 404);
    return NextResponse.json(await settle(reference));
  }

  if (body.action !== "checkout") return fail("Unknown action.");
  if (!(await canPay(supabase))) return fail("Premium isn't open yet.", 403);
  const passId: unknown = body.pass;
  if (!isPassId(passId)) return fail("Pick a pass first.");
  if (!(await withinLimit(user.id, "pay"))) return fail(OVER_LIMIT, 429);
  const pass = PASSES[passId];
  const db = adminClient();
  if (!db) return fail("Payments aren't set up yet.", 503);
  const { data: prof } = await supabase.from("profiles").select("email").eq("id", user.id).maybeSingle();
  const email = prof?.email || user.email;
  if (!email) return fail("Your account needs an email address for the receipt.");

  const reference = `pp-${randomUUID()}`;
  const amount = pass.naira * 100; // kobo
  const { error } = await db.from("payments").insert({ user_id: user.id, reference, purpose: "pass", pass: passId, days: pass.days,
    amount, currency: "NGN", live: paystackLive() });
  if (error) { console.error("payment insert failed:", error.message); return fail("Couldn't start the payment. Try again.", 500); }

  const origin = new URL(request.url).origin;
  const r = await initialize({ email, amount, reference, callback_url: `${origin}/me/premium`,
    metadata: { user_id: user.id, pass: passId, cancel_action: `${origin}/me/premium` } });
  if (!r.ok || !r.data?.authorization_url) {
    console.error("paystack initialize failed:", r.message);
    return fail("Paystack didn't answer. Try again in a minute.", 502);
  }
  return NextResponse.json({ url: r.data.authorization_url, reference });
}
