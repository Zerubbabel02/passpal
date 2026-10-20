// "Install PassPal" helpers. Chrome and Edge on Android/computers fire `beforeinstallprompt` when the site
// can be installed; the inline script in layout.tsx catches it early and keeps it on window.__ppBip so a
// button can show Chrome's real install box later. iPhones never fire it: they need Share > Add to Home Screen.
export type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __ppBip?: BIP | null } }

export type OS = "ios" | "android" | "other";
export const INSTALL_EVENT = "pp-install";

// True when PassPal is running as the installed app (its own window, no browser bar).
export function isInstalled() {
  if (typeof window === "undefined") return true;
  return matchMedia("(display-mode: fullscreen), (display-mode: standalone), (display-mode: minimal-ui)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function osOf(): OS {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /android/i.test(ua) ? "android" : "other";
}

// Shows the browser's own install box. Returns "help" when there isn't one (show the steps instead).
export async function promptInstall(): Promise<"accepted" | "dismissed" | "help"> {
  const e = window.__ppBip;
  if (!e) return "help";
  window.__ppBip = null; // each prompt can only be used once
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    return outcome;
  } catch {
    return "help";
  } finally {
    dispatchEvent(new Event(INSTALL_EVENT));
  }
}
