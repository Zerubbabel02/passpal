import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { applyRemember, rememberFrom, REMEMBER_COOKIE, REMEMBER_DAYS } from "@/lib/remember";
import { readClaims } from "@/lib/supabase/claims";

// Runs on every page request: refreshes the login session and sends logged-out visitors to /login.
// (Next 16 renamed middleware.ts to proxy.ts, and the function must be called proxy.)
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const rememberRaw = request.cookies.get(REMEMBER_COOKIE)?.value;
  const remember = rememberFrom(rememberRaw);
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, applyRemember(options, remember)));
      },
    },
  });

  // getClaims verifies the session token (locally when the project uses asymmetric signing keys).
  // When the check can't get through, the page is let past: it asks again itself and shows "weak connection" if need be.
  const who = await readClaims(supabase);
  const signedIn = !!who.id;
  const path = request.nextUrl.pathname;
  const protectedPaths = ["/home", "/onboarding", "/practice", "/library", "/kiki", "/tutors", "/me", "/buddies", "/leaderboard", "/challenge"];

  if (!signedIn && !who.unreachable && protectedPaths.some((p) => path === p || path.startsWith(p + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (signedIn && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // Re-send the "Keep me signed in" choice from the server: iPhones delete cookies made by page scripts after
  // 7 days, which would silently switch it back on. Server-sent cookies keep their full lifetime.
  if (rememberRaw === "0" || rememberRaw === "1") {
    response.cookies.set(REMEMBER_COOKIE, rememberRaw, {
      path: "/", maxAge: REMEMBER_DAYS * 86400, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|favicon|manifest.json|robots.txt|sitemap.xml|sw.js|kiki/|offline|.*\\.(?:png|svg|jpg|jpeg|webp|ico|mjs|woff2)$).*)"],
};
