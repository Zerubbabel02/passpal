import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy - PassPal", alternates: { canonical: "/privacy" } };

const CONTACT = "hello@passpal.ng";
const UPDATED = "25 December 2026";

// Plain-language privacy policy (needed for Google sign-in, and for students).
export default function Privacy() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="h2" style={{ marginTop: 22, marginBottom: 6 }}>{children}</h2>;
  const P = ({ children }: { children: React.ReactNode }) => <p className="sm" style={{ lineHeight: 1.6, marginTop: 6 }}>{children}</p>;
  return (
    <main className="pgf" style={{ paddingBottom: 60 }}>
      <Link href="/" className="sm b9" style={{ color: "var(--p)" }}>← PassPal</Link>
      <h1 className="h1" style={{ marginTop: 14 }}>Privacy policy</h1>
      <p className="xs mu b8" style={{ marginTop: 6 }}>Last updated {UPDATED}</p>
      <P>PassPal is a study app for university students. This page explains, in plain words, what we collect, why, and what you can do about it. We never sell your data.</P>

      <H>What we collect</H>
      <P><b>Your account:</b> your email address, and if you sign in with Google, your name and profile photo from Google. If you add a passkey, your device keeps the secret part; we only store a public key that can&apos;t be used to sign in on its own.</P>
      <P><b>Your profile:</b> the name, username, school, department, level, courses and photo you choose to add.</P>
      <P><b>Your studying:</b> notes, handouts and past questions you save or upload (including the original PDF or photo), quizzes and essay questions made for you, your answers and marks, chats with Kiki, study time, streaks and XP. If two people upload exactly the same file, it is stored once.</P>
      <P><b>Things you share:</b> items you share with your study buddies, tutor profiles, session requests, and study-buddy activity.</P>
      <P><b>If you apply to be a class rep:</b> the proof you send (for example a school ID card or appointment letter). Only PassPal admins can see it, to decide on your application.</P>
      <P><b>If you buy Premium:</b> the pass, the price, when and how you paid (card, transfer or USSD), the payment&apos;s reference number and when your Premium ends. We never see or keep your full card number or PIN. We also count how many Kiki messages, quizzes, challenges and essay questions you use, to apply the limits and check refund requests.</P>
      <P><b>Notifications (only if you turn them on):</b> the notification address your phone or browser gives us, so we can send you challenge invites, results, &quot;your buddy is online&quot; and streak reminders. When you open PassPal, buddies who want to know may get a &quot;you&apos;re online&quot; notification; you can switch that off in Settings.</P>

      <H>Why we use it</H>
      <P>Only to run PassPal: to sign you in, make quizzes and mark essays from your notes, track your progress, and let you connect with study buddies and tutors.</P>

      <H>Who can see it</H>
      <P><b>Only you:</b> your handouts, quizzes, answers, essays and chats.</P>
      <P><b>Your study buddies:</b> only the items from My library that you choose to share with them, plus your name, username, photo and streak.</P>
      <P><b>Other PassPal students:</b> your tutor profile if you become a tutor, your name and photo for tutors or students you book sessions with, your messages in a tutor chat (seen by the two of you, read-only after the session, and deleted 90 days later), any rating you give (with your first name), and, if you&apos;re a class rep, the items you add to your school&apos;s School library (with your first name). School library items can only be seen by students of that school.</P>

      <P><b>PassPal staff:</b> a tutor chat is read only if one of the two people reports it or reports a problem with the session.</P>

      <H>Services we use</H>
      <P><b>Supabase</b> stores your account and data on servers in London, UK. <b>Vercel</b> hosts the website. <b>Anthropic</b> (the maker of Claude) runs the AI: when you make a quiz, mark an essay, upload a file or chat with Kiki, that text or file is sent to Anthropic to produce the result. Anthropic does not use it to train its models. <b>Google</b> handles &quot;Continue with Google&quot; if you choose it. <b>Paystack</b> handles payments: it gets your email address and what you&apos;re paying for, and you enter your payment details on Paystack&apos;s own page. <b>Zoho ZeptoMail</b> sends our emails, such as sign-in links and receipts. Notifications travel through your phone or browser maker&apos;s push service (Google, Apple, Mozilla or Microsoft), encrypted so only your device can read them.</P>

      <H>Cookies and your device</H>
      <P>We use cookies only to keep you signed in, and to remember whether you chose &quot;Keep me signed in&quot;. PassPal also keeps a few things on your device: your library items (with their original files) for offline reading, your theme, an unfinished quiz, and your first name and email so the sign-in page can say &quot;Welcome back&quot; (only if you chose &quot;Keep me signed in&quot;). Signing out removes your saved items from the device. No advertising or tracking cookies.</P>

      <H>Your choices</H>
      <P>You can edit your profile at any time, delete handouts and past questions you uploaded, remove passkeys, turn notifications off, and sign out of all devices from Settings. To get a copy of your data or have your account and data deleted, email <a href={`mailto:${CONTACT}`} style={{ color: "var(--p)" }}>{CONTACT}</a> and we&apos;ll do it within 30 days.</P>

      <H>Keeping data safe</H>
      <P>Your data travels over encrypted connections, and the database only lets each student read their own private data. No system is perfect, so please don&apos;t upload anything you wouldn&apos;t want stored online.</P>

      <H>Age</H>
      <P>PassPal is for university students. If you are under 13, please don&apos;t use it.</P>

      <H>Changes and contact</H>
      <P>If this policy changes, we&apos;ll update the date above. Questions? Email <a href={`mailto:${CONTACT}`} style={{ color: "var(--p)" }}>{CONTACT}</a>.</P>
      <p className="xs mu" style={{ marginTop: 26 }}><Link href="/terms" style={{ color: "var(--p)" }}>Terms of use</Link> · <Link href="/refunds" style={{ color: "var(--p)" }}>Refund policy</Link></p>
    </main>
  );
}
