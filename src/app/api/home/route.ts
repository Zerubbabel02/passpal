import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { homeData } from "@/lib/homeData";
import type { Profile } from "@/lib/me";

// Today's numbers for the Home tab, which opens from a saved copy (lib/useFresh.ts). If anything can't be read it says so,
// and the phone keeps what's on screen.
export async function GET() {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!data) return fail("PassPal couldn't load that just now.", 503);
  try {
    return NextResponse.json(await homeData(supabase, user.id, data as Profile, true), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return fail("PassPal couldn't load that just now.", 503);
  }
}
