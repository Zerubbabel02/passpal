"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { findOrAddCourse, type Course } from "@/lib/addCourse";
import { classCourses, uniqueCourses, type ClassCourse } from "@/lib/classCourses";
import { levelLabel } from "@/lib/levels";
import { shrink } from "./FilePick";
import { Icon } from "./Icon";

export type PickKind = "class" | "carryover";
export type Picks = Map<string, PickKind>;

// Three classmates picking a course marks it Confirmed.
const CONFIRMED = 3;

function Tick({ on }: { on: boolean }) {
  return (
    <span aria-hidden className="flex items-center justify-center" style={{ flex: "none", width: 24, height: 24, borderRadius: 8, border: "2px solid", borderColor: on ? "var(--p)" : "var(--cb)", background: on ? "var(--p)" : "transparent", color: "var(--onp)" }}>
      {on && <Icon name="check" size={15} sw={3.4} />}
    </span>
  );
}

function Row({ c, on, locked, badge, onTap }: { c: Course; on: boolean; locked?: boolean; badge?: React.ReactNode; onTap: () => void }) {
  return (
    <button type="button" className="card flat flex items-center gap-3 w-full" disabled={locked} aria-pressed={on} onClick={onTap}
      style={{ padding: "10px 12px", textAlign: "left", borderColor: on ? "var(--p)" : undefined, opacity: locked ? 0.65 : 1 }}>
      <Tick on={on} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="sm b9" style={{ display: "block" }}>{c.code}{locked && <span className="xs mu b7"> · already added</span>}</span>
        {c.name && c.name !== c.code && <span className="xs mu b7" style={{ display: "block" }}>{c.name}</span>}
        {badge && <span style={{ display: "block", marginTop: 4 }}>{badge}</span>}
      </span>
    </button>
  );
}

