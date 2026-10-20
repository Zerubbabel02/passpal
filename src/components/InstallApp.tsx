"use client";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { BottomSheet } from "@/components/Sheet";
import { INSTALL_EVENT, isInstalled, osOf, promptInstall, type OS } from "@/lib/install";

// installed: already running as the app. ready: the browser's install box is available. os: which steps to show.
export function useInstall() {
  const [s, setS] = useState<{ installed: boolean; ready: boolean; os: OS }>({ installed: true, ready: false, os: "other" });
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const read = () => setS({ installed: isInstalled(), ready: !!window.__ppBip, os: osOf() });
    read();
    addEventListener(INSTALL_EVENT, read);
    return () => removeEventListener(INSTALL_EVENT, read);
  }, []);
  const install = useCallback(async () => {
    if ((await promptInstall()) === "help") setHelp(true);
  }, []);
  const sheet = <InstallHelp open={help} os={s.os} onClose={() => setHelp(false)} />;
  return { ...s, install, sheet };
}

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <div className="flex gap-3" style={{ alignItems: "flex-start" }}>
    <span className="f" style={{ flex: "none", width: 28, height: 28, borderRadius: 14, background: "var(--pt)", color: "var(--pd)", display: "grid", placeItems: "center", fontWeight: 700 }}>{n}</span>
    <p className="b7" style={{ paddingTop: 3 }}>{children}</p>
  </div>
);

// Step-by-step help for phones whose browser has no install box (iPhones, or Chrome when it isn't offering one).
export function InstallHelp({ open, os, onClose }: { open: boolean; os: OS; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose}>
      <p className="h2" style={{ marginBottom: 4 }}>Install PassPal</p>
      <p className="xs mu b7" style={{ marginBottom: 16 }}>You get a PassPal icon on your home screen that opens full screen, with no browser bar.</p>
      <div className="flex flex-col gap-3">
        {os === "ios" ? <>
          <Step n={1}>Open this page in Safari, then tap the <b>Share</b> button (the square with an arrow).</Step>
          <Step n={2}>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</Step>
          <Step n={3}>Open PassPal from your home screen and sign in there once. iPhones keep the app separate from Safari.</Step>
        </> : os === "android" ? <>
          <Step n={1}>Tap Chrome&apos;s menu <b>⋮</b> at the top right.</Step>
          <Step n={2}>Tap <b>Install app</b> (it may say <b>Add to Home screen</b>, then pick <b>Install</b>).</Step>
          <Step n={3}>Choose <b>Install</b>, not <b>Create shortcut</b>. A shortcut keeps the Chrome badge and the browser bar.</Step>
          <p className="xs mu b7">If the menu says <b>Open in app</b>, PassPal is already installed: open it from your home screen or app drawer.</p>
        </> : <>
          <Step n={1}>In Chrome or Edge, click the install icon at the right end of the address bar.</Step>
          <Step n={2}>Or open the browser menu and choose <b>Install PassPal</b>.</Step>
        </>}
      </div>
      <button className="btn" style={{ marginTop: 20, width: "100%" }} onClick={onClose}>Got it</button>
    </BottomSheet>
  );
}

// A small nudge on Home. Only shows when installing is actually possible here, and never again once dismissed.
export function InstallTip() {
  const { installed, ready, os, install, sheet } = useInstall();
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(!!localStorage.getItem("pp-install-tip")); } catch { setHidden(false); } }, []);
  if (hidden || installed || !(ready || os === "ios")) return sheet;
  const hide = () => { try { localStorage.setItem("pp-install-tip", "1"); } catch {} setHidden(true); };
  return (
    <>
      <div className="card flex items-center gap-3 pop" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))" }}>
        <div className="ico-t" style={{ background: "var(--p)", color: "#fff" }}><Icon name="phone" size={22} /></div>
        <button onClick={install} style={{ flex: 1, textAlign: "left" }}>
          <p className="h3" style={{ fontSize: 15.5 }}>Get the PassPal app</p>
          <p className="xs mu">Its own icon, full screen, one tap to open. Free, no app store.</p>
        </button>
        <button className="fa" onClick={hide} aria-label="Not now"><Icon name="close" size={20} sw={2.8} /></button>
      </div>
      {sheet}
    </>
  );
}

// "Install the app" link for the welcome screen (on iPhones it's best to install before signing in).
export function InstallLink() {
  const { installed, ready, os, install, sheet } = useInstall();
  if (installed || !(ready || os === "ios")) return sheet;
  return (
    <>
      <button className="b8 flex items-center justify-center gap-2" style={{ color: "var(--p)", padding: 8, margin: "0 auto" }} onClick={install}>
        <Icon name="phone" size={18} /> Install the PassPal app
      </button>
      {sheet}
    </>
  );
}
