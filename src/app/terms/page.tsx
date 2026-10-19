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
      <p className="xs mu b8" style={{ marginTop: 6 }}>Last updated 20 October 2026</p>
      <P>By using PassPal you agree to these terms. PassPal is in beta, so things may change or break; we&apos;ll do our best to keep your work safe.</P>

      <H>Studying with AI</H>
      <P>Kiki&apos;s quizzes, explanations and essay marks are made by AI. They are a study aid, not official grades, and they can be wrong. Always check important facts against your lecture notes and textbooks.</P>

      <H>What you upload</H>
      <P>Only upload notes and past questions you&apos;re allowed to share. You keep ownership of what you upload; you let PassPal store and process it to provide the app. Shared past questions can be seen by other students.</P>

      <H>Be decent</H>
      <P>Don&apos;t upload anything offensive, illegal or someone else&apos;s private information, don&apos;t harass other students, and don&apos;t try to break or misuse the app. We may remove content or accounts that do.</P>

      <H>Tutors</H>
      <P>Tutors are students, not PassPal staff. PassPal doesn&apos;t handle payments yet: agree fees directly and use good judgement when meeting anyone.</P>

      <H>Your account</H>
      <P>Keep your email and devices secure. You can stop using PassPal at any time and ask us to delete your account.</P>

      <H>Contact</H>
      <P>Questions or problems? Email <a href={`mailto:${CONTACT}`} style={{ color: "var(--p)" }}>{CONTACT}</a>.</P>
      <p className="xs mu" style={{ marginTop: 26 }}><Link href="/privacy" style={{ color: "var(--p)" }}>Privacy policy</Link></p>
    </main>
  );
}
