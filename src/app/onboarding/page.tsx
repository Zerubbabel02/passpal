"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { levelsFor, levelLabel } from "@/lib/levels";
import { Kiki } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import CoursePicker, { type Picks } from "@/components/CoursePicker";
import { SchoolFields, type PickedDept, type PickedSchool } from "@/components/SchoolFields";
import GoalPicker from "@/components/GoalPicker";

const GOALS: [string, number][] = [["Casual", 5], ["Regular", 10], ["Serious", 20], ["Exam mode", 40]];

// Onboarding (blueprint p.10): Kiki asks, the student answers. Runs once after the first sign-in.
export default function Onboarding() {
  const sb = createClient();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [uid, setUid] = useState("");
  const [name, setName] = useState("");
  const [sch, setSch] = useState<PickedSchool | null>(null);
  const [dep, setDep] = useState<PickedDept | null>(null);
  const [level, setLevel] = useState("100");
  const [sel, setSel] = useState<Picks>(new Map());
  const [goal, setGoal] = useState(20);
  const [longer, setLonger] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      const { data: p } = await sb.from("profiles")
        .select("full_name,level,daily_goal_minutes,school_id,department_id,schools!profiles_school_id_fkey(id,short,name,kind),departments!profiles_department_id_fkey(id,name)").eq("id", user.id).maybeSingle();
      if (p?.full_name) setName(p.full_name);
      if (p?.level) setLevel(p.level);
      if (p?.daily_goal_minutes) setGoal(p.daily_goal_minutes);
      const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
      setSch(one(p?.schools as PickedSchool | PickedSchool[] | null));
      setDep(one(p?.departments as PickedDept | PickedDept[] | null));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The school and department are saved as soon as they're picked, so the course list (and adding a course)
  // already belongs to that class. `dep` is only set once saved, so the picker reloads for the right department.
  async function pickSchool(s: PickedSchool) {
    if (sch?.id === s.id) return;
    setSch(s); setDep(null); setSel(new Map());
    setLevel(levelsFor(s.kind)[0]);
    await sb.from("profiles").update({ school_id: s.id, school: s.short, department_id: null }).eq("id", uid);
  }
  async function pickDept(d: PickedDept) {
    await sb.from("profiles").update({ department_id: d.id, department: d.name }).eq("id", uid);
    setDep(d);
  }

  async function finish() {
    setBusy(true); setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const full = name.trim();
    const { error } = await sb.from("profiles").update({
      full_name: full || null, display_name: full.split(" ")[0] || null, level, daily_goal_minutes: goal,
      school_id: sch?.id ?? null, school: sch?.short ?? null, department_id: dep?.id ?? null, department: dep?.name ?? null,
    }).eq("id", user.id);
    if (error) { setErr(error.message); setBusy(false); return; }
    if (sel.size) await sb.from("profile_courses").upsert(Array.from(sel).map(([course_id, kind]) => ({ profile_id: user.id, course_id, kind })));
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
          <SchoolFields school={sch} dept={dep} onSchool={pickSchool} onDept={pickDept} />
          <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Level</p>
            <div className="flex gap-2 flex-wrap">{levelsFor(sch?.kind, level).map((l) => <button key={l} className={`chip${level === l ? " on" : ""}`} onClick={() => setLevel(l)}>{levelLabel(l)}</button>)}</div></div>
          {sch && dep && <CoursePicker level={level} reload={dep.id} sel={sel} onChange={setSel} />}
          {err && <p className="xs" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" style={{ marginTop: "auto" }} disabled={!name.trim() || !sch || !dep} onClick={() => { setErr(""); setStep(1); }}>Continue</button>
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
          <button className="chip" style={{ justifyContent: "space-between" }} aria-expanded={longer} onClick={() => setLonger(!longer)}>I study longer<Icon name={longer ? "chevu" : "chevd"} size={16} sw={3} /></button>
          {longer && <GoalPicker value={goal} onPick={setGoal} />}
          {err && <p className="xs" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" style={{ marginTop: "auto" }} disabled={busy} onClick={finish}>{busy ? "Saving..." : "Continue"}</button>
        </div>
      )}
    </main>
  );
}
