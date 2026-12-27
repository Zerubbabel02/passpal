"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import FilePick from "./FilePick";
import { BottomSheet } from "./Sheet";
import { Icon } from "./Icon";
import PartPicker, { isLong } from "./PartPicker";
import { splitCourses } from "@/lib/classCourses";

export type Source = { title: string; text: string; courseId: string; handoutId: string | null; sub: string; parts?: { id: string; title: string; text: string }[]; off?: string[];
  // A long handout (PartPicker.tsx): all its text, its parts' names, the ones picked (their text is `text`), and the ones already quizzed.
  whole?: string; names?: string[]; pick?: number[]; done?: number[] };
type Course = { id: string; code: string };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

// The chosen parts of a set, joined up.
const partsText = (parts: NonNullable<Source["parts"]>, off: string[]) => parts.filter((p) => !off.includes(p.id)).map((p) => `${p.title}\n\n${p.text}`).join("\n\n");

// Reads ?set=, ?handout=, ?paper=, ?src=session (text Kiki handed over) and ?course= to pre-fill the material.
export function useSource() {
  const sb = createClient();
  const [src, setSrc] = useState<Source>({ title: "", text: "", courseId: "", handoutId: null, sub: "" });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    const course = qs.get("course") || "";
    (async () => {
      if (qs.get("set")) {
        const [{ data: st }, { data: ps }] = await Promise.all([
          sb.from("handout_sets").select("title,course_id").eq("id", qs.get("set")!).maybeSingle(),
          sb.from("handouts").select("id,title,extracted_text").eq("set_id", qs.get("set")!).order("part_no"),
        ]);
        const parts = (ps ?? []).filter((p) => p.extracted_text).map((p) => ({ id: p.id as string, title: p.title as string, text: p.extracted_text as string }));
        if (st) setSrc({ title: st.title, text: partsText(parts, []), courseId: st.course_id ?? course, handoutId: null, sub: `${parts.length} ${parts.length === 1 ? "part" : "parts"}`, parts, off: [] });
      } else if (qs.get("handout")) {
        const { data } = await sb.from("handouts").select("id,title,extracted_text,course_id,courses(code)").eq("id", qs.get("handout")!).maybeSingle();
        if (data) setSrc({ title: data.title, text: data.extracted_text ?? "", courseId: data.course_id ?? course, handoutId: data.id, sub: one(data.courses as { code: string } | { code: string }[] | null)?.code ?? "Your handout" });
      } else if (qs.get("paper")) {
        const { data } = await sb.from("library_items").select("title,content,course_id,courses(code)").eq("id", qs.get("paper")!).maybeSingle();
        if (data) setSrc({ title: data.title, text: data.content ?? "", courseId: data.course_id ?? course, handoutId: null, sub: `${one(data.courses as { code: string } | { code: string }[] | null)?.code ?? ""} past question`.trim() });
      } else if (qs.get("src") === "session") {
        let t = "";
        try { t = sessionStorage.getItem("pp-source") || ""; } catch {}
        setSrc({ title: "From your chat with Kiki", text: t, courseId: course, handoutId: null, sub: "Kiki's explanation" });
      } else {
        setSrc((s) => ({ ...s, courseId: course }));
      }
      setReady(true);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { src, setSrc, ready };
}

// The "Source" card with a Change sheet: pick a handout, paste text, or upload a PDF or photo.
export default function SourcePicker({ src, setSrc, accent = "var(--p)" }: { src: Source; setSrc: React.Dispatch<React.SetStateAction<Source>>; accent?: string }) {
  const sb = createClient();
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<{ id: string; title: string; course_id: string | null; code: string | null }[]>([]);
  const [courses, setCourses] = useState<{ mine: Course[]; rest: Course[] }>({ mine: [], rest: [] });
  const [paste, setPaste] = useState("");

  useEffect(() => {
    splitCourses(sb).then(setCourses);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || mine.length) return;
    sb.from("handouts").select("id,title,course_id,courses(code)").order("created_at", { ascending: false }).limit(30)
      .then(({ data }) => setMine(((data ?? []) as { id: string; title: string; course_id: string | null; courses: unknown }[]).map((h) => ({ ...h, code: one(h.courses as { code: string } | { code: string }[] | null)?.code ?? null }))));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pickHandout(id: string) {
    const { data } = await sb.from("handouts").select("id,title,extracted_text,course_id,courses(code)").eq("id", id).maybeSingle();
    if (data) setSrc({ title: data.title, text: data.extracted_text ?? "", courseId: data.course_id ?? src.courseId, handoutId: data.id, sub: one(data.courses as { code: string } | { code: string }[] | null)?.code ?? "Your handout" });
    setOpen(false);
  }
  const words = src.text.trim() ? src.text.trim().split(/\s+/).length : 0;

  return (
    <>
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Source</p>
        {src.text || src.whole ? (
          <div className="card flex items-center gap-3" style={{ padding: 12, borderColor: accent }}>
            <span className="ico-t" style={{ background: "var(--sky)", color: "#fff" }}><Icon name="book" size={20} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="h3" style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{src.title || "Your notes"}</p>
              <p className="xs mu b8">{src.sub ? `${src.sub}, ` : ""}{words.toLocaleString()} words</p>
            </div>
            <button className="sm b9" style={{ color: accent }} onClick={() => setOpen(true)}>Change</button>
          </div>
        ) : (
          <button className="card flat flex items-center justify-center gap-2 w-full" style={{ padding: 18, borderStyle: "dashed", color: "var(--muted)" }} onClick={() => setOpen(true)}>
            <Icon name="plus" size={18} sw={3} /><span className="b8">Choose your notes</span>
          </button>
        )}
      </div>
      {src.parts && src.parts.length > 1 && (
        <div>
          <p className="xs mu b8" style={{ marginBottom: 6 }}>Which parts?</p>
          <div className="flex gap-2 flex-wrap">
            {src.parts.map((p, i) => {
              const off = src.off ?? [], on = !off.includes(p.id);
              return <button key={p.id} type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} title={p.title} onClick={() => {
                const next = on ? [...off, p.id] : off.filter((x) => x !== p.id);
                if (next.length === src.parts!.length) return; // at least one part stays on
                const left = src.parts!.length - next.length;
                setSrc({ ...src, off: next, text: partsText(src.parts!, next), sub: left === src.parts!.length ? `All ${left} parts` : `${left} of ${src.parts!.length} parts` });
              }}>Part {i + 1}</button>;
            })}
          </div>
        </div>
      )}
      {isLong(src) && <PartPicker src={src} setSrc={setSrc} accent={accent} />}
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Course</p>
        <select className="inp" value={src.courseId} onChange={(e) => setSrc({ ...src, courseId: e.target.value })}>
          <option value="">No course</option>
          {courses.mine.length > 0 && <optgroup label="Your courses">{courses.mine.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</optgroup>}
          <optgroup label="Other courses at your school">{courses.rest.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</optgroup>
        </select>
      </div>

      <BottomSheet open={open} onClose={() => setOpen(false)} style={{ maxHeight: "86dvh", overflowY: "auto" }}>
        <p className="h2">Choose your notes</p>
        <div className="flex gap-2 flex-wrap" style={{ marginTop: 12 }}>
          <FilePick label="Upload a file or photo" onText={(t) => { setSrc({ title: "Uploaded notes", text: t, courseId: src.courseId, handoutId: null, sub: "Upload" }); setOpen(false); }} />
          <FilePick label="Snap a page" icon="camera" accept="image/*" capture onText={(t) => { setSrc({ title: "Photo of notes", text: t, courseId: src.courseId, handoutId: null, sub: "Photo" }); setOpen(false); }} />
        </div>
        <p className="xs mu b8" style={{ margin: "14px 0 6px" }}>Or paste text</p>
        <textarea className="inp" style={{ minHeight: 110 }} placeholder="Paste a page of your notes here" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button className="btn sm2" style={{ marginTop: 8 }} disabled={paste.trim().length < 40}
          onClick={() => { setSrc({ title: "Pasted notes", text: paste.trim(), courseId: src.courseId, handoutId: null, sub: "Pasted" }); setOpen(false); }}>Use this text</button>
        {mine.length > 0 && <p className="xs mu b8" style={{ margin: "16px 0 6px" }}>My handouts</p>}
        <div className="flex flex-col gap-2">
          {mine.map((h) => (
            <button key={h.id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderColor: src.handoutId === h.id ? accent : undefined }} onClick={() => pickHandout(h.id)}>
              <Icon name="book" size={18} style={{ color: "var(--grape)" }} /><span className="sm b8" style={{ flex: 1 }}>{h.title}</span>{h.code && <span className="tag">{h.code}</span>}
            </button>
          ))}
        </div>
      </BottomSheet>
    </>
  );
}
