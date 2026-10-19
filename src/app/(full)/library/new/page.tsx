"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import FilePick from "@/components/FilePick";
import { PageHead } from "@/components/Sheet";

type Course = { id: string; code: string };

// Add a private handout, or share a past question with everyone.
export default function NewItem() {
  const sb = createClient();
  const router = useRouter();
  const [kind, setKind] = useState<"handout" | "paper">("handout");
  const [courses, setCourses] = useState<Course[]>([]);
  const [cid, setCid] = useState("");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [itemType, setItemType] = useState("past_question");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    if (qs.get("kind") === "paper") setKind("paper");
    if (qs.get("course")) setCid(qs.get("course")!);
    sb.from("courses").select("id, code").order("code").then(({ data }) => data && setCourses(data as Course[]));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!title.trim()) return setErr("Give it a title.");
    if (text.trim().length < 20) return setErr("Add the content: type or paste it, or upload a PDF or photo.");
    if (kind === "paper" && !cid) return setErr("Pick the course so classmates can find it.");
    setBusy(true); setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    if (kind === "handout") {
      const { data, error } = await sb.from("handouts").insert({ user_id: user.id, course_id: cid || null, title: title.trim(), extracted_text: text.trim() }).select("id").single();
      if (error) { setErr(error.message); setBusy(false); return; }
      router.replace(`/library/item/${data.id}?k=h`);
    } else {
      const { data: p } = await sb.from("profiles").select("display_name,full_name").eq("id", user.id).maybeSingle();
      const full = (p?.full_name || "").trim().split(" ");
      const uploader = p?.display_name || (full[0] ? `${full[0]}${full[1] ? " " + full[1][0] + "." : ""}` : "A classmate");
      const { data, error } = await sb.from("library_items").insert({
        uploaded_by: user.id, course_id: cid, title: title.trim(), item_type: itemType, year: year.trim() || null, content: text.trim(), uploader_name: uploader,
      }).select("id").single();
      if (error) { setErr(error.message); setBusy(false); return; }
      router.replace(`/library/item/${data.id}?k=p`);
    }
  }

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title={kind === "handout" ? "Add a handout" : "Share with the class"} back={kind === "handout" ? "/library" : "/library?tab=papers"} />
      <div className="seg">
        <button className={kind === "handout" ? "on" : ""} onClick={() => setKind("handout")}>My handout</button>
        <button className={kind === "paper" ? "on" : ""} onClick={() => setKind("paper")}>Past question</button>
      </div>
      <p className="xs mu b7">{kind === "paper" ? "Everyone on PassPal will be able to see this. Only share material you're allowed to share." : "Only you can see your handouts. Kiki can quiz you from them any time."}</p>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Title</p>
        <input className="inp" placeholder={kind === "paper" ? "CS 324 first semester exam" : "Finite automata notes"} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="flex gap-3">
        <label style={{ flex: 1 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Course{kind === "handout" ? " (optional)" : ""}</p>
          <select className="inp" value={cid} onChange={(e) => setCid(e.target.value)}>
            <option value="">{kind === "handout" ? "None" : "Pick one"}</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select></label>
        {kind === "paper" && (
          <label style={{ width: 110 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Year</p>
            <input className="inp" inputMode="numeric" placeholder="2024" maxLength={9} value={year} onChange={(e) => setYear(e.target.value)} /></label>
        )}
      </div>
      {kind === "paper" && (
        <div className="flex gap-2">
          {(["past_question", "handout", "notes"] as const).map((t) => (
            <button key={t} className={`chip${itemType === t ? " on" : ""}`} onClick={() => setItemType(t)}>{t === "past_question" ? "Past question" : t === "handout" ? "Handout" : "Notes"}</button>
          ))}
        </div>
      )}
      <div className="flex gap-2 flex-wrap">
        <FilePick label="Upload a PDF or photo" onText={(t) => setText((p) => (p ? p + "\n\n" : "") + t)} />
        <FilePick label="Snap a page" icon="camera" accept="image/*" capture onText={(t) => setText((p) => (p ? p + "\n\n" : "") + t)} />
      </div>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Content</p>
        <textarea className="inp" style={{ minHeight: 220 }} placeholder="Paste or type your notes here, or upload above and Kiki will read them in." value={text} onChange={(e) => setText(e.target.value)} /></label>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" disabled={busy} onClick={save}>{busy ? "Saving..." : kind === "handout" ? "Save handout" : "Share with the class"}</button>
    </main>
  );
}
