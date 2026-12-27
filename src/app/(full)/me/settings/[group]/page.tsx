"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { PageHead, BottomSheet } from "@/components/Sheet";
import PushBlocked from "@/components/PushBlocked";
import { useInstall } from "@/components/InstallApp";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/pushClient";
import { clearOffline, mb, offlineUsage } from "@/lib/offline";
import { SUPPORT_EMAIL } from "@/lib/library";
import { myRoles, roleName } from "@/lib/classRep";
import { levelLabel } from "@/lib/levels";
import { formatMins } from "@/lib/goals";
import { PUSH_LABEL, SETTINGS_GROUPS, TONES } from "@/lib/settings";
import GoalPicker from "@/components/GoalPicker";

type P = { email: string | null; daily_goal_minutes: number | null; show_on_leaderboard: boolean | null; reminder_on: boolean | null; kiki_tone: string | null;
  greetings_on: boolean | null; sound_on: boolean | null; notify_challenges: boolean | null; notify_buddies: boolean | null; share_online: boolean | null };

// One settings group, opened from the Profile tab (blueprint p.21, split into groups on 3 Nov 2026). Look and feel is
// /me/appearance. Every change saves straight to your profile.
export default function SettingsGroup({ params }: { params: Promise<{ group: string }> }) {
  const { group } = use(params);
  const g = SETTINGS_GROUPS.find((x) => x.key === group && x.key !== "look");
  if (!g) redirect(group === "look" ? "/me/appearance" : "/me");
  const sb = createClient();
  const [uid, setUid] = useState("");
  const [p, setP] = useState<P | null>(null);
  const [sheet, setSheet] = useState<"" | "goal" | "tone" | "blocked" | "delete">("");
  const app = useInstall();
  const [push, setPush] = useState<PushState | null>(null);
  const [pushMsg, setPushMsg] = useState("");
  const [usage, setUsage] = useState<{ count: number; bytes: number } | null>(null);
  const [admin, setAdmin] = useState(false);
  const [waiting, setWaiting] = useState<number | null>(null); // things on the admin's Needs you page
  const [repLabel, setRepLabel] = useState("");

  useEffect(() => {
    if (new URLSearchParams(location.search).get("goal")) setSheet("goal");
    pushState().then(setPush);
    offlineUsage().then(setUsage);
    sb.rpc("is_admin").then(({ data }) => {
      setAdmin(!!data);
      if (data) fetch("/api/admin").then((r) => r.json()).then((j) => setWaiting(j.needs ?? null)).catch(() => {});
    });
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      myRoles(sb, user.id).then((r) => setRepLabel(r[0] ? `${roleName(r[0])} · ${levelLabel(r[0].level)}` : ""));
      const { data } = await sb.from("profiles").select("email,daily_goal_minutes,reminder_on,kiki_tone,greetings_on,sound_on,show_on_leaderboard,notify_challenges,notify_buddies,share_online").eq("id", user.id).maybeSingle();
      setP((data as P) ?? ({ email: user.email ?? null } as P));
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

  if (!p) return <main className="pgf"><PageHead title={g.title} back="/me" /><div className="shim" style={{ height: 240, borderRadius: 22 }} /></main>;
  const tone = TONES.find((t) => t[0] === (p.kiki_tone || "chill")) ?? TONES[0];

  const Row = ({ label, sub, value, href, onClick, toggle, danger }: { label: string; sub?: string; value?: string; href?: string; onClick?: () => void; toggle?: boolean; danger?: boolean }) => {
    const inner = (
      <>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="b8" style={{ display: "block", color: danger ? "var(--tail)" : undefined }}>{label}</span>
          {sub && <span className="xs mu b7" style={{ display: "block" }}>{sub}</span>}
        </span>
        {toggle === undefined ? <>{value && <span className="xs mu b8" style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</span>}{(href || onClick) && <Icon name="chev" size={18} sw={3} className="fa" />}</>
          : <span className={`tog${toggle ? " on" : ""}`} role="switch" aria-checked={toggle} />}
      </>
    );
    if (href?.startsWith("mailto:")) return <a href={href} className="lrow">{inner}</a>;
    return href ? <Link href={href} className="lrow">{inner}</Link> : onClick ? <button className="lrow" onClick={onClick}>{inner}</button> : <div className="lrow">{inner}</div>;
  };
  const Tog = ({ label, on, flip }: { label: string; on: boolean; flip: () => void }) => <button className="w-full" onClick={flip}><Row label={label} toggle={on} /></button>;

  const rows: Record<string, React.ReactNode[]> = {
    study: [
      <Row key="g" label="Daily goal" value={formatMins(p.daily_goal_minutes ?? 20)} onClick={() => setSheet("goal")} />,
      <Row key="cr" label="Class rep" value={repLabel || "Apply or manage"} href="/me/class-rep" />,
      ...(admin ? [<Row key="ny" label="Needs you" value={waiting === null ? "" : waiting ? `${waiting} waiting` : "Nothing"} href="/admin/needs" />, <Row key="ad" label="Admin" value="Reps, requests, tutors" href="/admin" />] : []),
    ],
    notifications: [
      <Row key="pn" label="Phone notifications" value={push ? PUSH_LABEL[push] : "..."} onClick={togglePush} />,
      <Tog key="nc" label="Challenges and results" on={p.notify_challenges ?? true} flip={() => upd({ notify_challenges: !(p.notify_challenges ?? true) })} />,
      <Tog key="nb" label="A buddy comes online" on={p.notify_buddies ?? true} flip={() => upd({ notify_buddies: !(p.notify_buddies ?? true) })} />,
      <Tog key="r" label="Streak reminder at 7 pm" on={p.reminder_on ?? true} flip={() => upd({ reminder_on: !(p.reminder_on ?? true) })} />,
      ...(push === "on" ? [<Row key="t" label="Send me a test notification" onClick={testPush} />] : []),
    ],
    privacy: [
      <Tog key="lb" label="Show me on leaderboards" on={p.show_on_leaderboard ?? true} flip={() => upd({ show_on_leaderboard: !(p.show_on_leaderboard ?? true) })} />,
      <Tog key="so" label="Tell buddies when I'm online" on={p.share_online ?? true} flip={() => upd({ share_online: !(p.share_online ?? true) })} />,
    ],
    kiki: [
      <Row key="k" label="Kiki's tone" value={tone[1]} onClick={() => setSheet("tone")} />,
      <Tog key="gr" label="Daily greetings" on={p.greetings_on ?? true} flip={() => upd({ greetings_on: !(p.greetings_on ?? true) })} />,
      <Tog key="s" label="Sound effects" on={!!p.sound_on} flip={() => upd({ sound_on: !p.sound_on })} />,
    ],
    phone: [
      ...(app.installed ? [] : [<Row key="i" label="Install the PassPal app" value="Full screen" onClick={app.install} />]),
      <Row key="sv" label="Offline files" value={usage ? (usage.count ? `${usage.count} item${usage.count === 1 ? "" : "s"} · ${mb(usage.bytes)}` : "Nothing saved") : "..."} />,
      ...(usage?.count ? [<Row key="cl" label="Remove saved files" onClick={clearSaved} danger />] : []),
    ],
    account: [
      <Row key="e" label="Email" value={p.email ?? ""} />,
      <Row key="sec" label="Sign-in & security" value="Passkeys" href="/me/security" />,
    ],
    help: [
      <Row key="h" label="Help and feedback" sub={SUPPORT_EMAIL} href={`mailto:${SUPPORT_EMAIL}?subject=PassPal%20help`} />,
      <Row key="pv" label="Privacy policy" href="/privacy" />,
      <Row key="tm" label="Terms of use" href="/terms" />,
      <Row key="rf" label="Refund policy" href="/refunds" />,
      <Row key="d" label="Delete my account" onClick={() => setSheet("delete")} danger />,
    ],
  };

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title={g.title} back="/me" />
      <p className="sm mu b7" style={{ marginTop: -10, padding: "0 4px" }}>{g.about}</p>
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        {rows[g.key].map((c, i) => <div key={i}>{i > 0 && <div className="sep" style={{ marginLeft: 14 }} />}{c}</div>)}
      </div>
      {pushMsg && <p className="xs b8" style={{ marginTop: -8, padding: "0 4px", color: "var(--p)" }}>{pushMsg}</p>}
      {g.key === "notifications" && push === "needs-install" && <p className="xs fa" style={{ marginTop: -8, padding: "0 4px" }}>On iPhone, notifications work in the installed app: Share, then Add to Home Screen, then open PassPal from there.</p>}
      {app.sheet}

      <PushBlocked open={sheet === "blocked"} onClose={() => { setSheet(""); pushState().then(setPush); }} />
      <BottomSheet open={sheet === "goal"} onClose={() => setSheet("")}>
        <p className="h2" style={{ marginBottom: 12 }}>Daily goal</p>
        <GoalPicker value={p.daily_goal_minutes} onPick={(m) => { upd({ daily_goal_minutes: m }); setSheet(""); }} />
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
      <BottomSheet open={sheet === "delete"} onClose={() => setSheet("")}>
        <p className="h2" style={{ marginBottom: 8 }}>Delete my account</p>
        <p className="sm mu b7" style={{ lineHeight: 1.5 }}>For now, the PassPal team deletes accounts by hand. Email {SUPPORT_EMAIL} from {p.email ?? "your account's email"} and ask for your account to be deleted.</p>
        <a className="btn" style={{ marginTop: 16 }} href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20PassPal%20account`}>Email support</a>
        <button className="btn sec" style={{ marginTop: 12 }} onClick={() => setSheet("")}>Cancel</button>
      </BottomSheet>
    </main>
  );
}
