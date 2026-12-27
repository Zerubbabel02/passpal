import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { applyRemember, rememberFrom, REMEMBER_COOKIE } from "@/lib/remember";
import { readClaims } from "@/lib/supabase/claims";

// Supabase client for server pages and API routes. It acts as the signed-in student, so RLS applies.
export async function createClient() {
  const cookieStore = await cookies();
  const remember = rememberFrom(cookieStore.get(REMEMBER_COOKIE)?.value);
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(list) {
        // Server components cannot set cookies; the proxy refreshes the session instead.
        try { list.forEach(({ name, value, options }) => cookieStore.set(name, value, applyRemember(options, remember))); } catch {}
      },
    },
  });
}

// Checks the session token (locally when the project uses signing keys) and returns the user id and email, or null when
// nobody is signed in. If the sign-in service can't be reached it throws, so a page shows "weak connection" with a
// Try again button instead of sending a signed-in student to the login screen.
export async function currentUser(supabase: Awaited<ReturnType<typeof createClient>>) {
  const c = await readClaims(supabase);
  if (c.unreachable) throw new Error("The sign-in service can't be reached.");
  return c.id ? { id: c.id, email: c.email } : null;
}
