"use client";
import { useEffect, useState } from "react";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { readOffline, type Saved } from "@/lib/library";
import { clearLocalData } from "@/lib/signout";

// Shown by the service worker when there's no connection (blueprint p.23). Saved handouts still open, but only
// while someone is signed in on this phone: once the sign-in has run out, the last student's handouts are wiped
// instead of shown to whoever picks the phone up next.
export default function Offline() {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [open, setOpen] = useState<Saved | null>(null);
  const [showList, setShowList] = useState(false);
  useEffect(() => {
    if (!/(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/.test(document.cookie)) { clearLocalData({ keepCaches: true }); return; }
    setSaved(readOffline());
  }, []);

  if (open) return (
    <main className="pgf flex flex-col gap-3">
      <button className="ib" style={{ width: 40, height: 40 }} onClick={() => setOpen(null)} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></button>
      {open.code && <span className="tag g" style={{ alignSelf: "flex-start" }}>{open.code}</span>}
      <h1 className="h1" style={{ fontSize: 26 }}>{open.title}</h1>
      <div className="card" style={{ padding: 16 }}><p className="sm" style={{ whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{open.text}</p></div>
    </main>
  );

  return (
    <main className="pgf slim flex flex-col items-center text-center" style={{ justifyContent: showList ? "flex-start" : "center" }}>
      <Kiki mood="worry" size={160} />
      <h1 className="h1" style={{ marginTop: 8 }}>You&apos;re offline</h1>
      <p className="mu" style={{ marginTop: 6, maxWidth: 300 }}>Quizzes and chat need a connection. The handouts you opened before still work.</p>
      <button className="btn" style={{ marginTop: 22, maxWidth: 260 }} onClick={() => location.reload()}>Try again</button>
      <button className="sm b9" style={{ color: "var(--p)", marginTop: 12 }} onClick={() => setShowList((s) => !s)}>Open saved handouts</button>
      {showList && (
        <div className="w-full flex flex-col gap-2" style={{ marginTop: 16, textAlign: "left" }}>
          {saved.length === 0 && <p className="mu sm text-center">Nothing saved yet. Handouts you open while online are kept here.</p>}
          {saved.map((s) => (
            <button key={s.k + s.id} className="card flex items-center gap-3" style={{ padding: "12px 14px" }} onClick={() => setOpen(s)}>
              <Icon name="book" size={20} style={{ color: "var(--grape)" }} /><span className="sm b8" style={{ flex: 1 }}>{s.title}</span><Icon name="chev" size={18} sw={3} className="fa" />
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
