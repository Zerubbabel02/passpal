"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import PushBlocked from "@/components/PushBlocked";
import { useInstall } from "@/components/InstallApp";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/pushClient";
import { mb, offlineUsage } from "@/lib/offline";
import { clearLocalData } from "@/lib/signout";
import { passkeysHere, signInMethods } from "@/lib/authFlow";
import { formatMins } from "@/lib/goals";
import { ACCENT_NAMES, SETTINGS_GROUPS, TONES, groupHref } from "@/lib/settings";

type Props = { goal: number | null; rep: string; email: string; courses: string; buddies: number; alerts: number;
  lb: boolean; online: boolean; tone: string; greetings: boolean; sound: boolean; theme: string; accent: string;
  premium: string | null }; // null hides the Premium row (payments not open to this student yet)
type Need = { t: string; d: string; b: string; go?: () => void; href?: string };
const PUSH_SUM: Record<PushState, string> = { on: "On", off: "Off", blocked: "Blocked", "needs-install": "Install the app first", unsupported: "Not on this browser" };
const BTN = { width: "auto", height: 36, padding: "0 16px", fontSize: 14, flex: "none" } as const;

// The Profile tab under the badges (Smart List, 3 Nov 2026): Needs attention, My study, the eight settings groups,
// then Sign out on its own.
export default function MeSettings(p: Props) {
  const sb = createClient();
  const app = useInstall();
  const [push, setPush] = useState<PushState | null>(null);
  const [noPasskey, setNoPasskey] = useState(false);
  const [usage, setUsage] = useState<{ count: number; bytes: number } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    pushState().then(setPush);
    offlineUsage().then(setUsage);
    // Passkeys only work on passpal.ng, so other addresses never ask for one.
    if (passkeysHere()) (async () => {
      if (!(await signInMethods()).passkeys) return;
      const { data } = await sb.auth.passkey.list();
      setNoPasskey(Array.isArray(data) && data.length === 0);
    })().catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function turnOn() {
    setMsg("");
    if (push === "blocked") { setBlocked(true); return; }
    const s = await enablePush();
    setPush(s);
    if (s === "blocked") setBlocked(true);
    else if (s !== "on") setMsg("Notifications weren't turned on. Tap again to retry.");
  }
  async function signOut() {
    // Only this device: "Sign out of all devices" lives in Sign-in & security.
    await disablePush(); // this phone stops getting this student's notifications
    await sb.auth.signOut({ scope: "local" });
    await clearLocalData();
    location.href = "/";
  }

  const need = [
    (push === "off" || push === "blocked") && { t: "Notifications are off", d: "Get challenges and your streak reminder.", b: "Turn on", go: turnOn },
    noPasskey && { t: "No passkey yet", d: "Next time, sign in with your fingerprint.", b: "Add", href: "/me/security" },
    !app.installed && (app.ready || app.os === "ios") && { t: "PassPal isn't installed", d: "Open it full screen from your home screen.", b: "Install", go: app.install },
  ].filter(Boolean) as Need[];
  const sum: Record<string, string> = {
    study: `${formatMins(p.goal ?? 20)} a day${p.rep ? ` · ${p.rep}` : ""}`,
    notifications: push === "on" ? `On · ${p.alerts} of 3 alerts` : push ? PUSH_SUM[push] : "...",
    privacy: `Leaderboards ${p.lb ? "on" : "off"} · online ${p.online ? "shown" : "hidden"}`,
    kiki: `${(TONES.find((t) => t[0] === p.tone) ?? TONES[0])[1]} · greetings ${p.greetings ? "on" : "off"} · sounds ${p.sound ? "on" : "off"}`,
    look: `${p.theme.replace(/^./, (c) => c.toUpperCase())} · ${ACCENT_NAMES[p.accent] ?? ACCENT_NAMES.green}`,
    phone: `${app.installed ? "Installed" : "Not installed"} · ${usage ? (usage.count ? `${mb(usage.bytes)} offline` : "nothing offline") : "..."}`,
    account: p.email,
    help: "Help, privacy and terms, delete account",
  };

  return (
    <>
      {/* Waits for the notifications check, so "All set" never flashes before a real problem shows. */}
      {push !== null && (need.length ? (
        <>
          <div className="flex items-center justify-between" style={{ marginTop: 22 }}>
            <h2 className="h2">Needs attention</h2>
            <span className="xs b9" style={{ minWidth: 24, height: 24, padding: "0 8px", borderRadius: 99, display: "grid", placeItems: "center", background: "var(--gold)", color: "var(--ink-on-gold)" }}>{need.length}</span>
          </div>
          <div className="card" style={{ marginTop: 10, padding: 0, overflow: "hidden" }}>
            {need.map((n, i) => (
              <div key={n.t}>
                {i > 0 && <div className="sep" style={{ marginLeft: 14 }} />}
                <div className="lrow">
                  <span style={{ width: 10, height: 10, borderRadius: 5, flex: "none", margin: "0 4px", background: "var(--gold)", boxShadow: "0 0 0 4px color-mix(in srgb, var(--gold) 28%, transparent)" }} />
                  <span style={{ flex: 1, minWidth: 0 }}><span className="b8" style={{ display: "block" }}>{n.t}</span><span className="xs mu b7">{n.d}</span></span>
                  {n.href ? <Link href={n.href} className="btn sm2" style={BTN}>{n.b}</Link> : <button className="btn sm2" style={BTN} onClick={n.go}>{n.b}</button>}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="card flex items-center gap-3" style={{ marginTop: 22, padding: "12px 14px" }}>
          <span className="av" style={{ width: 38, height: 38, flex: "none", background: "var(--ok)", color: "#fff" }}><Icon name="check" size={19} sw={3} /></span>
          <span><span className="b8" style={{ display: "block" }}>All set</span><span className="xs mu b7">Nothing needs you right now.</span></span>
        </div>
      ))}
      {msg && <p className="xs b8" style={{ marginTop: 8, padding: "0 4px", color: "var(--p)" }}>{msg}</p>}

      <h2 className="h2" style={{ marginTop: 22 }}>My study</h2>
      <div className="card" style={{ marginTop: 10, padding: 0, overflow: "hidden" }}>
        <Row href="/me/courses" ic="book" col="var(--p)" label="My courses" value={p.courses} />
        <div className="sep" />
        <Row href="/buddies" ic="users" col="var(--grape)" label="Study buddies" value={p.buddies ? `${p.buddies} ${p.buddies === 1 ? "buddy" : "buddies"}` : "Find some"} />
        {p.premium !== null && <><div className="sep" /><Row href="/me/premium" ic="star" col="var(--gold-d)" label="PassPal Premium" value={p.premium} /></>}
      </div>

      <h2 id="settings" className="h2" style={{ marginTop: 22, scrollMarginTop: 16 }}>Settings</h2>
      <div className="card" style={{ marginTop: 10, padding: 0, overflow: "hidden" }}>
        {SETTINGS_GROUPS.map((g, i) => (
          <div key={g.key}>{i > 0 && <div className="sep" />}<Row href={groupHref(g.key)} ic={g.icon} col={g.col} label={g.title} sub={sum[g.key]} /></div>
        ))}
      </div>

      <button className="btn sec" style={{ marginTop: 22, color: "var(--tail)" }} onClick={signOut}><Icon name="logout" size={19} />Sign out</button>
      <p className="xs fa text-center" style={{ marginTop: 14 }}>PassPal beta</p>
      {app.sheet}
      <PushBlocked open={blocked} onClose={() => { setBlocked(false); pushState().then(setPush); }} />
    </>
  );
}

function Row({ href, ic, col, label, value, sub }: { href: string; ic: string; col: string; label: string; value?: string; sub?: string }) {
  return (
    <Link href={href} className="lrow">
      <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: `color-mix(in srgb, ${col} 15%, var(--card))`, color: col, boxShadow: "none" }}><Icon name={ic} size={19} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="b8" style={{ display: "block" }}>{label}</span>
        {sub && <span className="xs mu b7" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</span>}
      </span>
      {value && <span className="xs mu b8" style={{ flex: "none" }}>{value}</span>}
      <Icon name="chev" size={18} sw={3} className="fa" />
    </Link>
  );
}
