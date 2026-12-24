import { NextResponse } from "next/server";
import { settle, signatureOk } from "@/lib/paystack";

// Paystack calls this when money arrives (set the address in Paystack: Settings > API Keys & Webhooks, once for
// test mode and again for live). Only messages signed with PassPal's secret key count, and settle() checks the
// payment with Paystack again before adding any days. It answers 200 quickly so Paystack doesn't keep retrying.
export async function POST(request: Request) {
  const raw = await request.text();
  if (!signatureOk(raw, request.headers.get("x-paystack-signature"))) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  const ev = JSON.parse(raw || "{}");
  const reference = ev?.data?.reference;
  if (ev?.event === "charge.success" && typeof reference === "string" && reference.startsWith("pp-")) {
    try { await settle(reference); } catch (e) { console.error("webhook settle failed:", reference, (e as Error).message); }
  }
  return NextResponse.json({ ok: true });
}
