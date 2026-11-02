"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { downloadFile } from "@/lib/files";
import { getOffline } from "@/lib/offline";
import Reader from "./Reader";
import { BottomSheet } from "./Sheet";
import { FILE_TYPES } from "@/lib/fileRules";

export type SetPart = { id: string; title: string; file_id: string | null; mime: string | null };
type Loaded = { blob: Blob | null; text: string };
export const SET_PLACE = (id: string) => `pp-set-${id}`;

// Reads a handout set as one: reaching the end of a part moves into the next, with "Part 2 of 3" on screen. Each file
// stays separate, and only the current part and the next are kept in memory, so cheap phones cope.
export default function SetReader({ setId, title, parts, start, onClose }: { setId: string; title: string; parts: SetPart[]; start: number; onClose: () => void }) {
  const sb = createClient();
  const [i, setI] = useState(start);
  const [view, setView] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [list, setList] = useState(false);
  const [retry, setRetry] = useState(0);
  const store = useRef(new Map<string, Loaded>());
  const enter = useRef<number | "last" | undefined>(undefined);
  const moved = useRef(false);
  const closing = useRef(false);
  const part = parts[i];

  async function load(p: SetPart): Promise<Loaded> {
    const have = store.current.get(p.id);
    if (have) return have;
    const local = await getOffline("h", p.id);
    let blob: Blob | null = local?.blob ?? null, text = local?.text ?? "";
    if (!blob && p.file_id) blob = await downloadFile(p.file_id).catch(() => null);
    if (!text) { const { data } = await sb.from("handouts").select("extracted_text").eq("id", p.id).maybeSingle(); text = data?.extracted_text ?? ""; }
    const got = { blob, text };
    store.current.set(p.id, got);
    return got;
  }

  // Phone back closes the reader, however many parts were read.
  useEffect(() => {
    history.pushState({ ppSet: 1 }, "");
    const pop = () => { closing.current = true; onClose(); };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function close() { if (closing.current) return; closing.current = true; history.back(); }

  useEffect(() => {
    let dead = false;
    setView(null); setErr("");
    try { localStorage.setItem(SET_PLACE(setId), part.id); } catch {}
    load(part).then((v) => {
      if (dead) return;
      const needsFile = part.mime === "application/pdf" || part.mime?.startsWith("image/");
      if ((needsFile && !v.blob) || (!needsFile && !v.text)) {
        store.current.delete(part.id);
        setErr(`Part ${i + 1} isn't saved on this phone. Connect to load it.`);
        return;
      }
      setView(v);
      const keep = new Set([part.id, parts[i + 1]?.id]);
      for (const k of store.current.keys()) if (!keep.has(k)) store.current.delete(k);
    }).catch(() => { if (!dead) setErr(`Part ${i + 1} isn't saved on this phone. Connect to load it.`); });
    return () => { dead = true; };
  }, [i, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(to: number, how: number | "last" | undefined) {
    if (!parts[to]) return;
    enter.current = how; moved.current = true;
    setList(false); setI(to);
  }
  const next = parts[i + 1], prev = parts[i - 1];

  if (!view) return (
    <div className="rdr" role="dialog" aria-modal="true" aria-label={title} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, textAlign: "center" }}>
      {err ? <p className="b8">{err}</p> : <p className="b8">Opening Part {i + 1}...</p>}
      {err && <button className="btn" style={{ width: "auto", padding: "0 22px" }} onClick={() => setRetry((n) => n + 1)}>Try again</button>}
      <button className="chip" onClick={close}>Back to the parts</button>
    </div>
  );

  return (
    <>
      <Reader key={part.id} embedded blob={view.blob ?? new Blob([])} mime={part.mime ?? "text/plain"} text={view.text} canSave={!!view.blob} title={`Part ${i + 1} of ${parts.length} · ${title}`}
        saveName={`${part.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "PassPal"}.${part.mime === "application/pdf" ? "pdf" : (part.mime && FILE_TYPES[part.mime]) || part.mime?.split("/")[1] || "txt"}`} memKey={`h:${part.id}`} onClose={close}
        startPage={enter.current} banner={moved.current ? `Now reading Part ${i + 1}: ${part.title}` : undefined}
        onNearEnd={() => { if (next) load(next).catch(() => {}); }} onPastEnd={next ? () => go(i + 1, 1) : undefined}
        before={prev ? <button className="rdr-part chip" onClick={(e) => { e.stopPropagation(); go(i - 1, "last"); }}>Back to Part {i}: {prev.title}</button> : undefined}
        after={next ? (
          <div className="rdr-next">
            <p className="b9">End of Part {i + 1}</p>
            <p className="xs b7" style={{ marginTop: 2 }}>Next: Part {i + 2}, {next.title}</p>
            <button className="btn sm2" style={{ width: "auto", margin: "10px auto 0", padding: "0 18px" }} onClick={(e) => { e.stopPropagation(); go(i + 1, 1); }}>Continue to Part {i + 2}</button>
            <p className="xs b7" style={{ marginTop: 8 }}>Or keep scrolling.</p>
            <div style={{ height: "35dvh" }} aria-hidden />
          </div>
        ) : <p className="rdr-next b9">That&apos;s the end of {title}.</p>}
        extraBar={<button className="rdr-pill" onClick={() => setList(true)}>All parts</button>} />
      <BottomSheet open={list} onClose={() => setList(false)} style={{ zIndex: 10001 }}>
        <p className="h2" style={{ marginBottom: 10 }}>{title}</p>
        <div className="flex flex-col gap-2">
          {parts.map((p, j) => (
            <button key={p.id} className="card flat" style={{ padding: "10px 12px", textAlign: "left", borderColor: j === i ? "var(--p)" : undefined }} onClick={() => go(j, undefined)}>
              <span className="xs mu b8" style={{ display: "block" }}>Part {j + 1}{j === i ? " · reading now" : ""}</span>
              <span className="sm b9">{p.title}</span>
            </button>
          ))}
        </div>
      </BottomSheet>
    </>
  );
}
