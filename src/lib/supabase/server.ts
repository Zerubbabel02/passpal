import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Supabase client for server pages and API routes. It acts as the signed-in student, so RLS applies.
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(list) {
        // Server components cannot set cookies; the proxy refreshes the session instead.
        try { list.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch {}
      },
    },
  });
}

// Checks the session token (locally when the project uses signing keys) and returns the user id and email.
export async function currentUser(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  return c?.sub ? { id: c.sub as string, email: (c.email as string | undefined) ?? "" } : null;
}
