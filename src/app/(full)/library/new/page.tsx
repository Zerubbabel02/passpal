"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Uploader, { type Picked } from "@/components/Uploader";
import { PageHead } from "@/components/Sheet";
import { uploadFile } from "@/lib/files";
import { putOffline } from "@/lib/offline";
import { TYPE } from "@/lib/library";
import { splitCourses } from "@/lib/classCourses";
import Link from "next/link";
import { Icon } from "@/components/Icon";

type Course = { id: string; code: string };
const KINDS = ["handout", "past_question", "notes"] as const;

// Add to My library: a PDF or photo (the original is kept) and/or typed notes. Private: only you see it until
// you share it with a buddy. It's saved on this phone straight away, so it opens offline too.
export default function NewItem() {
  const sb = createClient();
  const router = useRouter();
  const [split, setSplit] = useState<{ mine: Course[]; rest: Course[] }>({ mine: [], rest: [] });
  const courses = [...split.mine, ...split.rest];
  const [cid, setCid] = useState("");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("handout");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    if (qs.get("course")) setCid(qs.get("course")!);
    if (qs.get("kind") === "paper") setKind("past_question");
    splitCourses(sb).then(setSplit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function pick(p: Picked | null) {
    setPicked(p);
    // A tidy title from the file name, unless one was typed (even while the file was being read).
    if (p) { const fromName = p.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90); setTitle((t) => (t.trim() ? t : fromName)); }
  }

  async function save() {
    if (busy) return;
    const text = [picked?.text, notes.trim()].filter(Boolean).join("\n\n").trim();
    if (!title.trim()) return setErr("Give it a title.");
    if (!picked && text.length < 20) return setErr("Upload a PDF or photo, or type your notes.");
    setErr(""); setBusy("Saving...");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    try {
      let fileId: string | null = null;
      if (picked?.blob && picked.mime) { setBusy("Uploading..."); fileId = await uploadFile(sb, picked.blob, picked.mime, picked.pages); }
      setBusy("Saving...");
      const { data, error } = await sb.from("handouts").insert({
        user_id: user.id, course_id: cid || null, title: title.trim(), item_type: kind, file_id: fileId,
        extracted_text: text || null, status: text ? "ready" : "no_text",
      }).select("id").single();
      if (error) throw new Error("Couldn't save it. Try again.");
      await putOffline({ id: data.id, k: "h", title: title.trim(), text, code: courses.find((c) => c.id === cid)?.code ?? null, type: kind,
        own: true, fileId, mime: fileId ? picked?.mime ?? null : null, blob: fileId ? picked?.blob ?? null : null });
      router.replace(`/library/item/${data.id}?k=h`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  }

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Add to My library" back="/library" />
      <p className="xs mu b7" style={{ marginTop: -6 }}>Only you can see this. You can share it with your buddies afterwards.</p>
      <Uploader value={picked} onChange={pick} />
      {!picked && <Link href="/library/bulk" className="chip" style={{ alignSelf: "flex-start" }}><Icon name="plus" size={15} sw={3} />Adding several files? Add them together</Link>}
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Title</p>
        <input className="inp" maxLength={120} placeholder="Finite automata notes" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="flex gap-2 flex-wrap">
        {KINDS.map((t) => <button key={t} type="button" className={`chip${kind === t ? " on" : ""}`} onClick={() => setKind(t)}>{TYPE[t][0]}</button>)}
      </div>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Course (optional)</p>
        <select className="inp" value={cid} onChange={(e) => setCid(e.target.value)}>
          <option value="">None</option>
          {split.mine.length > 0 && <optgroup label="Your courses">{split.mine.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</optgroup>}
          <optgroup label="Other courses at your school">{split.rest.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</optgroup>
        </select></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>{picked ? "Your notes (optional)" : "Notes"}</p>
        <textarea className="inp" style={{ minHeight: picked ? 120 : 220 }} placeholder={picked ? "Anything to add? Kiki uses these too." : "Paste or type your notes here, or upload a PDF or photo above."}
          value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" disabled={!!busy} onClick={save}>{busy || "Save to My library"}</button>
    </main>
  );
}
