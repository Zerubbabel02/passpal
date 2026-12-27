import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readClaims } from "@/lib/supabase/claims";

// Every API route starts here: it needs a signed-in student, and uses their session so RLS applies.
export async function authed() {
  const supabase = await createClient();
  const c = await readClaims(supabase);
  if (c.unreachable) blips.add(supabase);
  return { supabase, user: c.id ? { id: c.id, email: c.email } : null };
}
const blips = new WeakSet<object>();

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
// Someone who is signed in must not be told they aren't, just because the check itself couldn't get through.
export const NOT_SIGNED_IN = (supabase: object) => blips.has(supabase) ? fail("PassPal couldn't connect just now. Try again in a moment.", 503) : fail("You're signed out. Please sign in again.", 401);
