import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of use - PassPal", alternates: { canonical: "/terms" } };

const CONTACT = "hello@passpal.ng";

// Short, plain-language terms of use.
export default function Terms() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="h2" style={{ marginTop: 22, marginBottom: 6 }}>{children}</h2>;
  const P = ({ children }: { children: React.ReactNode }) => <p className="sm" style={{ lineHeight: 1.6, marginTop: 6 }}>{children}</p>;
  return (
    <main className="pgf" style={{ paddingBottom: 60 }}>
      <Link href="/" className="sm b9" style={{ color: "var(--p)" }}>← PassPal</Link>
      <h1 className="h1" style={{ marginTop: 14 }}>Terms of use</h1>
      <p className="xs mu b8" style={{ marginTop: 6 }}>Last updated 28 December 2026</p>
      <P>By using PassPal you agree to these terms. PassPal is in beta, so things may change or break; we&apos;ll do our best to keep your work safe.</P>

      <H>Studying with AI</H>
      <P>Kiki&apos;s quizzes, explanations and essay marks are made by AI. They are a study aid, not official grades, and they can be wrong. Always check important facts against your lecture notes and textbooks.</P>

      <H>What you upload</H>
      <P>Only upload notes and past questions you&apos;re allowed to share. You keep ownership of what you upload; you let PassPal store and process it to provide the app. My library is private: only you see it, plus any buddies you choose to share an item with.</P>

      <H>The School library and class reps</H>
      <P>Only class reps, their assistants and PassPal admins add to a School library, and only students of that school can see it. Class reps are approved by PassPal from the proof they send, for one session at a time, and can hide anything in their class at once.</P>
      <P>Lecturers and authors: if your material is in a School library and you want it taken down, email <a href={`mailto:${CONTACT}`} style={{ color: "var(--p)" }}>{CONTACT}</a> with the title and school, or ask the class rep. We take it down promptly.</P>

      <H>Be decent</H>
      <P>Don&apos;t upload anything offensive, illegal or someone else&apos;s private information, don&apos;t harass other students, and don&apos;t try to break or misuse the app. We may remove content or accounts that do.</P>

      <H>Tutors</H>
      <P>Tutors are students, not PassPal staff. You and a tutor talk in PassPal&apos;s chat. Sharing phone numbers or links there isn&apos;t allowed, and only sessions agreed in PassPal count towards ratings. PassPal doesn't take payments for sessions yet, so what you pay a tutor is between the two of you. Use good judgement when meeting anyone, and meet in a public place.</P>

      <H>PassPal Premium</H>
      <P>PassPal is free to use, with limits. Premium is a pass you buy once for 14, 30 or 120 days that raises those limits. It never renews by itself, so you won&apos;t be charged again unless you buy another one. You see the price and what you get before you pay.</P>
      <P>You pay on Paystack&apos;s page, and PassPal never sees your card details. Pay the exact price shown: if a different amount arrives, it is sent back to you, minus Paystack&apos;s fee, and Premium stays off. A pass belongs to one account and can&apos;t be sold, shared or moved.</P>
      <P>When a pass ends, Premium stays on for 48 more hours, then you go back to Free. Your chats, library, XP and streaks stay. If we ever change prices or limits, a pass you already paid for keeps what you bought until it ends. How and when we give money back is in our <Link href="/refunds" style={{ color: "var(--p)" }}>Refund policy</Link>.</P>

      <H>Your account</H>
      <P>Keep your email and devices secure. You can stop using PassPal at any time and ask us to delete your account.</P>

      <H>Contact</H>
      <P>Questions or problems? Email <a href={`mailto:${CONTACT}`} style={{ color: "var(--p)" }}>{CONTACT}</a>.</P>
      <p className="xs mu" style={{ marginTop: 26 }}><Link href="/privacy" style={{ color: "var(--p)" }}>Privacy policy</Link> · <Link href="/refunds" style={{ color: "var(--p)" }}>Refund policy</Link></p>
    </main>
  );
}
