import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import { applyRemember, getRemember } from "@/lib/remember";

// Who is signed in, read from this phone's saved session, with no trip to the server. It only tells a page whose
// data to ask for: the database still checks the session token on every request.
export async function localUser(sb: ReturnType<typeof createClient>) {
  const { data: { session } } = await sb.auth.getSession();
  return session?.user ?? null;
}

// Supabase client for code that runs in the browser ("use client" pages).
// Cookies are handled here (not left to the library) so "Keep me signed in" can be honoured.
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    // Tag each sign-in attempt (Google, email link) with its own id in the return link, so starting one
    // doesn't break another that's still pending. /auth/callback passes the id back.
    auth: { experimental: { appendPkceFlowIdToRedirects: true } },
    cookies: {
      // Pages are also pre-rendered on the server, where there is no `document`; there's nothing to read there.
      getAll() {
        if (typeof document === "undefined") return [];
        return parseCookieHeader(document.cookie).map(({ name, value }) => ({ name, value: value ?? "" }));
      },
      setAll(list) {
        if (typeof document === "undefined") return;
        const remember = getRemember();
        const secure = location.protocol === "https:";
        for (const { name, value, options } of list) {
          document.cookie = serializeCookieHeader(name, value, { ...applyRemember(options, remember), ...(secure ? { secure: true } : {}) });
        }
      },
    },
  });
}
