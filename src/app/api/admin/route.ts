import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { broadcast, pushTo } from "@/lib/push";
import { payMode } from "@/lib/plan";
import { naira } from "@/lib/premium";
import { refundPass, sendBack } from "@/lib/refunds";
import { NEWS, needs } from "@/lib/needs";
import { levelLabel } from "@/lib/levels";

// How many things are waiting, for the number next to "Needs you" in Settings.
export async function GET() {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { data: isAdmin } = await supabase.rpc("is_admin");
  const db = isAdmin ? adminClient() : null;
  if (!db) return fail("Admins only.", 403);
  return NextResponse.json({ needs: (await needs(db)).filter((n) => !NEWS.includes(n.kind)).length });
}

// Everything the admin screen (/admin) changes: class rep applications, class roles, school and department
// requests, tutor checks, chat reports, rating comments and refunds (the Money tab). Admins only (the owner for now).
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return fail("Admins only.", 403);
  const db = adminClient();
  if (!db) return fail("The server key isn't set.", 503);
  const b = await request.json().catch(() => ({}));
  const id = String(b.id || ""), approve = b.decision === "approve", reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 300) : "";
  const now = new Date().toISOString();

  switch (b.kind) {
    case "rep": {
      const { data: a } = await db.from("rep_applications").select("*").eq("id", id).eq("status", "pending").maybeSingle();
      if (!a) return fail("That application was already handled.", 409);
      const { data: cls } = await db.from("departments").select("name").eq("id", a.department_id).maybeSingle();
      const label = `${cls?.name ?? "your class"} ${levelLabel(a.level)}`;
      if (approve) {
        const { data: roles } = await db.from("class_roles").select("role,user_id").eq("status", "active").gt("ends_at", now)
          .eq("school_id", a.school_id).eq("department_id", a.department_id).eq("level", a.level);
        const list = roles ?? [];
        if (list.some((r) => r.user_id === a.user_id)) return fail("They already have a role in this class.", 409);
        if (a.role === "rep" && list.some((r) => r.role === "rep")) return fail("This class already has a class rep. End that role first.", 409);
        if (a.role === "assistant" && list.filter((r) => r.role === "assistant").length >= 2) return fail("This class already has 2 assistant reps. End one first.", 409);
        const { error } = await db.from("class_roles").insert({ user_id: a.user_id, school_id: a.school_id, department_id: a.department_id, level: a.level,
          session: a.session, role: a.role, approved_by: user.id });
        if (error) return fail("Couldn't approve it. Try again.", 502);
      } else if (reason.length < 3) return fail("Say why, so they know what to fix.");
      await db.from("rep_applications").update({ status: approve ? "approved" : "rejected", reason: approve ? null : reason, reviewed_by: user.id, reviewed_at: now }).eq("id", id);
      await pushTo([a.user_id], approve
        ? { kind: "rep", title: `You're now a${a.role === "rep" ? " class rep" : "n assistant class rep"}`, body: `For ${label}. See what you can do.`, url: "/me/class-rep", tag: `rep-${id}` }
        : { kind: "rep", title: "Your class rep application wasn't approved", body: reason, url: "/me/class-rep", tag: `rep-${id}` }).catch(() => 0);
      return NextResponse.json({ ok: true });
    }
    case "end_role": {
      await db.from("class_roles").update({ status: "ended", ends_at: now }).eq("id", id);
      return NextResponse.json({ ok: true });
    }
    case "school": {
      if (b.decision === "merge") {
        const { error } = await supabase.rpc("admin_merge_school", { p_from: id, p_to: String(b.mergeInto || "") });
        return error ? fail("Couldn't merge them. Try again.", 502) : NextResponse.json({ ok: true });
      }
      const patch: Record<string, unknown> = { status: approve ? "active" : "rejected" };
      if (approve && typeof b.name === "string" && b.name.trim().length >= 4) patch.name = b.name.trim().slice(0, 120);
      if (approve && typeof b.short === "string" && b.short.trim()) { patch.short = b.short.trim().slice(0, 24); patch.short_checked = true; }
      if (approve) patch.slug = `${String(patch.name ?? b.name ?? "school").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70)}-${id.slice(0, 6)}`;
      const { error } = await db.from("schools").update(patch).eq("id", id);
      if (error) return fail("Couldn't save that. Try again.", 502);
      if (approve && patch.short) await db.from("profiles").update({ school: patch.short }).eq("school_id", id);
      return NextResponse.json({ ok: true });
    }
    case "department": {
      const patch: Record<string, unknown> = { status: approve ? "active" : "rejected" };
      if (approve && typeof b.name === "string" && b.name.trim().length >= 3) patch.name = b.name.trim().slice(0, 80);
      const { error } = await db.from("departments").update(patch).eq("id", id);
      if (error) return fail(/duplicate|unique/i.test(error.message) ? "That school already has a department with that name." : "Couldn't save that. Try again.", 502);
      if (approve && patch.name) await db.from("profiles").update({ department: patch.name }).eq("department_id", id);
      return NextResponse.json({ ok: true });
    }
    case "tutor": {
      const { error } = await db.from("tutors").update({ verification_status: approve ? "verified" : "rejected" }).eq("id", id);
      if (error) return fail("Couldn't save that. Try again.", 502);
      await pushTo([id], approve
        ? { kind: "session", title: "You're a verified tutor now ✅", body: "Students can see your badge. Requests will show in My sessions.", url: "/tutors/sessions", tag: "tutor-check" }
        : { kind: "session", title: "Your tutor listing wasn't approved", body: "Check your details and send it again, or email hello@passpal.ng.", url: "/tutors/apply", tag: "tutor-check" }, { ttl: 7 * 86400 }).catch(() => 0);
      return NextResponse.json({ ok: true });
    }
    case "report": {
      const { data: r } = await db.from("booking_reports").select("id,booking_id,kind").eq("id", id).eq("status", "open").maybeSingle();
      if (!r) return fail("That report was already handled.", 409);
      const atFault = b.decision === "tutor_fault", didnt = b.decision === "not_held"; // it didn't happen, and it's nobody's fault
      await db.from("booking_reports").update({ status: "closed", outcome: atFault ? "tutor_fault" : didnt ? "not_held" : "no_fault", closed_at: now, closed_by: user.id }).eq("id", id);
      // A session problem held its chat open and its result back. Closing it settles the session.
      if (r.kind === "problem" && r.booking_id) await db.from("bookings").update({ chat_locked_at: now, ...(didnt ? { status: "cancelled", cancelled_by: null } : { status: "completed", done_at: now, ...(atFault ? { against_tutor: true } : { confirmed_at: now }) }) }).eq("id", r.booking_id);
      return NextResponse.json({ ok: true });
    }
    // Needs you (/admin/needs): a session nobody answered for, "I've seen this", and trying a stuck refund again.
    case "session": {
      const { data: b2 } = await db.from("bookings").select("id,student_id,tutor_id,status").eq("id", id).maybeSingle();
      if (!b2 || b2.status !== "accepted") return fail("That session was already settled.", 409);
      const { error } = await db.from("bookings").update(approve ? { status: "completed", done_at: now, confirmed_at: now } : { status: "cancelled", cancelled_by: null, chat_locked_at: now }).eq("id", id);
      if (error) return fail("Couldn't save that. Try again.", 502);
      await db.from("booking_messages").insert({ booking_id: id, kind: "system", body: approve ? "PassPal marked this session as done, because nobody answered." : "PassPal closed this session as not held, because nobody answered." });
      await db.from("admin_alerts").update({ closed_at: now, closed_by: user.id }).eq("booking_id", id).is("closed_at", null);
      await broadcast(`booking:${id}`, "changed");
      return NextResponse.json({ ok: true });
    }
    case "alert": {
      const { error } = await db.from("admin_alerts").update({ closed_at: now, closed_by: user.id }).eq("id", id);
      return error ? fail("Couldn't save that. Try again.", 502) : NextResponse.json({ ok: true });
    }
    case "refund": {
      if (b.why !== "mistake" && b.why !== "fault") return fail("Say why it's being refunded.");
      const r = await refundPass(db, id, user.id, b.why);
      return "error" in r ? fail(r.error, 409) : NextResponse.json(r);
    }
    case "refund_again": {
      const { data: p } = await db.from("payments").select("id,user_id,reference,amount,mode,status,refund_status").eq("id", id).maybeSingle();
      if (!p || p.mode !== payMode() || p.status !== "review" || p.refund_status !== "starting") return fail("There's no refund waiting on that payment.", 409);
      const sent = await sendBack(db, p, `The amount didn't match a ${naira(p.amount)} pass. No Premium was given.`).catch(() => null);
      return sent ? NextResponse.json({ ok: true }) : fail("Paystack still didn't accept it. Check your balance on Paystack, then try again.", 502);
    }
    case "comment": {
      const { error } = await db.from("tutor_ratings").update({ comment_removed_at: now }).eq("id", id);
      return error ? fail("Couldn't remove it. Try again.", 502) : NextResponse.json({ ok: true });
    }
  }
  return fail("Unknown action.");
}
