"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { findOrAddCourse, type Course } from "@/lib/addCourse";
import { courseColor, shortCode, type CourseStat } from "@/lib/courses";
import { PageHead, BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";

// My courses (blueprint p.20): tap a course to expand it, or open its full page.
export default function CourseList({ initial }: { initial: CourseStat[] }) {
  const sb = createClient();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(initial[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState<Course[]>([]);
  const [nc, setNc] = useState({ code: "", name: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (adding && !all.length) sb.from("courses").select("id,code,name").order("code").then(({ data }) => data && setAll(data as Course[]));
  }, [adding]); // eslint-disable-line react-hooks/exhaustive-deps

  async function uid() { return (await sb.auth.getUser()).data.user?.id; }
  async function add(courseId: string) {
    const me = await uid(); if (!me) return;
    setBusy(true);
    await sb.from("profile_courses").upsert({ profile_id: me, course_id: courseId });
    setBusy(false); setAdding(false); setOpen(courseId); router.refresh();
  }
  async function create() {
    const me = await uid(); if (!me) return;
    setBusy(true);
    const r = await findOrAddCourse(sb, me, nc.code, nc.name);
    setBusy(false);
    if (typeof r === "string") { setMsg(r); return; }
    setNc({ code: "", name: "" }); setMsg("");
    await add(r.id);
  }
  async function remove(courseId: string) {
    const me = await uid(); if (!me) return;
    await sb.from("profile_courses").delete().eq("profile_id", me).eq("course_id", courseId);
    router.refresh();
  }
  async function setExam(courseId: string, date: string) {
    const me = await uid(); if (!me) return;
    const { error } = await sb.from("profile_courses").update({ exam_date: date || null }).eq("profile_id", me).eq("course_id", courseId);
    setMsg(error ? "Exam dates need migration 004 to be run first." : "");
    if (!error) router.refresh();
  }

  const mine = new Set(initial.map((c) => c.id));
  return (
    <main className="pgf flex flex-col gap-3">
      <PageHead title="My courses" back="/me" right={<button className="chip on" style={{ height: 36 }} onClick={() => setAdding(true)}><Icon name="plus" size={15} sw={3} />Add</button>} />
      {msg && <p className="xs b8" style={{ color: "var(--tail)" }}>{msg}</p>}
      {initial.map((c, i) => {
        const col = courseColor(i);
        const isOpen = open === c.id;
        return (
          <div key={c.id} className="card" style={{ padding: 14, borderColor: isOpen ? col : undefined }}>
            <button className="flex items-center gap-3 w-full" onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}>
              <span className="ico-t f" style={{ background: isOpen ? col : `color-mix(in srgb, ${col} 16%, var(--card))`, color: isOpen ? "#fff" : col, fontWeight: 700, fontSize: 13, boxShadow: isOpen ? undefined : "none" }}>{shortCode(c.code)}</span>
              <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <p className="h3" style={{ fontSize: 15.5 }}>{c.name}</p>
                <p className="xs mu b8">{c.code}{c.exam_date ? ` · Exam ${new Date(c.exam_date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}</p>
                {!isOpen && <div className="bar thin" style={{ marginTop: 6 }}><i style={{ width: `${c.readiness}%`, background: col }} /></div>}
              </div>
              <p className="f" style={{ fontSize: 17, fontWeight: 700, color: isOpen ? col : undefined }}>{c.attempts ? `${c.readiness}%` : "–"}</p>
              <Icon name={isOpen ? "chevu" : "chevd"} size={18} sw={3} className="fa" />
            </button>
            {isOpen && (
              <div className="pop" style={{ marginTop: 12 }}>
                <p className="xs mu b8">Exam readiness{c.attempts ? "" : " (take a quiz to see it)"}</p>
                <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${c.readiness}%`, background: col }} /></div>
                <div className="grid grid-cols-4 gap-2" style={{ marginTop: 12 }}>
                  {[[c.quizzes, "Quizzes"], [c.essays, "Essays"], [c.handouts, "Handouts"], [c.papers, "Past Qs"]].map(([v, l]) => (
                    <div key={l} className="card flat text-center" style={{ padding: "8px 2px", background: "var(--bg)" }}>
                      <p className="f" style={{ fontSize: 18, fontWeight: 700 }}>{v}</p><p className="xs mu b8" style={{ fontSize: 10.5 }}>{l}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2" style={{ marginTop: 12 }}>
                  <Link href={`/practice/generate?course=${c.id}`} className="btn sm2"><Icon name="target" size={17} />Practice</Link>
                  <Link href={`/kiki?course=${c.id}`} className="btn grape sm2"><Icon name="spark" size={17} />Ask Kiki</Link>
                </div>
                <label className="flex items-center gap-3" style={{ marginTop: 10 }}>
                  <Icon name="calendar" size={18} className="mu" />
                  <span className="sm b8" style={{ flex: 1 }}>Exam date</span>
                  <input type="date" className="inp" style={{ width: 170, minHeight: 40, fontSize: 14 }} defaultValue={c.exam_date ?? ""} onChange={(e) => setExam(c.id, e.target.value)} />
                </label>
                <div className="flex items-center justify-between" style={{ marginTop: 12 }}>
                  <button className="xs b8" style={{ color: "var(--tail)" }} onClick={() => remove(c.id)}>Remove course</button>
                  <Link href={`/me/courses/${c.id}`} className="sm b9 flex items-center" style={{ color: col }}>Open course page<Icon name="chev" size={16} sw={3} /></Link>
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button className="card flat flex items-center justify-center gap-2" style={{ padding: 16, borderStyle: "dashed", color: "var(--muted)" }} onClick={() => setAdding(true)}>
        <Icon name="plus" size={18} sw={3} /><span className="b8">Add a course</span>
      </button>

      <BottomSheet open={adding} onClose={() => setAdding(false)}>
        <p className="h2">Add a course</p>
        <div className="flex gap-2 flex-wrap" style={{ marginTop: 12, maxHeight: 200, overflowY: "auto" }}>
          {all.filter((c) => !mine.has(c.id)).map((c) => <button key={c.id} className="chip" disabled={busy} onClick={() => add(c.id)} title={c.name}>{c.code}</button>)}
        </div>
        <p className="xs mu b8" style={{ margin: "16px 0 8px" }}>Not in the list? Add it</p>
        <div className="flex flex-col gap-2">
          <input className="inp" placeholder="Course code, e.g. CS 324" value={nc.code} onChange={(e) => setNc({ ...nc, code: e.target.value })} />
          <input className="inp" placeholder="Course title" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} />
          {msg && <p className="xs b8" style={{ color: "var(--tail)" }}>{msg}</p>}
          <button className="btn" disabled={busy || nc.code.trim().length < 3} onClick={create}>Add course</button>
        </div>
      </BottomSheet>
    </main>
  );
}
