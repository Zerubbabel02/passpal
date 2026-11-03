"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { PageHead } from "@/components/Sheet";
import { Kiki } from "@/components/Kiki";
import { getRemember, reapplyAuthCookieLifetime, setRemember } from "@/lib/remember";
import { PASSKEY_HOST, passkeyAddMessage, passkeysHere, signInMethods } from "@/lib/authFlow";
import { clearLocalData, forgetLastStudent } from "@/lib/signout";
import { disablePush } from "@/lib/pushClient";
import { forgetCredential, registerPasskeyHere } from "@/lib/passkey";
import { timeAgo } from "@/lib/library";

type Pk = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };

// A friendly default name for a new passkey, from the device it was made on.
function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android phone";
  if (/Mac/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows computer";
  return "This device";
}

// Sign-in & security: keep me signed in, passkeys, and sign out everywhere.
export default function Security() {
  const sb = createClient();
  const [keep, setKeep] = useState(true);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [here, setHere] = useState(false);
  const [list, setList] = useState<Pk[] | null>(null);
  const [busy, setBusy] = useState<null | "add" | "remove" | "all">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  async function load() {
    const { data } = await sb.auth.passkey.list();
    setList((data as Pk[] | null) ?? []);
  }
  useEffect(() => {
    setKeep(getRemember());
    setHere(passkeysHere());
    signInMethods().then((m) => { setEnabled(m.passkeys); if (m.passkeys) load(); else setList([]); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleKeep() {
    const on = !keep;
    setKeep(on);
    setRemember(on);
    // Re-save the login cookies straight away with the new lifetime (works offline too).
    reapplyAuthCookieLifetime(on);
    // A shared phone shouldn't greet the next person with this student's name and email.
    if (!on) forgetLastStudent();
    setMsg({ ok: true, text: on ? "This device will keep you signed in." : "You'll be signed out after 2 hours without using PassPal." });
  }

  async function add() {
    setBusy("add"); setMsg(null);
    const { id: newId, error } = await registerPasskeyHere(sb);
    if (error || !newId) {
      setBusy(null);
      const t = passkeyAddMessage(error ?? new Error("unknown"));
      setMsg(t ? { ok: false, text: t } : null);
      return;
    }
    await sb.auth.passkey.update({ passkeyId: newId, friendlyName: deviceName() });
    await load();
    setBusy(null);
    setMsg({ ok: true, text: "Passkey added. Next time, tap \"Sign in with a passkey\"." });
  }

  async function remove(p: Pk) {
    setBusy("remove");
    const { error } = await sb.auth.passkey.delete({ passkeyId: p.id });
    // If that was this phone's passkey, stop asking for it by id at sign-in (it re-learns on the next use).
    if (!error) forgetCredential();
    await load();
    setBusy(null);
    setMsg(error ? { ok: false, text: "Couldn't remove that passkey." } : { ok: true, text: "Passkey removed." });
  }

  async function signOutEverywhere() {
    setBusy("all"); setMsg(null);
    // Other devices first. If that fails this device stays signed in, so "try again" really retries.
    const { error } = await sb.auth.signOut({ scope: "others" });
    if (error) {
      setBusy(null);
      setMsg({ ok: false, text: "Couldn't reach PassPal to sign out your other devices. Check your connection and try again." });
      return;
    }
    // No more notifications on any device until the student turns them on again after signing in.
    await disablePush({ everywhere: true });
    await sb.auth.signOut({ scope: "local" });
    await clearLocalData();
    forgetLastStudent();
    location.href = "/";
  }

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Sign-in & security" back="/me/settings/account" />

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <button className="lrow" onClick={toggleKeep} role="switch" aria-checked={keep}>
          <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: "color-mix(in srgb, var(--p) 15%, var(--card))", color: "var(--p)", boxShadow: "none" }}><Icon name="phone" size={19} /></span>
          <span style={{ flex: 1 }}><span className="b8" style={{ display: "block" }}>Keep me signed in on this device</span><span className="xs mu">Off on a shared phone or computer: signed out after 2 hours away.</span></span>
          <span className={`tog${keep ? " on" : ""}`} />
        </button>
      </div>

      <div>
        <p className="h3" style={{ marginBottom: 4 }}>Passkeys</p>
        <p className="xs mu" style={{ marginBottom: 10 }}>Sign in with your fingerprint, face or phone lock instead of waiting for an email. Nothing to remember, and nothing anyone can steal.</p>
        {enabled === null ? (
          <div className="shim" style={{ height: 64, borderRadius: 18 }} />
        ) : !enabled ? (
          <p className="sm mu">Passkeys aren&apos;t available right now. Check your connection and reopen this page.</p>
        ) : !here ? (
          <p className="sm mu">Open PassPal at <a className="fx" style={{ fontWeight: 700, textDecoration: "underline" }} href={`https://${PASSKEY_HOST}/me/security`}>{PASSKEY_HOST}</a> to add or use passkeys.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {list === null && <div className="shim" style={{ height: 64, borderRadius: 18 }} />}
            {list?.length === 0 && (
              <div className="card flat flex items-center gap-3" style={{ padding: 12 }}>
                <Kiki mood="remind" size={56} />
                <p className="sm b8" style={{ flex: 1 }}>No passkeys yet. Add one to sign in with a tap next time.</p>
              </div>
            )}
            {list?.map((p) => (
              <div key={p.id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderBottomWidth: 3 }}>
                <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: "color-mix(in srgb, var(--grape) 15%, var(--card))", color: "var(--grape)", boxShadow: "none" }}><Icon name="fingerprint" size={19} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="b8">{p.friendly_name || "Passkey"}</p>
                  <p className="xs mu">Added {timeAgo(p.created_at)}{p.last_used_at ? ` · used ${timeAgo(p.last_used_at)}` : ""}</p>
                </div>
                <button className="xs b8" style={{ color: "var(--tail)" }} disabled={!!busy} onClick={() => remove(p)}>Remove</button>
              </div>
            ))}
            <button className="btn" disabled={!!busy || list === null} onClick={add}><Icon name="fingerprint" size={20} />{busy === "add" ? "Follow your phone's prompt..." : "Add a passkey on this device"}</button>
          </div>
        )}
      </div>

      {msg && <p className="xs b8" style={{ color: msg.ok ? "var(--p)" : "var(--tail)" }}>{msg.text}</p>}

      <div style={{ marginTop: 6 }}>
        {confirmAll ? (
          <div className="card flat flex flex-col gap-2" style={{ padding: 14, borderColor: "var(--tail)" }}>
            <p className="sm b8">Sign out of PassPal on every phone and computer, including this one?</p>
            <div className="flex gap-2"><button className="btn sec sm2" onClick={() => setConfirmAll(false)}>Cancel</button><button className="btn tail sm2" disabled={busy === "all"} onClick={signOutEverywhere}>{busy === "all" ? "Signing out..." : "Sign out everywhere"}</button></div>
          </div>
        ) : (
          <button className="btn sec" style={{ color: "var(--tail)" }} onClick={() => setConfirmAll(true)}><Icon name="logout" size={19} />Sign out of all devices</button>
        )}
        <p className="xs fa" style={{ marginTop: 8 }}>Use this if you lost a phone or signed in somewhere you shouldn&apos;t have.</p>
      </div>
    </main>
  );
}
