import type { SupabaseClient } from "@supabase/supabase-js";

// Who is signed in. A short network blip while checking must not look like "signed out", so it tries three times,
// and then says `unreachable` instead of pretending nobody is signed in.
export async function readClaims(sb: SupabaseClient): Promise<{ id: string | null; email: string; unreachable: boolean }> {
  for (let i = 0; ; i++) {
    const { data, error } = await sb.auth.getClaims().catch((e: unknown) => ({ data: null, error: e as Error & { status?: number } }));
    if (data?.claims?.sub) return { id: data.claims.sub, email: (data.claims.email as string | undefined) ?? "", unreachable: false };
    const status = (error as { status?: number } | null)?.status ?? 0;
    const blip = !!error && (error.name === "AuthRetryableFetchError" || error.name === "TypeError" || status >= 500);
    if (!blip) return { id: null, email: "", unreachable: false };
    if (i === 2) return { id: null, email: "", unreachable: true };
    await new Promise((r) => setTimeout(r, 200 * (i + 1)));
  }
}
