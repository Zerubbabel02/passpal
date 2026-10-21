import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, currentUser } from "@/lib/supabase/server";
import { KikiFace } from "@/components/Kiki";
import { InstallLink } from "@/components/InstallApp";
import WelcomeSlides from "@/components/WelcomeSlides";

// Welcome screen. Signed-in students go straight to Home.
// Phones: the logo, four slides that move by themselves, and the two buttons fixed at the bottom. It always
// fits one screen exactly (no scrolling); the slides take whatever space is left.
// Tablets and computers: the slides in a card on the left, the pitch and the buttons on the right.
export default async function Welcome() {
  const supabase = await createClient();
  if (await currentUser(supabase)) redirect("/home");
  return (
    <main className="wl">
      <div className="wl-in">
        <div className="wl-show">
          <div className="wl-brand"><KikiFace size={34} />PassPal</div>
          <WelcomeSlides />
        </div>
        <div className="wl-side">
          <div className="wl-pitch">
            <div className="flex items-center gap-3"><KikiFace size={58} /><h1 className="h1" style={{ fontSize: 54 }}>PassPal</h1></div>
            <p className="mu" style={{ fontSize: 18, fontWeight: 700, marginTop: 14, lineHeight: 1.45, maxWidth: 420 }}>
              Study smarter and pass your exams, with quizzes from your notes, past questions, study buddies and a parrot who believes in you.
            </p>
          </div>
          <Link href="/login?new=1" className="btn">Get started</Link>
          <Link href="/login" className="btn sec">I already have an account</Link>
          <div className="wl-inst"><InstallLink /></div>
        </div>
      </div>
    </main>
  );
}
