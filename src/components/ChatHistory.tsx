"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "./Icon";
import { timeAgo } from "@/lib/library";

type ChatRow = { id: string; title: string; course_id: string | null; updated_at: string; courses: { code: string } | { code: string }[] | null };
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;

// The history button on the Kiki tab opens this panel from the right: your earlier chats, newest first, and
// "New chat". Tap a chat to carry on with it. Drawn at the top of the page (a portal), above the tab bar: the
// Kiki tab is its own layer (for its sky backdrop), which would otherwise keep the panel underneath.
export default function ChatHistory({ open, current, onClose, onPick, onNew }: {
  open: boolean; current: string | null; onClose: () => void; onPick: (id: string) => void; onNew: () => void;
}) {
  const sb = createClient();
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!open) return;
    setQ("");
    sb.from("chats").select("id,title,course_id,updated_at,courses(code)").order("updated_at", { ascending: false }).limit(80)
      .then(({ data }) => setChats((data as ChatRow[] | null) ?? []));
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const needle = q.trim().toLowerCase();
  const shown = (chats ?? []).filter((c) => !needle || `${c.title} ${one(c.courses)?.code ?? ""}`.toLowerCase().includes(needle));
  return createPortal(
    <>
      <div className="scrim" style={{ zIndex: 69 }} onClick={onClose} />
      <aside className="chpanel" role="dialog" aria-label="Your chats with Kiki">
        <div className="flex items-center justify-between" style={{ gap: 8 }}>
          <p className="h2">Your chats</p>
          <button className="ib" style={{ width: 40, height: 40 }} aria-label="Close" onClick={onClose}><Icon name="close" size={19} sw={3} /></button>
        </div>
        <button className="btn sm2" style={{ marginTop: 12 }} onClick={() => { onNew(); onClose(); }}><Icon name="newchat" size={18} />New chat</button>
        {(chats?.length ?? 0) > 6 && (
          <input className="inp" style={{ marginTop: 10, minHeight: 44 }} placeholder="Search your chats" value={q} onChange={(e) => setQ(e.target.value)} />
        )}
        <div className="flex flex-col" style={{ marginTop: 10, overflowY: "auto", flex: 1, minHeight: 0, gap: 2 }}>
          {chats === null && [0, 1, 2].map((i) => <div key={i} className="shim" style={{ height: 52, borderRadius: 14, marginTop: 6 }} />)}
          {chats?.length === 0 && <p className="sm mu" style={{ marginTop: 12 }}>No chats yet. Ask Kiki anything and it shows up here.</p>}
          {chats && chats.length > 0 && !shown.length && <p className="sm mu" style={{ marginTop: 12 }}>No chat matches that.</p>}
          {shown.map((c) => (
            <button key={c.id} className={`chrow${c.id === current ? " on" : ""}`} onClick={() => { onPick(c.id); onClose(); }}>
              <span className="sm b8 fx" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title}</span>
              <span className="xs mu b7">{one(c.courses)?.code ? `${one(c.courses)!.code} · ` : ""}{timeAgo(c.updated_at)}</span>
            </button>
          ))}
        </div>
      </aside>
    </>, document.body,
  );
}
