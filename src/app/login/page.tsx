"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Kiki } from "@/components/Kiki";
import { GoogleG, Icon } from "@/components/Icon";
import { getRemember, setRemember } from "@/lib/remember";
import { homeFor, passkeyMessage, passkeysHere, signInMethods } from "@/lib/authFlow";
import { signInWithPasskeyHere } from "@/lib/passkey";

// Sign in four ways: Google, a passkey (fingerprint / Face ID), or email (a link, or the code from the same
// email). The code matters for the installed app: on iPhones a link opens in Safari, not the app.
// "Keep me signed in on this device" is on by default.
export default function Login() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [st, setSt] = useState<"idle" | "sending" | "sent" | "checking" | "google" | "passkey">("idle");
  const [msg, setMsg] = useState("");
  const [keep, setKeep] = useState(true);
  const [methods, setMethods] = useState({ google: false, passkeys: false });
  const [pkHere, setPkHere] = useState(false);
  const conditional = useRef<AbortController | null>(null);
  const autofillOk = useRef(false);

  // Passkey autofill: if this phone has a PassPal passkey, it's offered right in the email box.
  // Only one passkey request may run at a time, so the "Sign in with a passkey" button stops this first.
  async function startConditional() {
    if (!autofillOk.current) return;
    conditional.current?.abort();
    const ac = new AbortController();
    conditional.current = ac;
    const sb = createClient();
    const { userId, error } = await signInWithPasskeyHere(sb, { conditional: true, signal: ac.signal });
    if (ac.signal.aborted) return;
    if (userId) { location.href = await homeFor(sb, userId); return; }
    // The server's challenge lasts 5 minutes; if it ran out, quietly start again. Other problems are shown.
    if (error && /challenge_expired/i.test(`${(error as { code?: string }).code ?? ""} ${(error as Error).message ?? ""}`)) { startConditional(); return; }
    const t = passkeyMessage(error);
    if (t) setMsg(t);
  }

  useEffect(() => {
    setKeep(getRemember());
    const qs = new URLSearchParams(location.search);
    const err = qs.get("error");
    if (err) setMsg(err === "auth" ? "That sign-in link has expired or was already used. Ask for a new one." : "Sign-in was cancelled or didn't finish. Please try again.");
    const here = passkeysHere();
    setPkHere(here);
    signInMethods().then(async (m) => {
      setMethods(m);
      if (!m.passkeys || !here || !PublicKeyCredential.isConditionalMediationAvailable) return;
      autofillOk.current = await PublicKeyCredential.isConditionalMediationAvailable().catch(() => false);
      startConditional().catch(() => {});
    });
    // Pressing Back on Google's page can restore this page from the browser's memory with the buttons still
    // "busy": reset them so the student can try again.
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setSt((x) => (x === "sent" || x === "checking" ? "sent" : "idle"));
      startConditional().catch(() => {});
    };
    addEventListener("pageshow", onShow);
    return () => { removeEventListener("pageshow", onShow); autofillOk.current = false; conditional.current?.abort(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function keepChoice(on: boolean) {
    setKeep(on);
    setRemember(on);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setRemember(keep);
    setSt("sending"); setMsg("");
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    if (error) {
      setSt("idle");
      setMsg(/rate|seconds/i.test(error.message) ? "Too many emails just now. Wait a minute, then try again." : error.message);
    } else setSt("sent");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setSt("checking"); setMsg("");
    const sb = createClient();
    const { data, error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    if (error || !data.user) { setSt("sent"); setMsg("That code didn't work. Check it, or use the link in the email."); return; }
    location.href = await homeFor(sb, data.user.id);
  }

  async function google() {
    setRemember(keep);
    setSt("google"); setMsg("");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) { setSt("idle"); setMsg("Google sign-in isn't available right now. Use your email instead."); }
  }

  async function passkey() {
    setRemember(keep);
    setSt("passkey"); setMsg("");
    conditional.current?.abort();
    conditional.current = null;
    const sb = createClient();
    const { userId, error } = await signInWithPasskeyHere(sb);
    if (!userId) {
      setSt("idle");
      setMsg(passkeyMessage(error));
      startConditional().catch(() => {});
      return;
    }
    location.href = await homeFor(sb, userId);
  }

  const sent = st === "sent" || st === "checking";
  const busy = st !== "idle" && st !== "sent";
  const showPasskey = methods.passkeys && pkHere;
  return (
    <main className="pgf slim flex flex-col items-center" style={{ justifyContent: "center" }}>
      <Kiki mood={sent ? "cheer" : "happy"} size={sent ? 150 : 128} />
      <h1 className="h1" style={{ marginTop: 10, textAlign: "center" }}>{sent ? "Check your email" : "Sign in to PassPal"}</h1>
      <p className="mu" style={{ margin: "6px 0 20px", textAlign: "center", maxWidth: 320 }}>
        {sent ? <>We sent a link to <b className="fx">{email}</b>. Tap it, or type the code from the email below.</> : "No password to remember."}
      </p>

      {!sent ? (
        <div className="w-full flex flex-col gap-3">
          {methods.google && (
            <button className="btn sec" style={{ color: "var(--text)" }} disabled={busy} onClick={google}>
              <GoogleG />{st === "google" ? "Opening Google..." : "Continue with Google"}
            </button>
          )}
          {showPasskey && (
            <button className="btn sec" style={{ color: "var(--text)" }} disabled={busy} onClick={passkey}>
              <Icon name="fingerprint" size={21} style={{ color: "var(--p)" }} />{st === "passkey" ? "Waiting for your passkey..." : "Sign in with a passkey"}
            </button>
          )}
          {(methods.google || showPasskey) && (
            <div className="flex items-center gap-3" style={{ margin: "4px 0" }}>
              <div style={{ flex: 1, height: 2, background: "var(--cb)" }} /><span className="xs mu b8">or use your email</span><div style={{ flex: 1, height: 2, background: "var(--cb)" }} />
            </div>
          )}
          <form onSubmit={send} className="flex flex-col gap-3">
            <input className="inp" type="email" required autoComplete="username webauthn" inputMode="email" placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email address" />
            <button className="btn" disabled={busy || !email.includes("@")}>{st === "sending" ? "Sending..." : "Email me a sign-in link"}</button>
          </form>
          <button type="button" className="flex items-center gap-3" style={{ padding: "4px 2px", textAlign: "left" }} onClick={() => keepChoice(!keep)} role="switch" aria-checked={keep}>
            <span className={`tog${keep ? " on" : ""}`} />
            <span>
              <span className="sm b8 fx" style={{ display: "block" }}>Keep me signed in on this device</span>
              <span className="xs mu">Off on a shared phone: you&apos;re signed out after 2 hours away.</span>
            </span>
          </button>
          {msg && <p className="xs b8" style={{ color: "var(--tail)", textAlign: "center" }}>{msg}</p>}
          <p className="xs mu" style={{ textAlign: "center", marginTop: 4 }}>
            By continuing you agree to our <a href="/terms" style={{ color: "var(--p)" }}>Terms</a> and <a href="/privacy" style={{ color: "var(--p)" }}>Privacy policy</a>.
          </p>
        </div>
      ) : (
        <form onSubmit={verify} className="w-full flex flex-col gap-3">
          <input className="inp f" style={{ textAlign: "center", fontSize: 24, letterSpacing: 8 }} inputMode="numeric" autoComplete="one-time-code"
            maxLength={10} placeholder="12345678" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Sign-in code" />
          {msg && <p className="xs b8" style={{ color: "var(--tail)" }}>{msg}</p>}
          <button className="btn" disabled={code.length < 6 || st === "checking"}>{st === "checking" ? "Checking..." : "Continue"}</button>
          <button type="button" className="btn sec" onClick={() => { setSt("idle"); setCode(""); setMsg(""); }}>Use a different email</button>
        </form>
      )}
    </main>
  );
}
