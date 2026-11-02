"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { PageHead, BottomSheet } from "@/components/Sheet";
import { clearLocalData } from "@/lib/signout";
import { useInstall } from "@/components/InstallApp";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/pushClient";
import { clearOffline, mb, offlineUsage } from "@/lib/offline";
import { SUPPORT_EMAIL } from "@/lib/library";
import { myRoles, roleName } from "@/lib/classRep";
import { levelLabel } from "@/lib/levels";

type P = { email: string | null; username: string | null; theme: string | null; accent: string | null; daily_goal_minutes: number | null; show_on_leaderboard: boolean | null;
  reminder_on: boolean | null; kiki_tone: string | null; greetings_on: boolean | null; sound_on: boolean | null;
  notify_challenges: boolean | null; notify_buddies: boolean | null; share_online: boolean | null };
const PUSH_LABEL: Record<PushState, string> = { on: "On", off: "Turn on", blocked: "Blocked", "needs-install": "Install the app first", unsupported: "Not on this browser" };
const TONES: [string, string, string][] = [["chill", "Chill", "Friendly and relaxed (default)"], ["focused", "Focused", "Short and straight to the point"], ["naija", "Naija flavour", "How far? Small pidgin warmth"]];
const ACCENTS: Record<string, [string, string]> = { green: ["Kiki Green", "#0F9E54"], ocean: ["Ocean", "#1E8EF0"], sunset: ["Sunset", "#D4600A"], grape: ["Grape", "#8B5CF6"], rose: ["Rose", "#EC4880"] };

