"use client";
import { useEffect, useState } from "react";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import FileView from "@/components/FileView";
import { TYPE } from "@/lib/library";
import { listOffline, type OfflineItem } from "@/lib/offline";
import { fileLabel } from "@/lib/fileRules";
import { clearLocalData } from "@/lib/signout";
import StudyClock from "@/components/StudyClock";

// Shown by the service worker when there's no connection. If the student was opening the Library (or an item
// in it), their saved library opens straight away; elsewhere it offers it. Saved items open fully: the text
// and the original PDF or photo. Only while someone is signed in on this phone: once the sign-in has run out,
// the last student's saved items are wiped instead of shown to whoever picks the phone up next.
export default function Offline() {
  const [saved, setSaved] = useState<OfflineItem[] | null>(null);
  const [open, setOpen] = useState<OfflineItem | null>(null);
  const [showList, setShowList] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!/(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/.test(document.cookie)) { clearLocalData(); setSaved([]); return; }
    listOffline().then((all) => {
      setSaved(all);
      const m = location.pathname.match(/^\/library(?:\/item\/([^/?#]+))?/);
      if (m) {
        setShowList(true);
        const k = new URLSearchParams(location.search).get("k") === "p" ? "p" : "h";
        const hit = m[1] && all.find((x) => x.id === m[1] && x.k === k);
        if (hit) setOpen(hit);
      }
    });
  }, []);

  if (open) return (
    <main className="pgf flex flex-col gap-3">
      <button className="ib" style={{ width: 40, height: 40 }} onClick={() => setOpen(null)} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></button>
      <div className="flex gap-2 flex-wrap">
        <span className={`tag ${(TYPE[open.type || "handout"] ?? TYPE.handout)[1]}`}>{(TYPE[open.type || "handout"] ?? TYPE.handout)[0]}</span>
        {open.code && <span className="tag g">{open.code}</span>}
        <span className="tag"><Icon name="wifi" size={11} />Offline</span>
      </div>
      <h1 className="h1" style={{ fontSize: 26 }}>{open.title}</h1>
      <StudyClock source="read" />
      {open.blob && open.mime && <FileView blob={open.blob} mime={open.mime} title={open.title} readKey={`${open.k}:${open.id}`} text={open.text} />}
      {open.text && (open.blob ? (
        <details className="card" style={{ padding: 16 }}>
          <summary className="xs b9" style={{ cursor: "pointer", color: "var(--p)" }}>See what Kiki read</summary>
          <p className="sm" style={{ whiteSpace: "pre-wrap", lineHeight: 1.55, wordBreak: "break-word", marginTop: 10 }}>{open.text}</p>
        </details>
      ) : <div className="card" style={{ padding: 16 }}><p className="sm" style={{ whiteSpace: "pre-wrap", lineHeight: 1.55, wordBreak: "break-word" }}>{open.text}</p></div>)}
      <p className="xs mu b7">Quizzes need a connection. Reading works offline.</p>
    </main>
  );

  const needle = q.trim().toLowerCase();
  const shown = (saved ?? []).filter((s) => !needle || `${s.title} ${s.code ?? ""}`.toLowerCase().includes(needle));
  return (
    <main className={`pgf slim flex flex-col ${showList ? "" : "items-center text-center"}`} style={{ justifyContent: showList ? "flex-start" : "center" }}>
      {showList ? (
        <div className="flex items-center gap-3">
          <Kiki mood="worry" size={64} />
          <div style={{ flex: 1 }}>
            <h1 className="h2">You&apos;re offline</h1>
            <p className="xs mu b7">Here&apos;s your library saved on this device.</p>
          </div>
          <button className="chip" onClick={() => location.reload()}><Icon name="refresh" size={15} sw={2.6} />Retry</button>
        </div>
      ) : <>
        <Kiki mood="worry" size={160} />
        <h1 className="h1" style={{ marginTop: 8 }}>You&apos;re offline</h1>
        <p className="mu" style={{ marginTop: 6, maxWidth: 300 }}>Quizzes and chat need a connection. Your saved library still opens.</p>
        <button className="btn" style={{ marginTop: 22, maxWidth: 260 }} onClick={() => location.reload()}>Try again</button>
        <button className="sm b9" style={{ color: "var(--p)", marginTop: 12 }} onClick={() => setShowList(true)}>Open my saved library</button>
      </>}
      {showList && (
        <div className="w-full flex flex-col gap-2" style={{ marginTop: 16, textAlign: "left" }}>
          {(saved?.length ?? 0) > 5 && (
            <input className="inp" placeholder="Search saved items" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          {saved?.length === 0 && <p className="mu sm text-center" style={{ marginTop: 10 }}>Nothing saved yet. Your own uploads are saved here automatically when you&apos;re online.</p>}
          {shown.map((s) => (
            <button key={s.key} className="card flex items-center gap-3" style={{ padding: "12px 14px" }} onClick={() => setOpen(s)}>
              <Icon name={s.mime?.startsWith("image/") ? "image" : "book"} size={20} style={{ color: "var(--grape)" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="sm b8 fx" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.title}</span>
                <span className="xs mu b7">{[s.code, fileLabel(s.mime), s.from ? `from ${s.from}` : s.k === "p" ? "School library" : ""].filter(Boolean).join(" · ")}</span>
              </span>
              <Icon name="chev" size={18} sw={3} className="fa" />
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
