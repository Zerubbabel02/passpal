import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, currentUser } from "@/lib/supabase/server";
import { Kiki } from "@/components/Kiki";
import { InstallLink } from "@/components/InstallApp";

// Welcome screen (blueprint p.10). Signed-in students go straight to Home.
export default async function Welcome() {
  const supabase = await createClient();
  if (await currentUser(supabase)) redirect("/home");
  return (
    <main className="flex flex-col items-center" style={{ minHeight: "100dvh", padding: "calc(env(safe-area-inset-top,0px) + 24px) 20px 32px",
      background: "linear-gradient(180deg, color-mix(in srgb, var(--p) 16%, var(--bg)) 0%, color-mix(in srgb, var(--sky) 12%, var(--bg)) 60%, var(--bg) 100%)" }}>
      <h1 className="h1" style={{ fontSize: 34, marginTop: 36 }}>PassPal</h1>
      <div className="bob" style={{ marginTop: 40 }}><Kiki mood="wave" size={250} /></div>
      <div className="card text-center pop" style={{ marginTop: 14, padding: "14px 20px", maxWidth: 300 }}>
        <p className="f" style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.2 }}>Hi, I&apos;m Kiki. Ready to pass your exams?</p>
      </div>
      <div className="w-full flex flex-col gap-3" style={{ marginTop: "auto", paddingTop: 32 }}>
        <Link href="/login" className="btn">Get started</Link>
        <Link href="/login" className="btn sec">I already have an account</Link>
        <InstallLink />
      </div>
    </main>
  );
}
