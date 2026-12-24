import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of use - PassPal" };

const CONTACT = "musazerubbabel@gmail.com";

// Short, plain-language terms of use.
export default function Terms() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="h2" style={{ marginTop: 22, marginBottom: 6 }}>{children}</h2>;
  const P = ({ children }: { children: React.ReactNode }) => <p className="sm" style={{ lineHeight: 1.6, marginTop: 6 }}>{children}</p>;
  return (
    <main className="pgf" style={{ paddingBottom: 60 }}>
      <Link href="/" className="sm b9" style={{ color: "var(--p)" }}>← PassPal</Link>
      <h1 className="h1" style={{ marginTop: 14 }}>Terms of use</h1>
      <p className="xs mu b8" style={{ marginTop: 6 }}>Last updated 21 October 2026</p>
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
      <P>Tutors are students, not PassPal staff. You and a tutor talk in PassPal&apos;s chat. Sharing phone numbers or links there isn&apos;t allowed, and only sessions agreed in PassPal count towards ratings. Payment in PassPal is coming soon. Use good judgement when meeting anyone, and meet in a public place.</P>

      <H>Your account</H>
      <P>Keep your email and devices secure. You can stop using PassPal at any time and ask us to delete your account.</P>

      <H>Contact</H>
      <P>Questions or problems? Email <a href={`mailto:${CONTACT}`} style={{ color: "var(--p)" }}>{CONTACT}</a>.</P>
      <p className="xs mu" style={{ marginTop: 26 }}><Link href="/privacy" style={{ color: "var(--p)" }}>Privacy policy</Link> · <Link href="/refunds" style={{ color: "var(--p)" }}>Refund policy</Link></p>
    </main>
  );
}
