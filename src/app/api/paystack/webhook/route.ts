import { NextResponse, after } from "next/server";
import { settle, signatureOk } from "@/lib/paystack";

// Paystack calls this when money arrives, with nobody signed in (src/proxy.ts leaves /api alone). The address is set
// in Paystack: Developers > API configuration, once for test and again for live.
// The raw bytes are checked before anything is read as JSON. If Paystack or our database can't be reached, it answers
// 500 so Paystack tries again: a 200 there would lose the payment. The receipt goes out after the answer.
export async function POST(request: Request) {
  const raw = Buffer.from(await request.arrayBuffer());
  if (!signatureOk(raw, request.headers)) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  let ev: { event?: string; data?: { reference?: unknown } } | null = null;
  try { ev = JSON.parse(raw.toString("utf8")); } catch {}
  const reference = ev?.data?.reference;
  if (ev?.event !== "charge.success" || typeof reference !== "string") return NextResponse.json({ ok: true });
  try {
    const r = await settle(reference);
    // Paystack says "paid" but its own check doesn't agree yet: ask it to send this again.
    if (r.status === "pending" || r.status === "unfinished") return NextResponse.json({ error: "Not confirmed yet" }, { status: 500 });
    if (r.receipt) after(r.receipt);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("webhook couldn't settle:", reference.slice(0, 60), (e as Error).message);
    return NextResponse.json({ error: "Try again" }, { status: 500 });
  }
}
