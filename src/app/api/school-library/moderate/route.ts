import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";

// Hide, restore or remove a School library item. A class rep or assistant can hide anything in their class at
// once (say a lecturer asked them to take it down). Only admins can restore or remove. Every action is logged.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("The School library isn't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  const action = String(b.action || ""), reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 300) : "";
  if (!["hide", "restore", "remove"].includes(action)) return fail("Unknown action.");
  const { data: it } = await db.from("library_items").select("id,school_id,department_id,level,status").eq("id", String(b.id || "")).maybeSingle();
  if (!it) return fail("That item isn't there any more.", 404);
  const [{ data: isAdmin }, { data: isRep }] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.rpc("is_class_rep", { u: user.id, p_school: it.school_id, p_department: it.department_id, p_level: it.level }),
  ]);
  if (action === "hide" && !isAdmin && !isRep) return fail("Only this class's reps and admins can hide items.", 403);
  if (action !== "hide" && !isAdmin) return fail("Only admins can do that.", 403);
  if (action === "hide" && reason.length < 3) return fail("Say why it's being hidden.");
  // Only from the right state: hide what's showing, restore what's hidden, remove either. A removed item stays
  // removed (hiding it again would bring it back into view for the reps).
  const from = action === "hide" ? ["active"] : action === "restore" ? ["hidden"] : ["active", "hidden"];
  if (!from.includes(it.status)) return fail(it.status === "removed" ? "That item was removed for good." : "That item has already changed. Reload the page.", 409);

  const now = new Date().toISOString();
  const patch = action === "hide" ? { status: "hidden", hidden_by: user.id, hidden_at: now, hidden_reason: reason }
    : action === "restore" ? { status: "active", hidden_by: null, hidden_at: null, hidden_reason: null }
    : { status: "removed", hidden_by: user.id, hidden_at: now, hidden_reason: reason || null };
  const { data: changed, error } = await db.from("library_items").update(patch).eq("id", it.id).in("status", from).select("id");
  if (error) return fail("Couldn't do that. Try again.", 502);
  if (!changed?.length) return fail("That item has already changed. Reload the page.", 409);
  await db.from("library_moderation").insert({ item_id: it.id, action, by_user: user.id, reason: reason || null });
  return NextResponse.json({ status: patch.status });
}
