"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { passkeysHere, signInMethods } from "@/lib/authFlow";

// A one-time nudge on Home: "Sign in with your fingerprint next time". Hidden once dismissed or once a passkey exists.
export default function PasskeyTip() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem("pp-pk-tip")) return; } catch {}
    if (!passkeysHere()) return;
    (async () => {
      const m = await signInMethods();
      if (!m.passkeys) return;
      const { data } = await createClient().auth.passkey.list();
      if (Array.isArray(data) && data.length === 0) setShow(true);
    })();
  }, []);
  if (!show) return null;
  const hide = () => { try { localStorage.setItem("pp-pk-tip", "1"); } catch {} setShow(false); };
  return (
    <div className="card flex items-center gap-3 pop" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--grape) 45%, var(--cb))" }}>
      <div className="ico-t" style={{ background: "var(--grape)", color: "#fff" }}><Icon name="fingerprint" size={22} /></div>
      <Link href="/me/security" onClick={hide} style={{ flex: 1 }}>
        <p className="h3" style={{ fontSize: 15.5 }}>Sign in with a tap next time</p>
        <p className="xs mu">Add a passkey: your fingerprint or face, no email needed.</p>
      </Link>
      <button className="fa" onClick={hide} aria-label="Not now"><Icon name="close" size={20} sw={2.8} /></button>
    </div>
  );
}
