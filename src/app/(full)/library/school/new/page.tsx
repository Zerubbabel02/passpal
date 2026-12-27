"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Uploader, { type Picked } from "@/components/Uploader";
import { PageHead } from "@/components/Sheet";
import { uploadFile } from "@/lib/files";
import { TYPE, currentSession, recentSessions } from "@/lib/library";
import { levelLabel } from "@/lib/levels";

type Course = { id: string; code: string };
const KINDS = ["past_question", "handout", "notes"] as const;

// Class reps (and admins) add an official handout or past question to their class's School library.
// Everyone in that school can then open it, marked "Verified by class rep".
export default function NewSchoolItem() {
  const sb = createClient();
  const router = useRouter();
  const [cls, setCls] = useState<{ dept: string; deptName: string; level: string; school: string } | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [cid, setCid] = useState("");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("past_question");
  const [session, setSession] = useState(currentSession());
  const [year, setYear] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [dupId, setDupId] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const { data: p } = await sb.from("profiles").select("department_id,level,schools!profiles_school_id_fkey(short)").eq("id", user.id).maybeSingle();
      const dept = qs.get("dept") || p?.department_id || "", level = qs.get("level") || p?.level || "";
      const { data: d } = await sb.from("departments").select("name").eq("id", dept).maybeSingle();
      const sch = (Array.isArray(p?.schools) ? p?.schools[0] : p?.schools) as { short: string } | null;
      setCls({ dept, deptName: d?.name ?? "", level, school: sch?.short ?? "" });
      const { data: cs } = await sb.rpc("school_courses").select("id, code");
      setCourses((cs ?? []) as Course[]);
      // From "Your class needs files": the course and kind that were asked for.
      if (qs.get("course")) setCid(qs.get("course")!);
      const k = KINDS.find((x) => x === qs.get("kind"));
      if (k) setKind(k);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function pick(p: Picked | null) {
    setPicked(p); setDupId("");
    // A tidy title from the file name, unless one was typed (even while the file was being read).
    if (p) { const fromName = p.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90); setTitle((t) => (t.trim() ? t : fromName)); }
  }

  async function save() {
    if (!cls || busy) return;
    const content = [picked?.text, notes.trim()].filter(Boolean).join("\n\n").trim();
    if (!title.trim()) return setErr("Give it a title.");
    if (!picked && content.length < 20) return setErr("Upload a PDF or photo, or type the content.");
    setErr(""); setDupId("");
    try {
      let fileId: string | null = null;
      if (picked?.blob && picked.mime) { setBusy("Uploading..."); fileId = await uploadFile(sb, picked.blob, picked.mime, picked.pages); }
      setBusy("Adding to the library...");
      const r = await fetch("/api/school-library/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        fileId, title: title.trim(), item_type: kind, course_id: cid || null, year: kind === "past_question" ? year : "", session, content,
        department_id: cls.dept, level: cls.level }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (j.id) setDupId(j.id); throw new Error(j.error || "Couldn't add it. Try again."); }
      router.replace(`/library/item/${j.id}?k=p`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  }

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Add to the School library" back="/library?tab=school" />
      {cls && <p className="sm b8" style={{ marginTop: -6 }}>For <span style={{ color: "var(--p)" }}>{cls.school} · {cls.deptName} · {levelLabel(cls.level)}</span>. Everyone at {cls.school} can open it, marked &ldquo;Verified by class rep&rdquo;.</p>}
      <p className="xs mu b7">Only add material your class is allowed to share. If a lecturer asks for something to come down, open it and tap Hide.</p>
      <Uploader value={picked} onChange={pick} />
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Title</p>
        <input className="inp" maxLength={140} placeholder="CS 324 first semester exam" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="flex gap-2 flex-wrap">
        {KINDS.map((t) => <button key={t} type="button" className={`chip${kind === t ? " on" : ""}`} onClick={() => setKind(t)}>{TYPE[t][0]}</button>)}
      </div>
      <div className="flex gap-3">
        <label style={{ flex: 1 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Course</p>
          <select className="inp" value={cid} onChange={(e) => setCid(e.target.value)}>
            <option value="">None</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select></label>
        <label style={{ flex: 1 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Session</p>
          <select className="inp" value={session} onChange={(e) => setSession(e.target.value)}>
            {recentSessions(8).map((s) => <option key={s} value={s}>{s}</option>)}
          </select></label>
      </div>
      {kind === "past_question" && (
        <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Exam year (optional)</p>
          <input className="inp" inputMode="numeric" maxLength={9} placeholder="2024" value={year} onChange={(e) => setYear(e.target.value)} /></label>
      )}
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>{picked ? "Extra notes (optional)" : "Content"}</p>
        <textarea className="inp" style={{ minHeight: picked ? 100 : 200 }} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder={picked ? "Anything students should know about it?" : "Type or paste the content, or upload a PDF or photo above."} /></label>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}{dupId && <> <a href={`/library/item/${dupId}?k=p`} style={{ color: "var(--p)" }}>Open it</a></>}</p>}
      <button className="btn" disabled={!!busy || !cls} onClick={save}>{busy || "Add to the School library"}</button>
    </main>
  );
}
