import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund policy - PassPal" };

const CONTACT = "hello@passpal.ng";

// Plain-language refund policy for Premium passes (Paystack also asks for one on the site).
export default function Refunds() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="h2" style={{ marginTop: 22, marginBottom: 6 }}>{children}</h2>;
  const P = ({ children }: { children: React.ReactNode }) => <p className="sm" style={{ lineHeight: 1.6, marginTop: 6 }}>{children}</p>;
  const L = ({ children }: { children: React.ReactNode }) => <ul className="sm" style={{ lineHeight: 1.6, marginTop: 6, paddingLeft: 20, listStyle: "disc" }}>{children}</ul>;
  const mail = <a href={`mailto:${CONTACT}?subject=PassPal%20refund`} style={{ color: "var(--p)" }}>{CONTACT}</a>;
  return (
    <main className="pgf" style={{ paddingBottom: 60 }}>
      <Link href="/" className="sm b9" style={{ color: "var(--p)" }}>← PassPal</Link>
      <h1 className="h1" style={{ marginTop: 14 }}>Refund policy</h1>
      <p className="xs mu b8" style={{ marginTop: 6 }}>Last updated 24 December 2026</p>
      <div className="card" style={{ padding: 16, marginTop: 14 }}>
        <p className="h3">The short version</p>
        <P>If something went wrong with your payment, we give your money back. If you only changed your mind after Premium switched on, we can&apos;t refund it.</P>
      </div>

      <H>When you get your money back</H>
      <L>
        <li>You were charged twice for the same pass. We refund the extra payment.</li>
        <li>You paid, but Premium never switched on.</li>
        <li>You were charged more than the price of your pass. We refund the extra amount.</li>
      </L>

      <H>When we can&apos;t refund</H>
      <L>
        <li>Premium switched on and you changed your mind, or didn&apos;t use it much.</li>
        <li>You picked the wrong pass and it has already switched on. Check the pass and its price before you pay.</li>
      </L>
      <P>Passes are one-time payments. Nothing renews by itself, so you will never be charged again unless you buy another pass.</P>

      <H>How to ask</H>
      <P>Email {mail} within 14 days of paying. Tell us the email on your PassPal account, your receipt number (Profile, then Premium, then Your receipts) and what went wrong. No receipt? Send the date and the amount. Never send your card number, PIN or password. We don&apos;t need them.</P>

      <H>What happens next</H>
      <P>We reply within 2 working days. If we agree, we send the refund through Paystack, the company that handles our payments, back to the way you paid. It usually takes 3 to 10 working days to reach you, depending on your bank. You don&apos;t pay any fee for a refund.</P>
      <P>If a transfer is slow, wait a little first: Premium switches on by itself when the money arrives.</P>

      <H>Your rights</H>
      <P>This policy doesn&apos;t take away any right you have under Nigerian consumer law.</P>

      <H>Who we are</H>
      <P>PassPal is run by <b>PASSPAL HUB</b>, a business registered in Nigeria (BN 10019630), in Gombe State. Email {mail}.</P>
      <p className="xs mu" style={{ marginTop: 26 }}><Link href="/terms" style={{ color: "var(--p)" }}>Terms of use</Link> · <Link href="/privacy" style={{ color: "var(--p)" }}>Privacy policy</Link></p>
    </main>
  );
}
