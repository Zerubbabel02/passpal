"use client";
import Link from "next/link";
import { Kiki } from "@/components/Kiki";

// Errors are human: short, specific and recoverable, with no codes shown to students (blueprint p.23).
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="pgf slim flex flex-col items-center justify-center text-center">
      <Kiki mood="worry" size={160} />
      <h1 className="h1" style={{ marginTop: 8 }}>Something went wrong</h1>
      <p className="mu" style={{ marginTop: 6, maxWidth: 300 }}>It might be a weak connection. Try again, and if it keeps happening, come back in a few minutes.</p>
      <button className="btn" style={{ marginTop: 22, maxWidth: 240 }} onClick={reset}>Try again</button>
      <Link href="/home" className="sm b9" style={{ color: "var(--p)", marginTop: 12 }}>Back home</Link>
    </main>
  );
}
