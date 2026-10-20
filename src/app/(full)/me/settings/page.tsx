"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { PageHead, BottomSheet } from "@/components/Sheet";
import { clearLocalData } from "@/lib/signout";
import { useInstall } from "@/components/InstallApp";

type P = { email: string | null; username: string | null; theme: string | null; accent: string | null; daily_goal_minutes: number | null; show_on_leaderboard: boolean | null;
  reminder_on: boolean | null; kiki_tone: string | null; greetings_on: boolean | null; sound_on: boolean | null };
const TONES: [string, string, string][] = [["chill", "Chill", "Friendly and relaxed (default)"], ["focused", "Focused", "Short and straight to the point"], ["naija", "Naija flavour", "How far? Small pidgin warmth"]];
const ACCENTS: Record<string, [string, string]> = { green: ["Kiki Green", "#0F9E54"], ocean: ["Ocean", "#1E8EF0"], sunset: ["Sunset", "#D4600A"], grape: ["Grape", "#8B5CF6"], rose: ["Rose", "#EC4880"] };

// Settings (blueprint p.21). Every change saves straight to your profile.
export default function Settings() {
  const sb = createClient();
  const [uid, setUid] = useState("");
  const [p, setP] = useState<P | null>(null);
  const [sheet, setSheet] = useState<"" | "goal" | "tone">("");
  const app = useInstall();

  useEffect(() => {
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      const { data } = await sb.from("profiles").select("email,username,theme,accent,daily_goal_minutes,reminder_on,kiki_tone,greetings_on,sound_on,show_on_leaderboard").eq("id", user.id).maybeSingle();
      setP((data as P) ?? { email: user.email ?? null } as P);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function upd(patch: Partial<P>) {
    setP((x) => (x ? { ...x, ...patch } : x));
    await sb.from("profiles").update(patch).eq("id", uid);
  }
  async function signOut() {
    // Only this device: staying signed in elsewhere is the point. "Sign out of all devices" lives in Sign-in & security.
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
        <button key="r" className="w-full" onClick={() => upd({ reminder_on: !(p.reminder_on ?? true) })}><Row ic="bell" col="var(--gold-d)" label="Study reminder" toggle={p.reminder_on ?? true} /></button>,
        <button key="lb" className="w-full" onClick={() => upd({ show_on_leaderboard: !(p.show_on_leaderboard ?? true) })}><Row ic="trophy" col="var(--gold-d)" label="Show me on leaderboards" toggle={p.show_on_leaderboard ?? true} /></button>,
      ]}</Group>
      <p className="xs fa" style={{ marginTop: -8, padding: "0 4px" }}>Phone notifications are coming soon. Your choice is saved for when they arrive.</p>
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
      <p className="xs fa text-center">PassPal beta · Need your account deleted? Email the PassPal team.</p>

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
