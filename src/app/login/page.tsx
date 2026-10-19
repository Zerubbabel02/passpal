"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Kiki } from "@/components/Kiki";

// Email sign-in: a magic link, or the code from the same email.
// The code (8 digits on this project) matters for the installed app: on iPhones a link opens in Safari, not the app.
export default function Login() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [st, setSt] = useState<"idle" | "sending" | "sent" | "checking">("idle");
  const [msg, setMsg] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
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
    const { data: p } = await sb.from("profiles").select("department").eq("id", data.user.id).maybeSingle();
    location.href = p?.department ? "/home" : "/onboarding";
  }

  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(!!new URLSearchParams(location.search).get("error")); }, []);
  const sent = st === "sent" || st === "checking";
  return (
    <main className="pgf flex flex-col items-center" style={{ justifyContent: "center" }}>
      <Kiki mood={sent ? "cheer" : "happy"} size={150} />
      <h1 className="h1" style={{ marginTop: 12, textAlign: "center" }}>{sent ? "Check your email" : "Sign in to PassPal"}</h1>
      <p className="mu" style={{ margin: "6px 0 22px", textAlign: "center", maxWidth: 320 }}>
        {sent ? <>We sent a link to <b className="fx">{email}</b>. Tap it, or type the code from the email below.</> : "No password to remember. We'll email you a sign-in link."}
      </p>
      {!sent ? (
        <form onSubmit={send} className="w-full flex flex-col gap-3">
          <input className="inp" type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          {(msg || bad) && <p className="xs" style={{ color: "var(--tail)" }}>{msg || "That sign-in link has expired. Ask for a new one."}</p>}
          <button className="btn" disabled={st === "sending" || !email.includes("@")}>{st === "sending" ? "Sending..." : "Email me a sign-in link"}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="w-full flex flex-col gap-3">
          <input className="inp f" style={{ textAlign: "center", fontSize: 24, letterSpacing: 8 }} inputMode="numeric" autoComplete="one-time-code"
            maxLength={10} placeholder="12345678" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          {msg && <p className="xs" style={{ color: "var(--tail)" }}>{msg}</p>}
          <button className="btn" disabled={code.length < 6 || st === "checking"}>{st === "checking" ? "Checking..." : "Continue"}</button>
          <button type="button" className="btn sec" onClick={() => { setSt("idle"); setCode(""); setMsg(""); }}>Use a different email</button>
        </form>
      )}
    </main>
  );
}
