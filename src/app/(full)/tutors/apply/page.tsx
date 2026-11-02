"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHead } from "@/components/Sheet";
import { ContactFields } from "@/components/Contacts";
import { EMPTY_FORM, fromForm, hasContact, loadContacts, saveContacts, toForm, type ContactForm } from "@/lib/contacts";
import { classCourses } from "@/lib/classCourses";
import { TEACH_MODES } from "@/lib/tutorMode";

type Course = { id: string; code: string };

// Become a tutor (or edit your tutor profile). New tutors show as "Pending review" until the owner verifies them.
// Tutors give at least one way to reach them (the same contact details as in Edit profile); students see them
// only once the tutor accepts their request.
export default function Apply() {
  const sb = createClient();
  const router = useRouter();
  const [courses, setCourses] = useState<Course[]>([]);
  const [deptIds, setDeptIds] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("in_person");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bio, setBio] = useState("");
  const [subjects, setSubjects] = useState("");
  const [rate, setRate] = useState(1500);
  const [existing, setExisting] = useState(false);
  const [ct, setCt] = useState<ContactForm>(EMPTY_FORM);
  const [ctState, setCtState] = useState<"loading" | "ready" | "failed">("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb.rpc("school_courses").select("id, code").then(({ data }) => data && setCourses(data as Course[]));
    classCourses(sb).then((r) => setDeptIds(new Set(r.map((c) => c.id))));
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      loadContacts(sb, user.id).then((c) => { setCt(toForm(c)); setCtState("ready"); }).catch(() => setCtState("failed"));
      const [{ data: t }, { data: tc }] = await Promise.all([
        sb.from("tutors").select("bio,subjects,hourly_rate,teach_mode").eq("id", user.id).maybeSingle(),
        sb.from("tutor_courses").select("course_id").eq("tutor_id", user.id),
      ]);
      if (t) { setExisting(true); setBio(t.bio || ""); setSubjects(t.subjects || ""); setRate(t.hourly_rate ?? 1500); setMode(t.teach_mode || "in_person"); }
      if (tc) setSel(new Set((tc as { course_id: string }[]).map((r) => r.course_id)));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tog = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function go() {
    if (!bio.trim() || !sel.size) { setErr("Add a short bio and pick at least one course."); return; }
    if (ctState !== "ready") { setErr("Your contact details haven't loaded yet. Check your connection and open this page again."); return; }
    const c = fromForm(ct);
    if ("error" in c) { setErr(c.error); return; }
    if (!hasContact(c.ok)) { setErr("Add at least one way for students to reach you, like your WhatsApp number."); return; }
    setBusy(true); setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const cErr = await saveContacts(sb, user.id, c.ok);
    if (cErr) { setErr(cErr); setBusy(false); return; }
    const { error } = await sb.from("tutors").upsert({ id: user.id, bio: bio.trim(), subjects: subjects.trim() || null, hourly_rate: rate, teach_mode: mode });
    if (error) { setErr(error.message); setBusy(false); return; }
    await sb.from("tutor_courses").delete().eq("tutor_id", user.id);
    await sb.from("tutor_courses").insert(Array.from(sel).map((course_id) => ({ tutor_id: user.id, course_id })));
    router.push(`/tutors/${user.id}`);
    router.refresh();
  }

  const needle = q.trim().toLowerCase().replace(/\s/g, "");
  const shown = courses.filter((c) => deptIds.has(c.id) || sel.has(c.id) || (needle.length >= 2 && c.code.toLowerCase().replace(/\s/g, "").includes(needle)));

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
        <div className="flex gap-2 flex-wrap">{shown.map((c) => <button key={c.id} className={`chip${sel.has(c.id) ? " on" : ""}`} onClick={() => tog(c.id)}>{c.code}</button>)}</div>
        <input className="inp" style={{ marginTop: 8 }} placeholder="Search other courses at your school" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>How you teach</p>
        <div className="flex gap-2 flex-wrap">{TEACH_MODES.map(([v, l]) => <button key={v} className={`chip${mode === v ? " on" : ""}`} onClick={() => setMode(v)}>{l}</button>)}</div></div>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Other subjects (optional, comma separated)</p>
        <input className="inp" placeholder="Exam technique, Python" value={subjects} onChange={(e) => setSubjects(e.target.value)} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Rate per hour: <span className="fx">{rate ? `₦${rate.toLocaleString()}` : "Free"}</span></p>
        <input type="range" min={0} max={10000} step={500} value={rate} onChange={(e) => setRate(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--p)" }} /></label>
      <div className="card flat" style={{ padding: 16 }}>
        {ctState === "ready" ? (
          <ContactFields value={ct} onChange={setCt} title="How students reach you"
            note="Add at least one. Students see these only after you accept their session request. They're the same details as in Edit profile." />
        ) : ctState === "loading" ? <div className="shim" style={{ height: 120, borderRadius: 14 }} />
          : <><p className="h3">How students reach you</p><p className="xs mu b7" style={{ marginTop: 4 }}>Couldn&apos;t load your contact details. Check your connection and open this page again.</p></>}
      </div>
      {err &&<p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" disabled={busy} onClick={go}>{busy ? "Saving..." : existing ? "Save changes" : "Submit"}</button>
      {existing && <button className="btn sec" style={{ color: "var(--tail)" }} onClick={leave}>Stop tutoring</button>}
    </main>
  );
}
