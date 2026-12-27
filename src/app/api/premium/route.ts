import { NextResponse, after } from "next/server";
import { randomUUID } from "crypto";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { payMode, paymentsOpen, paystackKey, premiumUntil } from "@/lib/plan";
import { initialize, settle } from "@/lib/paystack";
import { noticeFor } from "@/lib/premiumJobs";
import { OVER_LIMIT, withinLimit } from "@/lib/quota";
import { PASSES, canBuy, isPassId, premiumDate } from "@/lib/premium";

const CLOSED = "Premium isn't open yet.";

// The one-time Premium message to show inside the app, if any.
export async function GET() {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db || !paymentsOpen(user.id)) return NextResponse.json({ notice: null });
  return NextResponse.json({ notice: await noticeFor(db, user.id) });
}

// - checkout { pass }: saves a pending payment with the server's own price and days, then asks Paystack for its
//   payment page. The phone only says which pass; an amount sent by the phone is ignored.
// - verify { reference }: the student is back from Paystack. Coming back proves nothing, so this checks with Paystack
//   (lib/paystack.ts settle, the same function the webhook uses). Only for their own payment.
// - seen { key }: they've read the one-time message.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("Payments aren't set up yet.", 503);
  const body = await request.json().catch(() => ({}));

  if (body.action === "verify") {
    const reference = String(body.reference ?? "").slice(0, 100);
    const { data: mine } = await supabase.from("payments").select("id").eq("reference", reference).eq("user_id", user.id).maybeSingle();
    if (!mine) return fail("We couldn't find that payment on your account.", 404);
    if (!(await withinLimit(user.id, "paycheck"))) return fail(OVER_LIMIT, 429);
    try {
      const { receipt, ...r } = await settle(reference);
      if (r.status === "paid" || r.status === "refunded") await db.rpc("notice_once", { p_user: user.id, p_key: `seen-${r.status === "paid" ? "pay" : "back"}:${reference}` }); // this page shows it
      if (receipt) after(receipt);
      return NextResponse.json(r);
    } catch (e) {
      console.error("payment check failed:", reference, (e as Error).message);
      return NextResponse.json({ status: "pending" });
    }
  }

  if (!paymentsOpen(user.id)) return fail(CLOSED, 403);

  if (body.action === "seen") {
    const notice = await noticeFor(db, user.id);
    if (notice && notice.key === body.key) await db.rpc("notice_once", { p_user: user.id, p_key: notice.key });
    return NextResponse.json({ ok: true });
  }

  if (body.action !== "checkout") return fail("Unknown action.");
  const passId: unknown = body.pass;
  if (!isPassId(passId)) return fail("Pick a pass first.");
  if (!paystackKey()) return fail("Payments aren't set up yet.", 503);
  // Stage 1 is test money only. The go-live stage removes this line.
  if (payMode() === "live") return fail("Real payments aren't switched on yet. PassPal is still in test mode.", 503);
  if (!(await withinLimit(user.id, "pay"))) return fail(OVER_LIMIT, 429);

  // Already Premium and today isn't the last day: no second pass by mistake. (A payment that was already started still
  // counts if the money arrives: grant_pass adds its days on top.)
  let until: string | null;
  try { until = await premiumUntil(user.id); }
  catch (e) { console.error("premium check failed:", (e as Error).message); return fail("Couldn't start the payment. Try again.", 500); }
  if (until && !canBuy(until)) return fail(`You already have Premium until ${premiumDate(until)}. You can renew on that day.`, 409);

  const pass = PASSES[passId];
  const { data: prof } = await supabase.from("profiles").select("email").eq("id", user.id).maybeSingle();
  const email = prof?.email || user.email;
  if (!email) return fail("Your account needs an email address for the receipt.");

  const reference = `pp-${randomUUID()}`;
  const { error } = await db.from("payments").insert({ user_id: user.id, reference, mode: payMode(), pass: passId, days: pass.days, amount: pass.kobo, currency: "NGN" });
  if (error) { console.error("saving the payment failed:", error.message); return fail("Couldn't start the payment. Try again.", 500); }

  const back = `${new URL(request.url).origin}/me/premium`;
  const r = await initialize({ email, amount: pass.kobo, reference, callback_url: back,
    metadata: { pass: passId, cancel_action: `${back}?reference=${reference}` } });
  if (!r.ok || !r.data?.authorization_url) {
    console.error("Paystack didn't start the payment:", reference);
    return fail("Paystack didn't answer. Try again in a minute.", 502);
  }
  return NextResponse.json({ url: r.data.authorization_url, reference });
}
