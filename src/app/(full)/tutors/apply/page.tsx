"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHead } from "@/components/Sheet";

type Course = { id: string; code: string };

// Become a tutor (or edit your tutor profile). New tutors show as "Pending review" until the owner verifies them.
export default function Apply() {
  const sb = createClient();
  const router = useRouter();
  const [courses, setCourses] = useState<Course[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bio, setBio] = useState("");
  const [subjects, setSubjects] = useState("");
  const [rate, setRate] = useState(1500);
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb.from("courses").select("id, code").order("code").then(({ data }) => data && setCourses(data as Course[]));
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const [{ data: t }, { data: tc }] = await Promise.all([
        sb.from("tutors").select("bio,subjects,hourly_rate").eq("id", user.id).maybeSingle(),
        sb.from("tutor_courses").select("course_id").eq("tutor_id", user.id),
      ]);
      if (t) { setExisting(true); setBio(t.bio || ""); setSubjects(t.subjects || ""); setRate(t.hourly_rate ?? 1500); }
      if (tc) setSel(new Set((tc as { course_id: string }[]).map((r) => r.course_id)));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tog = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function go() {
    if (!bio.trim() || !sel.size) { setErr("Add a short bio and pick at least one course."); return; }
    setBusy(true); setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { error } = await sb.from("tutors").upsert({ id: user.id, bio: bio.trim(), subjects: subjects.trim() || null, hourly_rate: rate });
    if (error) { setErr(error.message); setBusy(false); return; }
    await sb.from("tutor_courses").delete().eq("tutor_id", user.id);
    await sb.from("tutor_courses").insert(Array.from(sel).map((course_id) => ({ tutor_id: user.id, course_id })));
    router.push(`/tutors/${user.id}`);
    router.refresh();
  }

  async function leave() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    await sb.from("tutors").delete().eq("id", user.id);
    router.push("/tutors");
    router.refresh();
  }

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title={existing ? "Your tutor profile" : "Become a tutor"} back="/tutors" />
      {!existing && <p className="mu sm">Teach courses you did well in. You&apos;ll show as &quot;Pending review&quot; until PassPal verifies you.</p>}
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Short bio</p>
        <textarea className="inp" style={{ minHeight: 110 }} placeholder="400L CS student. Scored A in CS 324. I explain with diagrams, not jargon." value={bio} onChange={(e) => setBio(e.target.value)} /></label>
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Courses you can teach</p>
        <div className="flex gap-2 flex-wrap">{courses.map((c) => <button key={c.id} className={`chip${sel.has(c.id) ? " on" : ""}`} onClick={() => tog(c.id)}>{c.code}</button>)}</div></div>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Other subjects (optional, comma separated)</p>
        <input className="inp" placeholder="Exam technique, Python" value={subjects} onChange={(e) => setSubjects(e.target.value)} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Rate per hour: <span className="fx">{rate ? `₦${rate.toLocaleString()}` : "Free"}</span></p>
        <input type="range" min={0} max={10000} step={500} value={rate} onChange={(e) => setRate(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--p)" }} /></label>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" disabled={busy} onClick={go}>{busy ? "Saving..." : existing ? "Save changes" : "Submit"}</button>
      {existing && <button className="btn sec" style={{ color: "var(--tail)" }} onClick={leave}>Stop tutoring</button>}
    </main>
  );
}
