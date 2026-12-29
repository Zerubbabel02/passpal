import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund policy - PassPal", alternates: { canonical: "/refunds" } };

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
      <p className="xs mu b8" style={{ marginTop: 6 }}>Last updated 28 December 2026</p>
      <div className="card" style={{ padding: 16, marginTop: 14 }}>
        <p className="h3">The short version</p>
        <P>If something went wrong with your payment, we give your money back. If you bought a pass by mistake, email us within 24 hours and don&apos;t use it. We&apos;ll check, and refund it if nothing was used. If it wasn&apos;t your fault, you get all of it back. If you bought by mistake or sent the wrong amount, Paystack&apos;s small fee is taken off.</P>
      </div>

      <H>When you get your money back</H>
      <L>
        <li>You were charged twice for the same pass. We refund all of the extra payment.</li>
        <li>You paid the right price, but Premium never switched on. We refund all of it.</li>
        <li>You paid more or less than the price of your pass, for example by typing the wrong amount in a transfer. It goes back to you by itself, minus Paystack&apos;s fee, and Premium stays off. You can then pay again with the exact amount.</li>
      </L>

      <H>How much you get back</H>
      <P><b>If it wasn&apos;t your fault</b> (you were charged twice, or Premium never switched on), you get back everything you paid. PassPal covers the fee.</P>
      <P><b>If you bought by mistake or sent the wrong amount</b>, you get back what you paid, minus Paystack&apos;s fee. Paystack is the company that handles our payments. It takes a small fee from every payment and doesn&apos;t give it back when a payment is refunded. PassPal takes nothing. For a Nigerian card or transfer it usually looks like this:</P>
      <table className="sm" style={{ width: "100%", marginTop: 8, borderCollapse: "collapse", textAlign: "left" }}>
        <thead><tr>{["You paid", "Paystack keeps", "You get back"].map((x) => <th key={x} className="b9" style={{ padding: "6px 8px 6px 0" }}>{x}</th>)}</tr></thead>
        <tbody>{[["₦1,200", "₦18", "₦1,182"], ["₦2,000", "₦30", "₦1,970"], ["₦7,000", "₦205", "₦6,795"]].map((r) => (
          <tr key={r[0]} style={{ borderTop: "2px solid var(--cb)" }}>{r.map((x) => <td key={x} style={{ padding: "8px 8px 8px 0" }}>{x}</td>)}</tr>))}</tbody>
      </table>
      <P>A foreign card can cost more. We always use the real fee Paystack shows for your payment.</P>

      <H>Bought by mistake?</H>
      <P>Maybe you picked the wrong pass, or someone used your phone. We refund what you paid, minus Paystack&apos;s fee, if both of these are true:</P>
      <L>
        <li>You email us within 24 hours of paying.</li>
        <li>Nothing was used from the moment you paid until we finish checking: no Kiki messages, quizzes, challenges or essay questions, even ones you could do on Free.</li>
      </L>
      <P>Emailing us doesn&apos;t mean the refund is agreed. We check your account first, then tell you our decision. If your email came in time and nothing was used, we refund you. If something was used, even after you emailed us, we can&apos;t. When we refund a pass, its Premium is switched off.</P>

      <H>When we can&apos;t refund</H>
      <L>
        <li>You bought by mistake, but more than 24 hours have passed or something was used.</li>
        <li>You changed your mind after using your pass, or didn&apos;t use it much.</li>
      </L>
      <P>Passes are one-time payments. Nothing renews by itself, so you will never be charged again unless you buy another pass.</P>

      <H>How to ask</H>
      <P>Email {mail} within 24 hours if you bought by mistake, or within 14 days if something went wrong with the payment. Tell us the email on your PassPal account, your receipt number (Profile, then Premium, then Your receipts) and what went wrong. No receipt? Send the date and the amount. Never send your card number, PIN or password. We don&apos;t need them.</P>

      <H>What happens next</H>
      <P>We reply within 2 days. If we agree, we send the refund through Paystack, back to the way you paid. It usually takes 3 to 10 working days to reach you, depending on your bank.</P>
      <P>If a transfer is slow, wait a little first: Premium switches on by itself when the money arrives.</P>

      <H>Your rights</H>
      <P>This policy doesn&apos;t take away any right you have under Nigerian consumer law.</P>

      <H>Who we are</H>
      <P>PassPal is run by <b>PASSPAL HUB</b>, a business registered in Nigeria (BN 10019630), in Gombe State. Email {mail}.</P>
      <p className="xs mu" style={{ marginTop: 26 }}><Link href="/terms" style={{ color: "var(--p)" }}>Terms of use</Link> · <Link href="/privacy" style={{ color: "var(--p)" }}>Privacy policy</Link></p>
    </main>
  );
}
