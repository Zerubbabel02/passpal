"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { levelLabel } from "@/lib/levels";
import { classCourses, uniqueCourses } from "@/lib/classCourses";

export type Asked = { id: string; code: string; name: string | null; kinds: Record<string, number>; people: number; mine: string[] };
export const WHAT: [string, string, string][] = [["handout", "Handouts", "handout"], ["past_question", "Past questions", "past question"], ["notes", "Notes", "notes"]];
const names = (kinds: string[]) => WHAT.filter(([k]) => kinds.includes(k)).map(([, , n], i) => (i ? n : n[0].toUpperCase() + n.slice(1))).join(", ");
type C = { id: string; code: string; name: string };

// "Ask for files" in the School library: the courses of the student's own class and level, as many as they like, and
// what they need for them. The class rep sees how many classmates want each one, and everyone who asked hears when it arrives.
export default function AskFiles({ level, empty, hasRep }: { level: string; empty: boolean; hasRep: boolean }) {
  const sb = createClient();
  const [asked, setAsked] = useState<Asked[] | null>(null); // null = not loaded, or not switched on yet
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<C[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [kinds, setKinds] = useState<string[]>(["handout"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = () => fetch("/api/school-library/request").then((r) => r.json()).then((j) => setAsked(j.on ? j.courses : null)).catch(() => {});
  useEffect(() => { load(); }, [level]);

  async function show() {
    setErr(""); setOpen(true);
    if (list) return;
    const [cls, mine] = await Promise.all([classCourses(sb), sb.from("profile_courses").select("courses(id,code,name)")]);
    const own = ((mine.data ?? []) as { courses: C | C[] | null }[]).map((x) => (Array.isArray(x.courses) ? x.courses[0] : x.courses)).filter((c): c is C => !!c);
    setList(uniqueCourses([...cls.filter((c) => c.level === level), ...own]).map((c) => ({ id: c.id, code: c.code, name: c.name })).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })));
  }
  async function send(body: object) {
    setBusy(true); setErr("");
    const r = await fetch("/api/school-library/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) { setErr(j?.error || "That didn't go through. Check your connection and try again."); return; }
    setSel(new Set()); setOpen(false);
    load();
  }

  if (!asked) return empty ? (
    <div className="text-center" style={{ padding: "26px 16px 6px" }}>
      <div className="flex justify-center"><Kiki mood="sleep" size={120} /></div>
      <p className="h2" style={{ marginTop: 10 }}>No files for your class yet</p>
      <p className="mu b7" style={{ marginTop: 6 }}>When your class rep adds handouts and past questions, they appear here.</p>
    </div>
  ) : null;

  const mine = asked.filter((c) => c.mine.length);
  const all = !!list?.length && list.every((c) => sel.has(c.id));
  const already = (id: string) => { const m = asked.find((a) => a.id === id)?.mine ?? []; return kinds.length > 0 && kinds.every((k) => m.includes(k)); };
  return (
    <>
      {empty && !mine.length ? (
        <div className="text-center" style={{ padding: "26px 16px 6px" }}>
          <div className="flex justify-center"><Kiki mood="sleep" size={120} /></div>
          <p className="h2" style={{ marginTop: 10 }}>No files for your class yet</p>
          <p className="mu b7" style={{ margin: "6px 0 18px" }}>{hasRep ? "Ask for what you need. Your class rep gets a message." : "Ask for what you need. Your class has no rep yet, so your request waits for one."}</p>
          <button className="btn" onClick={show}>Ask for files</button>
        </div>
      ) : (
        <button className="card flat flex items-center gap-3 w-full" style={{ marginTop: 14, padding: "10px 14px", borderStyle: "dashed", textAlign: "left" }} onClick={show}>
          <span style={{ flex: 1, minWidth: 0 }}><span className="sm b9 fx" style={{ display: "block" }}>{mine.length ? "Ask for more files" : "Can't find what you need?"}</span><span className="xs mu b7">Ask for handouts, past questions or notes for your courses</span></span>
          <Icon name="plus" size={20} sw={3} style={{ color: "var(--p)" }} />
        </button>
      )}

      {mine.length > 0 && (
        <section style={{ marginTop: 14 }}>
          <h2 className="h3">You asked for</h2>
          <div className="card" style={{ marginTop: 8, padding: 0, overflow: "hidden", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))" }}>
            {mine.map((c, i) => (
              <div key={c.id} className="flex items-center gap-3" style={{ padding: "9px 6px 9px 14px", borderTop: i ? "2px solid var(--cb)" : undefined }}>
                <span style={{ flex: 1, minWidth: 0 }}><span className="sm b9" style={{ display: "block" }}>{c.code}: {names(c.mine).toLowerCase()}</span>
                  <span className="xs mu b7">{c.people > 1 ? `${c.people - 1} classmate${c.people === 2 ? " wants" : "s want"} files for it too.` : "You're the first to ask."}</span></span>
                <button className="fa" style={{ width: 44, height: 44, display: "grid", placeItems: "center", flex: "none" }} disabled={busy} aria-label={`Take back ${c.code}`} onClick={() => send({ cancel: c.id })}><Icon name="close" size={16} sw={3} /></button>
              </div>
            ))}
          </div>
          <p className="xs mu b7" style={{ marginTop: 8, lineHeight: 1.45 }}>We&apos;ll tell you when they arrive. {hasRep ? "" : "Your class has no rep yet. "}While you wait, <Link href="/practice/generate?topic=" className="b9" style={{ color: "var(--p)" }}>Kiki can quiz you on any topic</Link>.</p>
        </section>
      )}
      {err && !open && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}

      <BottomSheet open={open} onClose={() => setOpen(false)}>
        <p className="h2">Ask for files</p>
        <p className="sm mu b7" style={{ margin: "4px 0 14px" }}>Tick as many as you need.</p>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>What do you need?</p>
        <div className="flex gap-2 flex-wrap">{WHAT.map(([k, l]) => (
          <button key={k} className={`chip${kinds.includes(k) ? " on" : ""}`} style={{ height: 44 }} aria-pressed={kinds.includes(k)} onClick={() => setKinds((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))}>{kinds.includes(k) && <Icon name="check" size={14} sw={3.6} />}{l}</button>
        ))}</div>
        <div className="flex items-center justify-between" style={{ margin: "14px 0 6px" }}>
          <p className="xs mu b8">Your {levelLabel(level)} courses</p>
          {!!list?.length && <button className="xs b9 tap" style={{ color: "var(--p)" }} onClick={() => setSel(all ? new Set() : new Set(list.map((c) => c.id)))}>{all ? "Clear all" : "Tick all"}</button>}
        </div>
        <div className="flex flex-col gap-2" style={{ maxHeight: "42vh", overflowY: "auto" }}>
          {!list && <div className="shim" style={{ height: 120, borderRadius: 16 }} />}
          {list?.length === 0 && <p className="sm mu b7">Your class has no courses yet. <Link href="/me/courses" className="b9" style={{ color: "var(--p)" }}>Add your courses</Link> first.</p>}
          {list?.map((c) => {
            const on = sel.has(c.id), had = already(c.id);
            return (
              <button key={c.id} className="card flat ptk" aria-pressed={on} disabled={had} style={{ ["--c" as string]: "var(--p)", opacity: had ? 0.75 : 1 }}
                onClick={() => setSel((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}>
                <span className="ptk-c">{on && !had && <Icon name="check" size={15} sw={3.6} />}</span>
                <span style={{ flex: 1, minWidth: 0 }}><span className="sm b9 ptk-t">{c.code}</span>{c.name && <span className="xs mu b7 ptk-t">{c.name}</span>}</span>
                {had && <span className="tag g">Asked</span>}
              </button>
            );
          })}
        </div>
        {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 10 }}>{err}</p>}
        <button className="btn" style={{ marginTop: 14 }} disabled={busy || !kinds.length || !sel.size} onClick={() => send({ courses: [...sel], kinds })}>
          {busy ? "Sending..." : !kinds.length ? "Pick what you need" : !sel.size ? "Tick your courses" : `Ask for ${sel.size} ${sel.size === 1 ? "course" : "courses"}`}</button>
      </BottomSheet>
    </>
  );
}
