/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { KikiFace } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { InstallLink } from "@/components/InstallApp";
import WelcomeSlides from "@/components/WelcomeSlides";

// The front page for visitors who aren't signed in: what PassPal is, the 85-second film, the main features on
// real screens (only the owner's and test accounts, never other students), and the way in. The two buttons sit in
// the first screen on phones, so students coming from an invite link lose nothing.
const FILM_ID = "1WH2v14c3eiBZ0h3uJePeyZ8hpge-XNG2";
const CONTACT = "musazerubbabel@gmail.com";

const ROWS = [
  {
    eyebrow: "School library",
    title: "Your class’s material, trusted and in one place",
    text: "Each class gets a School library run by its verified class rep, with this session’s handouts and verified past questions. Keep your own handouts in My library, read them offline and share them with friends.",
    pics: [{ src: "/landing/school-library.jpg", alt: "School library: handouts for CS 324, CS 325 and CS 326, each verified by the class rep", w: 720, h: 788, card: true }],
  },
  {
    eyebrow: "Kiki, your AI tutor",
    title: "Reads anything you upload, and teaches from it",
    text: "PDFs, Word, PowerPoint, Excel, even photos of handwritten notes and diagrams. Kiki explains them in plain language, turns them into quizzes and marks your essays.",
    pics: [
      { src: "/landing/kiki-files.jpg", alt: "Kiki with five files attached: a PDF, a Word file, PowerPoint slides, an Excel sheet and a photo of notes", w: 720, h: 1561 },
      { src: "/landing/kiki-reply.jpg", alt: "Kiki explaining finite automata from the attached files", w: 720, h: 1561 },
    ],
  },
  {
    eyebrow: "Tutors",
    title: "Still stuck? Find a verified tutor for your course",
    text: "Pick a tutor for your course and tell them what you need help with. You agree the time and price in PassPal's chat, then meet in person or online.",
    pics: [{ src: "/landing/tutor-chat.jpg", alt: "A chat with a tutor in PassPal, with a session offer showing the date, time and price", w: 720, h: 1560 }],
  },
  {
    eyebrow: "Home and quiz battles",
    title: "Habits that keep you studying",
    text: "Track your daily goal, your streak and how ready you are for each course. Challenge friends to quiz battles and climb weekly leaderboards.",
    pics: [
      { src: "/landing/course-ready.jpg", alt: "A course page showing 70% ready, with topics to work on", w: 720, h: 1561 },
      { src: "/landing/battle-won.jpg", alt: "A quiz battle won 20 to 14", w: 720, h: 1561 },
    ],
  },
];

const WHY = [
  { icon: "book", title: "Made for your class", text: "Every class has its own library of handouts and past questions, verified by its class rep." },
  { icon: "phone", title: "Works on any phone", text: "Installs like an app, opens saved handouts offline and goes easy on your data." },
  { icon: "users", title: "Better with friends", text: "Study buddies, quiz challenges and leaderboards keep your whole class going." },
];

function Buttons() {
  return (
    <div className="ld-ctas">
      <Link href="/login?new=1" className="btn">Get started</Link>
      <Link href="/login" className="btn sec">I already have an account</Link>
    </div>
  );
}

export default function Landing() {
  return (
    <main className="ld">
      <header className="ld-hero">
        <div className="ld-wrap ld-hero-in">
          <div>
            <div className="ld-brand"><KikiFace size={40} />PassPal</div>
            <h1 className="ld-title">Study smarter.<br /><span>Pass your exams.</span></h1>
            <p className="ld-lede">The AI study partner for Nigeria’s 2 million+ university students: your class’s handouts and past questions, an AI tutor that teaches from them, and verified tutors when you’re stuck.</p>
            <Buttons />
            <div className="ld-inst"><InstallLink /></div>
          </div>
          <div className="ld-hero-art">
            {/* The four welcome slides from the old front page, playing on the phone's screen. */}
            <div className="ld-phone">
              <div className="ld-phone-top"><KikiFace size={26} />PassPal</div>
              <WelcomeSlides />
            </div>
            <img className="ld-kiki" src="/kiki/happy.svg" alt="" width={120} height={120} />
          </div>
        </div>
      </header>

      <section className="ld-sec ld-problem">
        <div className="ld-wrap ld-problem-in">
          <div>
            <p className="ld-big">2M+</p>
            <p className="b8 mu" style={{ marginTop: 6 }}>university students in Nigeria</p>
          </div>
          <div>
            <h2 className="ld-h2">Most depend on scattered handouts from unreliable sources, and many only get them when exams are close.</h2>
            <p className="ld-p">PassPal is here to change that.</p>
          </div>
        </div>
      </section>

      <section className="ld-sec" id="film">
        <div className="ld-wrap">
          <p className="ld-eyebrow">The film</p>
          <h2 className="ld-h2">See PassPal in 85 seconds</h2>
          <div className="ld-film">
            <iframe src={`https://drive.google.com/file/d/${FILM_ID}/preview`} title="PassPal in 85 seconds" allow="autoplay; fullscreen" loading="lazy" />
          </div>
          <a className="ld-film-link" href={`https://drive.google.com/file/d/${FILM_ID}/view?usp=sharing`} target="_blank" rel="noopener noreferrer">Open the film on Google Drive</a>
        </div>
      </section>

      <section className="ld-sec" style={{ paddingTop: 0 }}>
        <div className="ld-wrap ld-rows">
          {ROWS.map((r) => (
            <div className="ld-row" key={r.eyebrow}>
              <div>
                <p className="ld-eyebrow">{r.eyebrow}</p>
                <h2 className="ld-h2">{r.title}</h2>
                <p className="ld-p">{r.text}</p>
              </div>
              <div className="ld-pics">
                {r.pics.map((p) => (
                  <img key={p.src} className={`ld-shot${"card" in p && p.card ? " card-shot" : ""}`} src={p.src} alt={p.alt} width={p.w} height={p.h} loading="lazy" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="ld-sec ld-problem">
        <div className="ld-wrap">
          <p className="ld-eyebrow">Built for Nigerian universities</p>
          <h2 className="ld-h2">Your whole semester, in one app</h2>
          <div className="ld-cards">
            {WHY.map((w) => (
              <div className="card ld-card" key={w.title}>
                <div className="ld-ic"><Icon name={w.icon} size={24} /></div>
                <h3>{w.title}</h3>
                <p>{w.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="ld-final">
        <div className="ld-wrap">
          <div className="flex justify-center"><KikiFace size={64} /></div>
          <h2 className="ld-h2" style={{ marginTop: 14 }}>Free for students. Start in a minute.</h2>
          <Buttons />
        </div>
      </section>

      <footer className="ld-foot">
        <div className="ld-wrap ld-foot-in">
          <span>For universities, partners and investors: <a href={`mailto:${CONTACT}`}>{CONTACT}</a></span>
          <span><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · <Link href="/refunds">Refunds</Link> · © 2026 PassPal</span>
        </div>
      </footer>
    </main>
  );
}