// Settings (blueprint p.21). Every change saves straight to your profile.
export default function Settings() {
  const sb = createClient();
  const [uid, setUid] = useState("");
  const [p, setP] = useState<P | null>(null);
  const [sheet, setSheet] = useState<"" | "goal" | "tone" | "blocked">("");
  const app = useInstall();
  const [push, setPush] = useState<PushState | null>(null);
  const [pushMsg, setPushMsg] = useState("");
  const [usage, setUsage] = useState<{ count: number; bytes: number } | null>(null);
  const [admin, setAdmin] = useState(false);
  const [repLabel, setRepLabel] = useState("");

  useEffect(() => {
    pushState().then(setPush);
    offlineUsage().then(setUsage);
    sb.rpc("is_admin").then(({ data }) => setAdmin(!!data));
    sb.auth.getUser().then(({ data: { user } }) => user && myRoles(sb, user.id).then((r) => setRepLabel(r[0] ? `${roleName(r[0])} · ${levelLabel(r[0].level)}` : "")));
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      const { data } = await sb.from("profiles").select("email,username,theme,accent,daily_goal_minutes,reminder_on,kiki_tone,greetings_on,sound_on,show_on_leaderboard,notify_challenges,notify_buddies,share_online").eq("id", user.id).maybeSingle();
      setP((data as P) ?? { email: user.email ?? null } as P);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The "Phone notifications" row: turn on (the browser asks), turn off, or explain what's in the way.
  async function togglePush() {
    setPushMsg("");
    if (push === "on") { await disablePush(); setPush("off"); return; }
    if (push === "blocked") { setSheet("blocked"); return; }
    if (push === "needs-install") { app.install(); return; }
    if (push === "unsupported") { setPushMsg("This browser can't show notifications. Try Chrome, or install the app."); return; }
    const s = await enablePush();
    setPush(s);
    if (s === "blocked") setSheet("blocked");
    else if (s !== "on") setPushMsg("Notifications weren't turned on. Tap again to retry.");
  }
  async function testPush() {
    setPushMsg("Sending...");
    const res = await fetch("/api/push/test", { method: "POST" }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setPushMsg(res?.ok ? "Sent! It should pop up in a moment (close or hide PassPal to see it as a phone notification)." : d.error || "Couldn't send it. Check your connection.");
  }

  async function upd(patch: Partial<P>) {
    setP((x) => (x ? { ...x, ...patch } : x));
    await sb.from("profiles").update(patch).eq("id", uid);
  }
  // Frees the phone's space: everything saved for offline goes (your own items come back next time you're online).
  async function clearSaved() {
    await clearOffline();
    setUsage({ count: 0, bytes: 0 });
  }
  async function signOut() {
    // Only this device: staying signed in elsewhere is the point. "Sign out of all devices" lives in Sign-in & security.
    await disablePush(); // this phone stops getting this student's notifications
    await sb.auth.signOut({ scope: "local" });
    await clearLocalData();
    location.href = "/";
  }

  if (!p) return <main className="pgf"><PageHead title="Settings" back="/me" /><div className="shim" style={{ height: 300, borderRadius: 22 }} /></main>;
  const tone = TONES.find((t) => t[0] === (p.kiki_tone || "chill")) ?? TONES[0];
  const accent = ACCENTS[p.accent || "green"] ?? ACCENTS.green;

  const Row = ({ ic, col, label, value, href, onClick, toggle, danger }: { ic: string; col: string; label: string; value?: React.ReactNode; href?: string; onClick?: () => void; toggle?: boolean; danger?: boolean }) => {
    const inner = (
      <>
        <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: `color-mix(in srgb, ${col} 15%, var(--card))`, color: col, boxShadow: "none" }}><Icon name={ic} size={19} /></span>
        <span className="b8" style={{ flex: 1, color: danger ? "var(--tail)" : undefined }}>{label}</span>
        {toggle === undefined ? <>{value && <span className="xs mu b8" style={{ maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</span>}{(href || onClick) && <Icon name="chev" size={18} sw={3} className="fa" />}</>
          : <span className={`tog${toggle ? " on" : ""}`} role="switch" aria-checked={toggle} />}
      </>
    );
    return href ? <Link href={href} className="lrow">{inner}</Link> : onClick ? <button className="lrow" onClick={onClick}>{inner}</button> : <div className="lrow">{inner}</div>;
  };
  const Group = ({ title, children }: { title: string; children: React.ReactNode[] }) => (
    <div>
      <p className="xs mu b9" style={{ margin: "4px 4px 8px" }}>{title}</p>
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        {children.map((c, i) => <div key={i}>{i > 0 && <div className="sep" />}{c}</div>)}
      </div>
    </div>
  );

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Settings" back="/me" />
      <Group title="Look and feel">{[
        <Row key="t" ic={p.theme === "dark" ? "moon" : "sun"} col="var(--grape)" label="Theme" value={(p.theme || "auto").replace(/^./, (c) => c.toUpperCase())} href="/me/appearance" />,
        <Row key="a" ic="palette" col="var(--p)" label="Accent colour" value={<span className="flex items-center gap-2"><i style={{ width: 12, height: 12, borderRadius: 6, background: accent[1], display: "inline-block" }} />{accent[0]}</span>} href="/me/appearance" />,
        ...(app.installed ? [] : [<Row key="i" ic="phone" col="var(--p)" label="Install the PassPal app" value="Full screen" onClick={app.install} />]),
      ]}</Group>
      {app.sheet}
      <Group title="Study">{[
        <Row key="g" ic="target" col="var(--sky)" label="Daily goal" value={`${p.daily_goal_minutes ?? 20} min`} onClick={() => setSheet("goal")} />,
        <button key="lb" className="w-full" onClick={() => upd({ show_on_leaderboard: !(p.show_on_leaderboard ?? true) })}><Row ic="trophy" col="var(--gold-d)" label="Show me on leaderboards" toggle={p.show_on_leaderboard ?? true} /></button>,
        <Row key="sv" ic="book" col="var(--grape)" label="Saved for offline" value={usage ? (usage.count ? `${usage.count} item${usage.count === 1 ? "" : "s"} · ${mb(usage.bytes)}` : "Nothing yet") : "..."} />,
        ...(usage?.count ? [<Row key="cl" ic="trash" col="var(--tail)" label="Remove saved files" onClick={clearSaved} />] : []),
        <Row key="cr" ic="shield" col="var(--p)" label="Class rep" value={repLabel || "Apply or manage"} href="/me/class-rep" />,
        ...(admin ? [<Row key="ad" ic="gear" col="var(--tail)" label="Admin" value="Reps, requests, tutors" href="/admin" />] : []),
      ]}</Group>
      <Group title="Notifications">{[
        <Row key="pn" ic="bell" col="var(--p)" label="Phone notifications" value={push ? PUSH_LABEL[push] : "..."} onClick={togglePush} />,
        <button key="nc" className="w-full" onClick={() => upd({ notify_challenges: !(p.notify_challenges ?? true) })}><Row ic="bolt" col="var(--grape)" label="Challenges and results" toggle={p.notify_challenges ?? true} /></button>,
        <button key="nb" className="w-full" onClick={() => upd({ notify_buddies: !(p.notify_buddies ?? true) })}><Row ic="users" col="var(--sky)" label="When a buddy comes online" toggle={p.notify_buddies ?? true} /></button>,
        <button key="r" className="w-full" onClick={() => upd({ reminder_on: !(p.reminder_on ?? true) })}><Row ic="flag" col="var(--tail)" label="Streak reminder (7 pm)" toggle={p.reminder_on ?? true} /></button>,
        <button key="so" className="w-full" onClick={() => upd({ share_online: !(p.share_online ?? true) })}><Row ic="wifi" col="var(--ok)" label="Tell buddies when I'm online" toggle={p.share_online ?? true} /></button>,
        ...(push === "on" ? [<Row key="t" ic="send" col="var(--p)" label="Send me a test notification" onClick={testPush} />] : []),
      ]}</Group>
      {pushMsg && <p className="xs b8" style={{ marginTop: -8, padding: "0 4px", color: "var(--p)" }}>{pushMsg}</p>}
      <p className="xs fa" style={{ marginTop: -8, padding: "0 4px" }}>
        {push === "needs-install" ? "On iPhone, notifications work in the installed app: Share, then Add to Home Screen, then open PassPal from there."
          : "Live challenges ring like a call, with Accept and Decline. The streak reminder only comes on days you haven't studied."}
      </p>
      <Group title="Kiki">{[
        <Row key="k" ic="spark" col="var(--grape)" label="Kiki's tone" value={tone[1]} onClick={() => setSheet("tone")} />,
        <button key="gr" className="w-full" onClick={() => upd({ greetings_on: !(p.greetings_on ?? true) })}><Row ic="sun" col="var(--gold-d)" label="Daily greetings" toggle={p.greetings_on ?? true} /></button>,
        <button key="s" className="w-full" onClick={() => upd({ sound_on: !p.sound_on })}><Row ic="bolt" col="var(--sky)" label="Sound effects" toggle={!!p.sound_on} /></button>,
      ]}</Group>
      <Group title="Account">{[
        <Row key="e" ic="mail" col="var(--sky)" label="Email" value={p.email ?? ""} />,
        <Row key="u" ic="user" col="var(--p)" label="Username" value={p.username ? `@${p.username}` : "Set one"} href="/me/edit" />,
        <Row key="sec" ic="fingerprint" col="var(--grape)" label="Sign-in & security" value="Passkeys" href="/me/security" />,
        <Row key="o" ic="refresh" col="var(--grape)" label="Redo setup" href="/onboarding" />,
        <Row key="x" ic="logout" col="var(--tail)" label="Sign out" onClick={signOut} danger />,
      ]}</Group>
      <p className="xs fa text-center">PassPal beta · Need your account deleted, or something taken down? Email {SUPPORT_EMAIL}.</p>

      <BottomSheet open={sheet === "blocked"} onClose={() => setSheet("")}>
        <p className="h2" style={{ marginBottom: 8 }}>Notifications are blocked</p>
        <p className="sm mu b7" style={{ lineHeight: 1.5 }}>Only your phone or browser can unblock them:</p>
        <ul className="sm b7" style={{ margin: "10px 0 0", paddingLeft: 18, lineHeight: 1.6 }}>
          <li><b>Installed app (Android):</b> press and hold the PassPal icon, tap App info, then Notifications, and allow them.</li>
          <li><b>Chrome:</b> tap the icon left of the address, then Permissions (or Site settings), then Notifications: Allow.</li>
          <li><b>iPhone:</b> Settings, then Notifications, then PassPal: Allow.</li>
        </ul>
        <p className="xs mu" style={{ marginTop: 10 }}>Then come back here and tap Phone notifications again.</p>
        <button className="btn" style={{ marginTop: 16 }} onClick={() => { setSheet(""); pushState().then(setPush); }}>Got it</button>
      </BottomSheet>
      <BottomSheet open={sheet === "goal"} onClose={() => setSheet("")}>
        <p className="h2" style={{ marginBottom: 12 }}>Daily goal</p>
        <div className="flex flex-col gap-2">
          {[[5, "Casual"], [10, "Regular"], [20, "Serious"], [30, "Intense"], [40, "Exam mode"]].map(([m, l]) => (
            <button key={m} className="card flex items-center" style={{ padding: "14px 16px", borderColor: p.daily_goal_minutes === m ? "var(--p)" : undefined, background: p.daily_goal_minutes === m ? "var(--pt)" : undefined }}
              onClick={() => { upd({ daily_goal_minutes: m as number }); setSheet(""); }}>
              <span className="f fx" style={{ fontSize: 17, fontWeight: 600, flex: 1 }}>{l}</span><span className="xs mu b8">{m} min a day</span>
            </button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === "tone"} onClose={() => setSheet("")}>
        <p className="h2" style={{ marginBottom: 12 }}>Kiki&apos;s tone</p>
        <div className="flex flex-col gap-2">
          {TONES.map(([k, l, d]) => (
            <button key={k} className="card" style={{ padding: "12px 16px", borderColor: tone[0] === k ? "var(--grape)" : undefined, background: tone[0] === k ? "color-mix(in srgb, var(--grape) 12%, var(--card))" : undefined }}
              onClick={() => { upd({ kiki_tone: k }); setSheet(""); }}>
              <p className="f fx" style={{ fontSize: 17, fontWeight: 600 }}>{l}</p><p className="xs mu b7">{d}</p>
            </button>
          ))}
        </div>
      </BottomSheet>
    </main>
  );
}
