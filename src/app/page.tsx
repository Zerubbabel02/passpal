import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, currentUser } from "@/lib/supabase/server";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { InstallLink } from "@/components/InstallApp";

const FEATURES: [string, string, string][] = [
  ["target", "Quizzes made from your own notes", "var(--p)"],
  ["pencil", "Essay answers marked by Kiki", "var(--grape)"],
  ["users", "Study buddies, streaks and challenges", "var(--sky)"],
];

// Welcome screen (blueprint p.10). Signed-in students go straight to Home.
// Phones: one column with the buttons at the bottom. Tablets and computers: Kiki on the left, the pitch on the right.
export default async function Welcome() {
  const supabase = await createClient();
  if (await currentUser(supabase)) redirect("/home");
  return (
    <main className="flex flex-col items-center md:justify-center" style={{ minHeight: "100dvh", padding: "calc(env(safe-area-inset-top,0px) + 24px) 20px 32px",
      background: "linear-gradient(180deg, color-mix(in srgb, var(--p) 16%, var(--bg)) 0%, color-mix(in srgb, var(--sky) 12%, var(--bg)) 60%, var(--bg) 100%)" }}>
      <div className="narrow flex flex-col items-center flex-1 md:flex-none md:max-w-[980px] md:grid md:grid-cols-2 md:items-center md:gap-14">
        <div className="flex flex-col items-center">
          <h1 className="h1 md:hidden" style={{ fontSize: 34, marginTop: 36 }}>PassPal</h1>
          <div className="bob" style={{ marginTop: 40 }}><Kiki mood="wave" size={250} /></div>
          <div className="card text-center pop" style={{ marginTop: 14, padding: "14px 20px", maxWidth: 300 }}>
            <p className="f" style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.2 }}>Hi, I&apos;m Kiki. Ready to pass your exams?</p>
          </div>
        </div>
        <div className="w-full flex flex-col gap-3 mt-auto md:mt-0" style={{ paddingTop: 32 }}>
          <div className="hidden md:block" style={{ marginBottom: 14 }}>
            <h1 className="h1" style={{ fontSize: 54 }}>PassPal</h1>
            <p className="mu" style={{ fontSize: 18, fontWeight: 700, marginTop: 10, lineHeight: 1.45 }}>
              Study smarter and pass your exams, with past questions, tutors and a parrot who believes in you.
            </p>
            <div className="flex flex-col gap-3" style={{ marginTop: 22 }}>
              {FEATURES.map(([ic, t, col]) => (
                <div key={t} className="flex items-center gap-3">
                  <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: col, color: "#fff" }}><Icon name={ic} size={19} /></span>
                  <span className="b8">{t}</span>
                </div>
              ))}
            </div>
          </div>
          <Link href="/login" className="btn">Get started</Link>
          <Link href="/login" className="btn sec">I already have an account</Link>
          <InstallLink />
        </div>
      </div>
    </main>
  );
}
