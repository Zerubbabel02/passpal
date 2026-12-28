import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { payMode } from "@/lib/plan";

export type Need = {
  id: string; kind: "dispute" | "refund_failed" | "payment" | "problem" | "session" | "report" | "tutors" | "reps" | "schools" | "bounced" | "refund";
  title: string; body: string; at: string; due?: string | null; href?: string; alert?: string; bookingId?: string | null;
  pay?: { id: string; reference: string; price: number; got: number | null; currency: string | null; status: string; refund: string | null; name: string; email: string | null; used: string | null } | null;
};
// Most urgent first. The last two are only news: nothing to do.
export type UsedRow = { payment_id: string; messages: number; quizzes: number; essays: number; challenges: number; not_sure: boolean };
// "2 messages, 1 quiz", "Nothing" or "Not sure" (they used something that day, before times were kept).
export const usedText = (u: UsedRow | undefined) => u ? ([[u.messages, "message"], [u.quizzes, "quiz"], [u.essays, "essay"], [u.challenges, "challenge"]] as const).filter(([n]) => Number(n) > 0).map(([n, w]) => `${n} ${w}${Number(n) === 1 ? "" : w === "quiz" ? "zes" : "s"}`).join(", ") || (u.not_sure ? "Not sure" : "Nothing") : null;
const ORDER: Need["kind"][] = ["dispute", "refund_failed", "payment", "problem", "session", "report", "tutors", "reps", "schools", "bounced", "refund"];
export const NEWS: Need["kind"][] = ["bounced", "refund"];
const ago = (iso: string) => { const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000); return d < 1 ? "today" : d < 14 ? `${d} day${d === 1 ? "" : "s"}` : `${Math.floor(d / 7)} weeks`; };
const waited = (iso: string) => (ago(iso) === "today" ? "The oldest came in today." : `The oldest has waited ${ago(iso)}.`);
const s = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// Everything waiting for the admin, for /admin/needs and its number in Settings.
export async function needs(db: SupabaseClient): Promise<Need[]> {
  const [alerts, reports, tutors, apps, schools, depts] = await Promise.all([
    db.from("admin_alerts").select("id,kind,title,body,payment_id,booking_id,due_at,created_at").is("closed_at", null).order("created_at").limit(100),
    db.from("booking_reports").select("id,kind,reason,created_at").eq("status", "open").order("created_at").limit(50),
    db.from("tutors").select("created_at", { count: "exact" }).or("verification_status.is.null,verification_status.eq.pending").is("left_at", null).order("created_at").limit(1),
    db.from("rep_applications").select("created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(1),
    db.from("schools").select("created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(1),
    db.from("departments").select("created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(1),
  ]);
  const list: Need[] = [];
  const payIds = [...new Set((alerts.data ?? []).map((a) => a.payment_id).filter(Boolean))] as string[];
  const { data: pays } = payIds.length ? await db.from("payments").select("id,user_id,reference,amount,mode,status,refund_status,got_amount,got_currency").in("id", payIds).eq("mode", payMode()) : { data: [] };
  const [{ data: people }, { data: used }] = payIds.length ? await Promise.all([
    db.from("profiles").select("id,full_name,display_name,email").in("id", (pays ?? []).map((p) => p.user_id).filter(Boolean)),
    db.rpc("used_since_paying", { p_ids: payIds }),
  ]) : [{ data: [] }, { data: [] }];
  for (const a of alerts.data ?? []) {
    const p = (pays ?? []).find((x) => x.id === a.payment_id), who = p && (people ?? []).find((x) => x.id === p.user_id);
    if (a.payment_id && !p) continue; // the other Paystack mode's
    list.push({ id: a.id, alert: a.id, kind: a.kind, title: a.title, body: a.body, at: a.created_at, due: a.due_at, bookingId: a.booking_id,
      pay: p ? { id: p.id, reference: p.reference, price: p.amount, got: p.got_amount, currency: p.got_currency, status: p.status, refund: p.refund_status, name: who ? who.full_name || who.display_name || "Student" : "Deleted account", email: who?.email ?? null,
        used: usedText(((used ?? []) as UsedRow[]).find((x) => x.payment_id === p.id)) } : null });
  }
  for (const r of reports.data ?? []) list.push({ id: r.id, kind: r.kind === "problem" ? "problem" : "report", title: r.kind === "problem" ? "A session problem" : "A chat was reported", body: r.reason, at: r.created_at, href: "/admin?tab=reports" });
  const many = (q: { count: number | null; data: { created_at: string }[] | null }, kind: Need["kind"], title: string, href: string) => {
    if (q.count && q.data?.[0]) list.push({ id: kind + href, kind, title, body: waited(q.data[0].created_at), at: q.data[0].created_at, href });
  };
  many(tutors, "tutors", `${s(tutors.count ?? 0, "tutor")} waiting to be checked`, "/admin?tab=tutors");
  many(apps, "reps", `${s(apps.count ?? 0, "class rep application")}`, "/admin?tab=reps");
  many(schools, "schools", `${s(schools.count ?? 0, "school")} to approve`, "/admin?tab=schools");
  many(depts, "schools", `${s(depts.count ?? 0, "department")} to approve`, "/admin?tab=depts");
  return list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.due ?? a.at).localeCompare(b.due ?? b.at));
}
