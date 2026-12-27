"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Kiki } from "@/components/Kiki";
import { Flame, GoogleG, Icon } from "@/components/Icon";
import { forgetLastStudent, lastStudent, type LastStudent } from "@/lib/signout";
import { getRemember, setRemember } from "@/lib/remember";
import { homeFor, passkeyMessage, passkeysHere, signInMethods } from "@/lib/authFlow";
import { signInWithPasskeyHere } from "@/lib/passkey";
import { emailTypo } from "@/lib/emailTypo";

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
  const [asked, setAsked] = useState(false); // whether we know yet which buttons to show
  const [pkHere, setPkHere] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [last, setLast] = useState<LastStudent | null>(null);
  const [typo, setTypo] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [wait, setWait] = useState(0);
  const [again, setAgain] = useState(false);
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
    // "Get started" on the welcome screen opens this page as "Create your account". Otherwise, if this phone
    // remembers who used PassPal here, greet them and fill in their email.
    const fresh = qs.get("new") === "1";
    setIsNew(fresh);
    const l = fresh ? null : lastStudent();
    setLast(l);
    if (l?.email) setEmail(l.email);
    const err = qs.get("error");
    if (err) setMsg(err === "auth" ? "That sign-in link has expired or was already used. Ask for a new one." : "Sign-in was cancelled or didn't finish. Please try again.");
    const here = passkeysHere();
    setPkHere(here);
    signInMethods().then(async (m) => {
      setMethods(m); setAsked(true);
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

  function notMe() {
    forgetLastStudent();
    setLast(null);
    setEmail("");
  }

  function keepChoice(on: boolean) {
    setKeep(on);
    setRemember(on);
  }

  // "Send it again" unlocks after 60 seconds: the sign-in service sends one email a minute per address.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // Sends the sign-in email. Returns a message for the student if it failed, or "" if it went.
  async function deliver(addr: string) {
    const { error } = await createClient().auth.signInWithOtp({
      email: addr,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    if (!error) { setWait(60); return ""; }
    return /rate|seconds/i.test(error.message) ? "Too many emails just now. Wait a minute, then try again." : error.message;
  }

  async function sendTo(addr: string) {
    setRemember(keep);
    setTypo(null);
    setSt("sending"); setMsg(""); setNote("");
    const err = await deliver(addr);
    if (err) { setSt("idle"); setMsg(err); } else setSt("sent");
  }

  // A likely slip ("@gmail.con") is offered as a fix first; the student can still send to what they typed.
  function send(e: React.FormEvent) {
    e.preventDefault();
    const fix = emailTypo(email);
    if (fix) { setTypo(fix); return; }
    sendTo(email.trim());
  }

  async function resend() {
    setAgain(true); setMsg(""); setNote(""); setCode("");
    const err = await deliver(email.trim());
    setAgain(false);
    if (err) setMsg(err); else setNote("Sent again. Use the newest email: the older one won't work any more.");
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
  const title = sent ? "Check your email" : last ? `Welcome back, ${last.name}!` : isNew ? "Create your account" : "Sign in to PassPal";
  return (
    <main className="lg">
      <div className="lg-in">
      <div className="lg-hero">
        <div className="lg-kiki bob"><Kiki mood={sent ? "cheer" : last ? "wave" : "happy"} size={180} /></div>
        {!sent && <Moments />}
      </div>
      <h1 className="h1 lg-title">{title}</h1>
      {sent ? (
        <p className="mu lg-sub">We sent a link to <b className="fx">{email}</b>. Tap it, or type the code from the email below.</p>
      ) : last ? (
        <div className="lg-me">
          <Avatar url={last.avatar} name={last.name} size={30} />
          <span className="sm b8 fx" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{last.email || last.name}</span>
          <button type="button" className="sm b9" style={{ color: "var(--p)", flex: "none", padding: "6px 2px" }} onClick={notMe}>Not you?</button>
        </div>
      ) : (
        <p className="mu lg-sub">{isNew ? "It's free, and there's no password to remember." : "No password to remember."}</p>
      )}

      {!sent ? (
        <div className="w-full flex flex-col lg-list">
          {/* Its place is kept from the start, so the email box doesn't jump down when it appears. */}
          {!asked && <div className="shim" style={{ height: 54, marginBottom: 5, borderRadius: 18 }} aria-hidden />}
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
          {(!asked || methods.google || showPasskey) && (
            <div className="flex items-center gap-3" style={{ margin: "4px 0" }}>
              <div style={{ flex: 1, height: 2, background: "var(--cb)" }} /><span className="xs mu b8">or use your email</span><div style={{ flex: 1, height: 2, background: "var(--cb)" }} />
            </div>
          )}
          <form onSubmit={send} className="flex flex-col gap-3">
            <input className="inp" type="email" required autoComplete="username webauthn" inputMode="email" placeholder="you@example.com"
              value={email} onChange={(e) => { setEmail(e.target.value); setTypo(null); }} aria-label="Email address" />
            {typo ? (
              <div className="card flex flex-col gap-3" style={{ padding: 14 }} role="alert">
                <p className="sm b8 fx" style={{ textAlign: "center", overflowWrap: "anywhere" }}>Did you mean <b style={{ color: "var(--p)" }}>{typo}</b>?</p>
                <button type="button" className="btn" onClick={() => { setEmail(typo); sendTo(typo); }}>Yes, send it there</button>
                <button type="button" className="btn sec" style={{ color: "var(--text)" }} onClick={() => sendTo(email.trim())}>No, my email is right</button>
              </div>
            ) : (
              <button className="btn" disabled={busy || !email.includes("@")}>{st === "sending" ? "Sending..." : "Email me a sign-in link"}</button>
            )}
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
        <form onSubmit={verify} className="w-full flex flex-col lg-list">
          <input className="inp f" style={{ textAlign: "center", fontSize: 24, letterSpacing: 8 }} inputMode="numeric" autoComplete="one-time-code"
            maxLength={10} placeholder="12345678" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Sign-in code" />
          {msg && <p className="xs b8" style={{ color: "var(--tail)" }}>{msg}</p>}
          {note && <p className="xs b8" style={{ color: "var(--p)", textAlign: "center" }}>{note}</p>}
          <button className="btn" disabled={code.length < 6 || st === "checking"}>{st === "checking" ? "Checking..." : "Continue"}</button>
          <p className="xs mu" style={{ textAlign: "center", lineHeight: 1.5 }}>
            Can&apos;t find it? Look in <b>Junk</b> or <b>Spam</b>: iCloud, Yahoo and Outlook often put it there. It comes from noreply@passpal.ng.
          </p>
          <button type="button" className="sm b9" style={{ color: wait > 0 || again ? "var(--muted)" : "var(--p)", padding: "6px 2px", alignSelf: "center" }}
            disabled={wait > 0 || again} onClick={resend}>
            {again ? "Sending..." : wait > 0 ? `Send it again in ${wait}s` : "Send it again"}
          </button>
          <button type="button" className="btn sec" onClick={() => { setSt("idle"); setCode(""); setMsg(""); setNote(""); }}>Use a different email</button>
        </form>
      )}
      </div>
    </main>
  );
}

// Kiki's speech bubble: four moments from the app, one after another, every 3 seconds.
const MOMENTS: { icon: React.ReactNode; t: string; s: string; bg: string }[] = [
  { icon: <Icon name="check" size={18} sw={3} />, t: "Correct! +4 XP", s: "CS 324 quiz", bg: "var(--p)" },
  { icon: <Flame size={22} />, t: "12-day streak", s: "Keep it going", bg: "color-mix(in srgb, #FF9F1C 24%, var(--card))" },
  { icon: <Icon name="bolt" size={18} sw={2.6} />, t: "Ada challenged you", s: "Quiz race, live", bg: "var(--grape)" },
  { icon: <Icon name="trophy" size={18} />, t: "#1 in your class", s: "This week", bg: "var(--gold-d)" },
];
function Moments() {
  const [k, setK] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return;
    const t = setInterval(() => setK((x) => (x + 1) % MOMENTS.length), 3000);
    return () => clearInterval(t);
  }, []);
  const m = MOMENTS[k];
  return (
    <div className="card lg-bub" aria-hidden>
      <div key={k} className="flex items-center gap-2 fadein">
        <span className="ico-t" style={{ width: 34, height: 34, borderRadius: 11, background: m.bg, color: m.bg === "var(--p)" ? "var(--onp)" : "var(--onc)" }}>{m.icon}</span>
        <span style={{ minWidth: 0 }}>
          <span className="f" style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.15 }}>{m.t}</span>
          <span className="xs mu b8">{m.s}</span>
        </span>
      </div>
    </div>
  );
}