// Class first (Stage 1): your class's list, then other levels of your department for carryovers, then a search of the
// whole school, then a course form photo or typing. Nothing is a wall: a student can always reach any course.
// The parent keeps the ticks in `sel` and saves them; `reload` changes when the student's department changes.
export default function CoursePicker({ level, reload, sel, onChange, have }: {
  level: string | null; reload?: string | null; sel: Picks; onChange: (p: Picks) => void; have?: Set<string>;
}) {
  const sb = createClient();
  const file = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ClassCourse[] | null>(null);
  const [extra, setExtra] = useState<Course[]>([]);
  const [open, setOpen] = useState<"" | "carry" | "other" | "new">("");
  const [school, setSchool] = useState<Course[]>([]);
  const [q, setQ] = useState("");
  const [nc, setNc] = useState({ code: "", name: "" });
  const [found, setFound] = useState<{ code: string; name: string; on: boolean }[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const load = () => classCourses(sb).then(setRows);
  useEffect(() => { load(); }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open === "other" && !school.length) sb.rpc("school_courses").select("id,code,name").then(({ data }) => data && setSchool(data as Course[]));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string, kind: PickKind) => { const n = new Map(sel); if (n.has(id)) n.delete(id); else n.set(id, kind); onChange(n); };

  const mine = (rows ?? []).filter((c) => c.level === level);
  const mineIds = new Set(mine.map((c) => c.id));
  const added = extra.filter((c) => !mineIds.has(c.id));
  const others = (rows ?? []).filter((c) => c.level !== level && !mineIds.has(c.id));
  const otherLevels = Array.from(new Set(others.map((c) => c.level))).sort();
  const free = [...mine, ...added].filter((c) => !have?.has(c.id));
  const allOn = free.length > 0 && free.every((c) => sel.has(c.id));
  function selectAll() {
    const n = new Map(sel);
    free.forEach((c) => { if (allOn) n.delete(c.id); else n.set(c.id, "class"); });
    onChange(n);
  }

  const badge = (c: ClassCourse) => (
    <span className="flex items-center gap-2 flex-wrap">
      {c.official ? <span className="tag g"><Icon name="shield" size={12} sw={2.6} />Official</span>
        : c.picks >= CONFIRMED ? <span className="tag s">Confirmed</span> : <span className="tag">Added by a classmate</span>}
    </span>
  );

  // Adds courses to the school (or finds them) and ticks them.
  async function addCourses(list: { code: string; name: string }[]) {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return false;
    const n = new Map(sel), made: Course[] = [];
    let failed = "";
    for (const c of list) {
      const r = await findOrAddCourse(sb, user.id, c.code, c.name);
      if (typeof r === "string") failed = r;
      else { made.push(r); if (!have?.has(r.id)) n.set(r.id, "class"); }
    }
    onChange(n);
    setExtra((e) => uniqueCourses([...e, ...made]));
    setErr(failed);
    return !failed;
  }

  async function typed() {
    setBusy("add");
    if (await addCourses([nc])) setNc({ code: "", name: "" });
    setBusy("");
  }

  async function readForm(f?: File) {
    if (!f) return;
    setBusy("read"); setErr(""); setFound(null);
    try {
      const blob = await shrink(f);
      const form = new FormData();
      form.append("file", new File([blob], f.name, { type: blob.type || f.type }));
      const res = await fetch("/api/courses/read-form", { method: "POST", body: form });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Kiki couldn't read that right now.");
      if (!j.courses?.length) throw new Error("Kiki couldn't find any courses in that picture. Try a clearer photo, or type them below.");
      setFound((j.courses as { code: string; name: string }[]).map((c) => ({ ...c, on: true })));
    } catch (e) {
      setErr((e as Error).message || "Kiki couldn't read that right now. You can type your courses below.");
    }
    setBusy("");
    if (file.current) file.current.value = "";
  }

  async function addFound() {
    setBusy("add");
    if (await addCourses((found ?? []).filter((c) => c.on))) setFound(null);
    setBusy("");
  }

  async function official(c: ClassCourse) {
    await sb.rpc("rep_set_official", { p_course: c.id, p_level: c.level, p_on: !c.official });
    load();
  }

  const needle = q.trim().toLowerCase();
  const matches = needle.length < 2 ? [] : school.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(needle) || c.code.replace(/\s/g, "").toLowerCase().includes(needle.replace(/\s/g, ""))).slice(0, 20);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="xs mu b8">Your class takes these{level ? ` (${levelLabel(level)})` : ""}</p>
        {free.length > 1 && <button type="button" className="xs b9" style={{ color: "var(--p)" }} onClick={selectAll}>{allOn ? "Clear all" : "Select all"}</button>}
      </div>
      {rows === null && <div className="shim" style={{ height: 56, borderRadius: 14 }} />}
      {rows && !mine.length && !added.length && (
        <p className="xs mu b7">Nobody in your class has added courses yet. Snap your course form or type them below, and your classmates will find them here.</p>
      )}
      {mine.map((c) => (
        <div key={c.id} className="flex flex-col gap-1">
          <Row c={c} on={sel.has(c.id) || !!have?.has(c.id)} locked={have?.has(c.id)} badge={badge(c)} onTap={() => toggle(c.id, "class")} />
          {c.can_verify && <button type="button" className="xs b8" style={{ color: "var(--p)", alignSelf: "flex-end" }} onClick={() => official(c)}>{c.official ? "Remove Official" : "Mark as Official"}</button>}
        </div>
      ))}
      {added.map((c) => <Row key={c.id} c={c} on={sel.has(c.id) || !!have?.has(c.id)} locked={have?.has(c.id)} onTap={() => toggle(c.id, "class")} />)}

      <input ref={file} type="file" accept="image/*,application/pdf" hidden onChange={(e) => readForm(e.target.files?.[0])} />
      <button type="button" className="btn sm2" style={{ marginTop: 6 }} disabled={busy === "read"} onClick={() => file.current?.click()}>
        <Icon name={busy === "read" ? "clock" : "camera"} size={17} />{busy === "read" ? "Kiki is reading..." : "Snap your course form"}
      </button>
      <p className="xs mu b7">Kiki keeps only the course codes and titles. The photo isn&apos;t saved.</p>
      {found && (
        <div className="card flat pop flex flex-col gap-2" style={{ padding: 12 }}>
          <p className="sm b9">Kiki found these. Untick anything that&apos;s wrong.</p>
          {found.map((c, i) => <Row key={`${c.code}${i}`} c={{ id: c.code, code: c.code, name: c.name }} on={c.on} onTap={() => setFound(found.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} />)}
          <button type="button" className="btn sm2" disabled={busy === "add" || !found.some((c) => c.on)} onClick={addFound}>{busy === "add" ? "Adding..." : `Add ${found.filter((c) => c.on).length} to my list`}</button>
        </div>
      )}

      <button type="button" className="chip" style={{ justifyContent: "space-between" }} aria-expanded={open === "carry"} onClick={() => setOpen(open === "carry" ? "" : "carry")}>Carrying over a course?<Icon name={open === "carry" ? "chevu" : "chevd"} size={16} sw={3} /></button>
      {open === "carry" && (otherLevels.length ? otherLevels.map((l) => (
        <div key={l} className="flex flex-col gap-2">
          <p className="xs mu b8">{levelLabel(l)}</p>
          {others.filter((c) => c.level === l).map((c) => <Row key={c.id} c={c} on={sel.has(c.id) || !!have?.has(c.id)} locked={have?.has(c.id)} onTap={() => toggle(c.id, "carryover")} />)}
        </div>
      )) : <p className="xs mu b7">No other level in your department has courses yet. Add yours under &ldquo;Not listed?&rdquo;.</p>)}

      <button type="button" className="chip" style={{ justifyContent: "space-between" }} aria-expanded={open === "other"} onClick={() => setOpen(open === "other" ? "" : "other")}>From another department?<Icon name={open === "other" ? "chevu" : "chevd"} size={16} sw={3} /></button>
      {open === "other" && (
        <>
          <input className="inp" placeholder="Search your whole school" value={q} onChange={(e) => setQ(e.target.value)} />
          {matches.map((c) => <Row key={c.id} c={c} on={sel.has(c.id) || !!have?.has(c.id)} locked={have?.has(c.id)} onTap={() => toggle(c.id, "class")} />)}
          {needle.length >= 2 && !matches.length && <p className="xs mu b7">Nothing matches. Add it under &ldquo;Not listed?&rdquo;.</p>}
        </>
      )}

      <button type="button" className="chip" style={{ justifyContent: "space-between" }} aria-expanded={open === "new"} onClick={() => setOpen(open === "new" ? "" : "new")}>Not listed?<Icon name={open === "new" ? "chevu" : "chevd"} size={16} sw={3} /></button>
      {open === "new" && (
        <div className="flex flex-col gap-2">
          <input className="inp" placeholder="Course code, e.g. CS 324" value={nc.code} onChange={(e) => setNc({ ...nc, code: e.target.value })} />
          <input className="inp" placeholder="Course title" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} />
          <button type="button" className="btn sm2" disabled={busy === "add" || nc.code.trim().length < 3} onClick={typed}>Add course</button>
        </div>
      )}
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
    </div>
  );
}
