// Payment rules with no database and no imports, so `npm test` can check them on their own (tests/).

// The money that arrived must be exactly the pass the student picked. Anything else goes back to them, and Premium
// stays off. "mode" (test and live mixed up) can't be sent back automatically: a person has to look.
export type Bounce = "under" | "over" | "currency" | "mode";
export function mustBounce(p: { amount: number; currency: string; mode: string }, got: { amount?: number | null; currency?: string | null; domain?: string | null }): Bounce | null {
  if (got.domain !== p.mode) return "mode";
  if ((got.currency ?? "").toUpperCase() !== p.currency) return "currency";
  if (got.amount === p.amount) return null;
  return (got.amount ?? 0) < p.amount ? "under" : "over";
}

// What a message from Paystack is about. Anything PassPal doesn't use is null.
export type PaystackEvent =
  | { kind: "paid"; reference: string }
  | { kind: "refund"; reference: string; status: string; amount: number | null; id: number | null }
  | { kind: "dispute"; reference: string; id: string; open: boolean; dueAt: string | null; resolution: string | null };
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => { const n = typeof v === "string" && v ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
const when = (v: unknown) => { const s = str(v); return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null; };
export function fromPaystack(ev: unknown): PaystackEvent | null {
  const e = ev as { event?: unknown; data?: Record<string, unknown> } | null;
  const name = str(e?.event), d = e?.data;
  if (!name || !d || typeof d !== "object") return null;
  const tx = (d.transaction && typeof d.transaction === "object" ? d.transaction : {}) as Record<string, unknown>;
  const reference = str(d.transaction_reference) ?? str(tx.reference) ?? str(d.reference);
  if (!reference) return null;
  if (name === "charge.success") return { kind: "paid", reference };
  if (/^refund\./.test(name)) return { kind: "refund", reference, status: str(d.status) ?? name.slice(7), amount: num(d.amount), id: num(d.id) };
  if (/^charge\.dispute\./.test(name)) return { kind: "dispute", reference, id: String(d.id ?? reference), open: !name.endsWith(".resolve"),
    dueAt: when(d.due_at) ?? when(d.dueAt), resolution: str(d.resolution) };
  return null;
}
