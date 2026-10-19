import { NextResponse } from "next/server";
import { createClient, currentUser } from "@/lib/supabase/server";

// Every API route starts here: it needs a signed-in student, and uses their session so RLS applies.
export async function authed() {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  return { supabase, user };
}

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
export const NOT_SIGNED_IN = () => fail("You're signed out. Please sign in again.", 401);
