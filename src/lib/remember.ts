// "Keep me signed in on this device".
// Supabase always saves its login cookies for 400 days. When a student switches this off we give them a
// short, rolling lifetime instead: every token refresh (about hourly while PassPal is in use) renews it,
// so after roughly 2 hours without using PassPal the cookies expire and they're signed out. (Plain
// "until the browser closes" cookies aren't enough: phones keep those after the app is swiped away.)
// The choice lives in a small "pp-remember" cookie ("0" = don't remember) that the browser, the proxy and
// the login callback all read. No cookie means "remember", which is the default.

export const REMEMBER_COOKIE = "pp-remember";
export const REMEMBER_DAYS = 400;
export const OFF_LIFETIME_SECONDS = 2 * 3600;
const AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

type Opts = { maxAge?: number; expires?: Date; [k: string]: unknown };

// Gives auth cookies the short lifetime when the device shouldn't be remembered.
// Deleting a cookie (maxAge 0) is left alone so sign-out still works.
export function applyRemember<T extends Opts | undefined>(options: T, remember: boolean): T {
  if (remember || !options) return options;
  if (options.maxAge === 0) return options;
  const { expires: _e, ...rest } = options;
  return { ...rest, maxAge: OFF_LIFETIME_SECONDS } as T;
}

export const rememberFrom = (value: string | undefined | null) => value !== "0";

// Browser side: read and change the choice.
export function getRemember() {
  if (typeof document === "undefined") return true;
  const m = document.cookie.match(/(?:^|;\s*)pp-remember=([^;]*)/);
  return rememberFrom(m?.[1]);
}

export function setRemember(on: boolean) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${REMEMBER_COOKIE}=${on ? "1" : "0"}; Path=/; Max-Age=${REMEMBER_DAYS * 86400}; SameSite=Lax${secure}`;
}

// Re-saves the current login cookies with the new lifetime right away. Their values don't change, so this
// works offline and can't fail halfway (unlike asking the server for a fresh session).
export function reapplyAuthCookieLifetime(on: boolean) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const life = on ? REMEMBER_DAYS * 86400 : OFF_LIFETIME_SECONDS;
  for (const part of document.cookie.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const name = part.slice(0, eq);
    if (!AUTH_COOKIE.test(name)) continue;
    document.cookie = `${name}=${part.slice(eq + 1)}; Path=/; Max-Age=${life}; SameSite=Lax${secure}`;
  }
}
