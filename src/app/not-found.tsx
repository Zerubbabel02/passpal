import Link from "next/link";
import { Kiki } from "@/components/Kiki";

export default function NotFound() {
  return (
    <main className="pgf slim flex flex-col items-center justify-center text-center">
      <Kiki mood="worry" size={160} />
      <h1 className="h1" style={{ marginTop: 8 }}>Kiki can&apos;t find that page</h1>
      <p className="mu" style={{ marginTop: 6, maxWidth: 290 }}>It may have been deleted, or the link is wrong.</p>
      <Link href="/home" className="btn" style={{ marginTop: 22, maxWidth: 240 }}>Back home</Link>
    </main>
  );
}
