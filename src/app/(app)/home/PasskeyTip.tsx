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
    <div className="card hm-nt" style={{ ["--c" as string]: "var(--grape)" }}>
      <span className="ico-t" style={{ background: "var(--grape)", color: "#fff" }}><Icon name="fingerprint" size={19} /></span>
      <Link href="/me/security" onClick={hide} className="hm-nt-t">
        <span className="h3">Sign in with a tap next time</span>
        <span className="xs mu b7">Add a passkey: fingerprint or face</span>
      </Link>
      <button className="hm-x fa" onClick={hide} aria-label="Not now"><Icon name="close" size={15} sw={3} /></button>
    </div>
  );
}
