import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

// Where the magic link lands. Swaps the one-time code for a session, then sends new students to onboarding.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let userId: string | undefined;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) userId = data.user?.id;
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) userId = data.user?.id;
  }
  if (!userId) return NextResponse.redirect(`${origin}/login?error=auth`);

  const { data: p } = await supabase.from("profiles").select("department").eq("id", userId).maybeSingle();
  return NextResponse.redirect(`${origin}${p?.department ? "/home" : "/onboarding"}`);
}
