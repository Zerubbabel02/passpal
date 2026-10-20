"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { findOrAddCourse, type Course } from "@/lib/addCourse";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";

const LEVELS = ["100", "200", "300", "400", "500"];
const GOALS: [string, number][] = [["Casual", 5], ["Regular", 10], ["Serious", 20], ["Exam mode", 40]];

// Onboarding (blueprint p.10): Kiki asks, the student answers. Runs once after the first sign-in.
export default function Onboarding() {
  const sb = createClient();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [dept, setDept] = useState("Computer Science");
  const [level, setLevel] = useState("100");
  const [courses, setCourses] = useState<Course[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [goal, setGoal] = useState(20);
  const [adding, setAdding] = useState(false);
  const [nc, setNc] = useState({ code: "", name: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb.from("courses").select("id,code,name").order("code").then(({ data }) => data && setCourses(data as Course[]));
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data: p } = await sb.from("profiles").select("full_name,department,level,daily_goal_minutes").eq("id", user.id).maybeSingle();
      if (p?.full_name) setName(p.full_name);
      if (p?.department) setDept(p.department);
      if (p?.level) setLevel(p.level);
      if (p?.daily_goal_minutes) setGoal(p.daily_goal_minutes);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tog = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function addCourse() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    const r = await findOrAddCourse(sb, user.id, nc.code, nc.name);
    if (typeof r === "string") { setErr(r); return; }
    setCourses((cs) => (cs.some((c) => c.id === r.id) ? cs : [...cs, r]));
    setSel((p) => new Set(p).add(r.id));
    setNc({ code: "", name: "" }); setAdding(false); setErr("");
  }

  async function finish() {
    setBusy(true); setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const full = name.trim();
    const { error } = await sb.from("profiles").update({
      full_name: full || null, display_name: full.split(" ")[0] || null, department: dept.trim() || null, level, daily_goal_minutes: goal,
    }).eq("id", user.id);
    if (error) { setErr(error.message); setBusy(false); return; }
    if (sel.size) await sb.from("profile_courses").upsert(Array.from(sel).map((course_id) => ({ profile_id: user.id, course_id })));
    router.replace("/home");
    router.refresh();
  }

  const bubble = step === 0 ? "What are you studying?" : "How much do you want to study each day?";
  return (
    <main className="pgf slim flex flex-col" style={{ ["--pgw" as string]: "560px" }}>
      <div className="flex items-center gap-3" style={{ height: 44 }}>
        <button className="fa" onClick={() => (step === 1 ? setStep(0) : router.push("/home"))} aria-label={step === 1 ? "Back" : "Skip"}>
          <Icon name={step === 1 ? "chevl" : "close"} size={26} sw={3} />
        </button>
        <div className="bar" style={{ flex: 1 }}><i style={{ width: step === 0 ? "45%" : "85%" }} /></div>
      </div>

      <div className="flex items-end gap-3" style={{ marginTop: 14 }}>
        <Kiki mood="happy" size={96} cap={step === 0} />
        <div className="card flat pop" key={step} style={{ padding: "12px 14px", marginBottom: 14, borderRadius: "18px 18px 18px 4px" }}>
          <p className="f" style={{ fontSize: 19, fontWeight: 600 }}>{bubble}</p>
        </div>
      </div>

      {step === 0 ? (
        <div className="flex flex-col gap-4" style={{ marginTop: 14, flex: 1 }}>
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Your name</p>
            <input className="inp" placeholder="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Department</p>
            <input className="inp" value={dept} onChange={(e) => setDept(e.target.value)} /></label>
          <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Level</p>
            <div className="flex gap-2 flex-wrap">{LEVELS.map((l) => <button key={l} className={`chip${level === l ? " on" : ""}`} onClick={() => setLevel(l)}>{l}</button>)}</div></div>
          <div><p className="xs mu b8" style={{ marginBottom: 6 }}>This semester&apos;s courses</p>
            <div className="flex gap-2 flex-wrap">
              {courses.map((c) => <button key={c.id} className={`chip${sel.has(c.id) ? " on" : ""}`} onClick={() => tog(c.id)} title={c.name}>{c.code}</button>)}
              <button className="chip" onClick={() => setAdding((a) => !a)}><Icon name="plus" size={15} sw={3} />Add</button>
            </div>
            {adding && (
              <div className="card flat pop flex flex-col gap-2" style={{ padding: 12, marginTop: 10 }}>
                <input className="inp" placeholder="Course code, e.g. CS 324" value={nc.code} onChange={(e) => setNc({ ...nc, code: e.target.value })} />
                <input className="inp" placeholder="Course title (optional)" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} />
                <button className="btn sm2" disabled={nc.code.trim().length < 3} onClick={addCourse}>Add course</button>
              </div>
            )}
          </div>
          {err && <p className="xs" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" style={{ marginTop: "auto" }} disabled={!name.trim()} onClick={() => { setErr(""); setStep(1); }}>Continue</button>
        </div>
      ) : (
        <div className="flex flex-col gap-3" style={{ marginTop: 18, flex: 1 }}>
          {GOALS.map(([t, m]) => (
            <button key={t} onClick={() => setGoal(m)} className="card flex items-center"
              style={{ padding: "16px 16px", borderColor: goal === m ? "var(--p)" : undefined, background: goal === m ? "var(--pt)" : undefined }}>
              <span className="f fx" style={{ fontSize: 18, fontWeight: 600, flex: 1 }}>{t}</span>
              <span className="xs mu b8">{m} min a day</span>
            </button>
          ))}
          {err && <p className="xs" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" style={{ marginTop: "auto" }} disabled={busy} onClick={finish}>{busy ? "Saving..." : "Continue"}</button>
        </div>
      )}
    </main>
  );
}
