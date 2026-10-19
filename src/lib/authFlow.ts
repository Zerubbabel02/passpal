import type { SupabaseClient } from "@supabase/supabase-js";

// Passkeys are tied to one web address (the "relying party"). Only offer them there.
export const PASSKEY_HOST = process.env.NEXT_PUBLIC_PASSKEY_HOST || "passpal-app.vercel.app";

export function passkeysHere() {
  return typeof window !== "undefined" && !!window.PublicKeyCredential && location.hostname === PASSKEY_HOST;
}

// Which sign-in methods are switched on in Supabase (public settings), so buttons appear by themselves.
export async function signInMethods(): Promise<{ google: boolean; passkeys: boolean }> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
    });
    const j = await res.json();
    return { google: !!j?.external?.google, passkeys: !!j?.passkeys_enabled };
  } catch {
    return { google: false, passkeys: false };
  }
}

// Where to go after signing in: new students finish onboarding first.
export async function homeFor(sb: SupabaseClient, userId: string) {
  const { data } = await sb.from("profiles").select("department").eq("id", userId).maybeSingle();
  return data?.department ? "/home" : "/onboarding";
}

const errText = (err: unknown) => {
  const e = err as { name?: string; code?: string; message?: string } | null;
  return `${e?.name ?? ""} ${e?.code ?? ""} ${e?.message ?? ""}`;
};
const cancelled = (t: string) => /NotAllowed|ABORTED|cancel|timed out/i.test(t);

// Turns passkey sign-in errors into plain words. Returns "" when the student simply cancelled.
export function passkeyMessage(err: unknown) {
  if (!err) return "";
  const text = errText(err);
  if (cancelled(text)) return "";
  if (/challenge_expired/i.test(text)) return "That took a little too long. Tap the passkey button again.";
  if (/credential.{0,20}not.?found|passkey.{0,20}not.?found|no.?(matching|such)?.?credential|invalid_credentials/i.test(text)) {
    return "No PassPal passkey was found. Sign in with Google or email, then add one in Settings.";
  }
  if (/disabled|not.?enabled/i.test(text)) return "Passkeys aren't switched on yet. Use Google or email for now.";
  return "Passkey sign-in didn't work. Try again, or use Google or email.";
}

// The same for adding a passkey in Settings.
export function passkeyAddMessage(err: unknown) {
  if (!err) return "";
  const text = errText(err);
  if (cancelled(text)) return "";
  if (/PREVIOUSLY_REGISTERED|InvalidState|already/i.test(text)) return "This device already has a PassPal passkey.";
  if (/disabled|not.?enabled/i.test(text)) return "Passkeys aren't switched on yet.";
  return "Couldn't add the passkey. Please try again.";
}
