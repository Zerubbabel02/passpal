import { NextResponse } from "next/server";
import type { EmailOtpType, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

// Where the magic link and Google sign-in land. Swaps the one-time code for a session, then sends new
// students to onboarding. The session cookies follow the "Keep me signed in" choice (see lib/remember.ts).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  // Errors come back in the link: an old or already-used email link carries error_code=otp_expired;
  // cancelling on Google's page has no error_code.
  if (searchParams.get("error")) {
    const ec = searchParams.get("error_code") ?? "";
    return NextResponse.redirect(`${origin}/login?error=${/otp|expired|invalid/i.test(ec) ? "auth" : "cancelled"}`);
  }
  const code = searchParams.get("code");
  const flowId = searchParams.get("sb_flow_id");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let user: User | null = null;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (!error) user = data.user;
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) user = data.user;
  }
  if (!user) return NextResponse.redirect(`${origin}/login?error=auth`);

  const { data: p } = await supabase.from("profiles").select("department,full_name,display_name,avatar_url").eq("id", user.id).maybeSingle();

  // New Google sign-up (not yet through onboarding): fill an empty name or photo from Google's own identity
  // data, which students can't edit. Never overwrites anything, and never runs once the profile is set up.
  const google = user.identities?.find((i) => i.provider === "google")?.identity_data as Record<string, unknown> | undefined;
  if (p && google && !p.department) {
    const name = String(google.full_name ?? google.name ?? "").trim().slice(0, 80);
    const photo = String(google.avatar_url ?? google.picture ?? "");
    const patch: Record<string, string> = {};
    if (!p.full_name && name) patch.full_name = name;
    if (!p.display_name && name) patch.display_name = name.split(" ")[0];
    if (!p.avatar_url && photo.startsWith("https://")) patch.avatar_url = photo;
    if (Object.keys(patch).length) await supabase.from("profiles").update(patch).eq("id", user.id);
  }

  return NextResponse.redirect(`${origin}${p?.department ? "/home" : "/onboarding"}`);
}
