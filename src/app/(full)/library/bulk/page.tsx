"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHead } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { uploadFile } from "@/lib/files";
import { putOffline } from "@/lib/offline";
import { TYPE } from "@/lib/library";
import { splitCourses } from "@/lib/classCourses";
import { prepareFile } from "@/lib/prepareFile";
import { ACCEPT } from "@/lib/read/kinds";

type Course = { id: string; code: string };
type Item = { key: string; name: string; type: string; title: string; mem: File | null; state: "waiting" | "working" | "done" | "failed"; step: string; err: string };
const KINDS = ["handout", "past_question", "notes"] as const;
const MAX_FILES = 10;
const STASH = "pp-bulk";
const sorter = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const tidy = (name: string) => name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

// What several file names have in common: "CS323 part 1", "CS323 part 2" -> "CS323".
function shared(names: string[]) {
  let p = names[0] ?? "";
  for (const n of names) while (p && !n.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
  return p.replace(/[\s(]*(part|pt|unit|chapter|week|lecture|lec|module)?[\s.(]*\d*\s*$/i, "").trim();
}

// Files are parked in the phone's storage, not memory, so ten big files don't crash a cheap phone.
async function stash(key: string, f: File) {
  try { await (await caches.open(STASH)).put(`/bulk/${key}`, new Response(f)); return null; } catch { return f; }
}
async function unstash(it: Item) {
  if (it.mem) return it.mem;
  const r = await (await caches.open(STASH)).match(`/bulk/${it.key}`);
  if (!r) throw new Error("This file is gone from the phone. Remove it and pick it again.");
  return new File([await r.blob()], it.name, { type: it.type });
}
const unstashDone = (key: string) => caches.open(STASH).then((c) => c.delete(`/bulk/${key}`)).catch(() => false);

// Add several files at once. One question: parts of one handout (one card, with the parts inside) or separate
// handouts (a normal card for each). Each file uploads on its own: if one fails, the rest carry on and it offers Retry.
export default function BulkAdd() {
  const sb = createClient();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const setId = useRef<string | null>(null);
  const firstPart = useRef(1);
  const [addingTo, setAddingTo] = useState<{ id: string; title: string } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<"set" | "separate">("set");
  const [setTitle, setSetTitle] = useState("");
  const [courses, setCourses] = useState<{ mine: Course[]; rest: Course[] }>({ mine: [], rest: [] });
  const [cid, setCid] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("handout");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    splitCourses(sb).then(setCourses);
    const to = new URLSearchParams(location.search).get("set");
    if (to) (async () => {
      const [{ data: s }, { data: last }] = await Promise.all([
        sb.from("handout_sets").select("id,title,course_id,item_type").eq("id", to).maybeSingle(),
        sb.from("handouts").select("part_no").eq("set_id", to).order("part_no", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!s) return;
      setId.current = s.id; firstPart.current = (last?.part_no ?? 0) + 1;
      setAddingTo({ id: s.id, title: s.title }); setSetTitle(s.title); setCid(s.course_id ?? ""); setKind(s.item_type as (typeof KINDS)[number]);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(list: FileList | null) {
    if (!list?.length) return;
    setErr("");
    const room = MAX_FILES - items.length;
    if (list.length > room) setErr(`You can add ${MAX_FILES} files at a time. The first ${Math.max(room, 0)} were kept.`);
    const fresh: Item[] = [];
    for (const f of Array.from(list).slice(0, Math.max(room, 0))) {
      const key = crypto.randomUUID();
      fresh.push({ key, name: f.name, type: f.type, title: tidy(f.name), mem: await stash(key, f), state: "waiting", step: "", err: "" });
    }
    const all = [...items, ...fresh].sort((a, b) => sorter.compare(a.name, b.name));
    setItems(all);
    if (file.current) file.current.value = "";
    if (cam.current) cam.current.value = "";
    if (addingTo) return;
    // Guess from the names, and suggest the course whose code appears in them.
    const names = all.map((x) => x.title);
    const common = shared(names);
    setMode(all.length > 1 && common.length >= 3 ? "set" : "separate");
    setSetTitle((t) => t || common || names[0] || "");
    setCid((c) => c || ([...courses.mine, ...courses.rest].find((x) => names.some((n) => squash(n).includes(squash(x.code))))?.id ?? ""));
  }

  const patch = (key: string, p: Partial<Item>) => setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  function move(i: number, by: number) {
    setItems((l) => { const n = [...l], j = i + by; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  }
  function remove(it: Item) { unstashDone(it.key); setItems((l) => l.filter((x) => x.key !== it.key)); }

  async function save() {
    if (busy) return;
    if (mode === "set" && !setTitle.trim()) return setErr("Give the handout a name.");
    setErr(""); setBusy(true);
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    if (mode === "set" && !setId.current) {
      const { data, error } = await sb.from("handout_sets").insert({ title: setTitle.trim(), course_id: cid || null, item_type: kind }).select("id").single();
      if (error) { setErr("Couldn't save it. Check your connection and try again."); setBusy(false); return; }
      setId.current = data.id;
    }
    const code = [...courses.mine, ...courses.rest].find((c) => c.id === cid)?.code ?? null;
    let failed = 0;
    // One file at a time, so a cheap phone copes and Kiki's picture reading stays within limits.
    for (const [i, it] of items.entries()) {
      if (it.state === "done") continue;
      patch(it.key, { state: "working", step: "Getting it ready...", err: "" });
      try {
        const p = await prepareFile(await unstash(it), sb, user.id, (step) => patch(it.key, { step }));
        patch(it.key, { step: "Uploading..." });
        const fileId = p.blob && p.mime ? await uploadFile(sb, p.blob, p.mime, p.pages) : null;
        const title = it.title.trim() || tidy(it.name);
        const { data, error } = await sb.from("handouts").insert({
          user_id: user.id, course_id: cid || null, title, item_type: kind, file_id: fileId, extracted_text: p.text || null, status: p.text ? "ready" : "no_text",
          ...(mode === "set" ? { set_id: setId.current, part_no: firstPart.current + i } : {}),
        }).select("id").single();
        if (error) throw new Error("Couldn't save it. Try again.");
        await putOffline({ id: data.id, k: "h", title, text: p.text, code, type: kind, own: true, fileId, mime: fileId ? p.mime : null, blob: fileId ? p.blob : null });
        unstashDone(it.key);
        patch(it.key, { state: "done", step: "", mem: null });
      } catch (e) {
        failed++;
        patch(it.key, { state: "failed", step: "", err: (e as Error).message || "Couldn't add this file." });
      }
    }
    setBusy(false);
    if (failed) { setErr(`${failed} ${failed === 1 ? "file" : "files"} didn't make it. The rest are safe. Tap Retry.`); return; }
    router.replace(mode === "set" ? `/library/set/${setId.current}` : "/library");
    router.refresh();
  }

  const started = items.some((x) => x.state !== "waiting");
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title={addingTo ? `Add to ${addingTo.title}` : "Add several files"} back={addingTo ? `/library/set/${addingTo.id}` : "/library/new"} />
      <input ref={file} type="file" accept={ACCEPT} multiple hidden onChange={(e) => add(e.target.files)} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => add(e.target.files)} />
      <div className="flex gap-2 flex-wrap">
        <button type="button" className="chip" disabled={busy || items.length >= MAX_FILES} onClick={() => file.current?.click()} style={{ height: 42, borderColor: "var(--grape)", color: "var(--grape)" }}><Icon name="upload" size={17} sw={2.6} />Pick files</button>
        <button type="button" className="chip" disabled={busy || items.length >= MAX_FILES} onClick={() => cam.current?.click()} style={{ height: 42, borderColor: "var(--grape)", color: "var(--grape)" }}><Icon name="camera" size={17} sw={2.6} />Snap a page</button>
      </div>
      <p className="xs mu b7" style={{ marginTop: -8 }}>Up to {MAX_FILES} files at a time: PDF, Word, PowerPoint, Excel, text or photos.</p>

      {items.length > 1 && !addingTo && (
        <div>
          <p className="sm b9" style={{ marginBottom: 8 }}>Are these parts of one handout?</p>
          <div className="seg">
            <button disabled={started} className={mode === "set" ? "on" : ""} onClick={() => setMode("set")}>Parts of one handout</button>
            <button disabled={started} className={mode === "separate" ? "on" : ""} onClick={() => setMode("separate")}>Separate handouts</button>
          </div>
        </div>
      )}
      {items.length > 0 && mode === "set" && !addingTo && (
        <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Handout name</p>
          <input className="inp" maxLength={120} placeholder="CS 323 handout" disabled={started} value={setTitle} onChange={(e) => setSetTitle(e.target.value)} /></label>
      )}

      {items.map((it, i) => (
        <div key={it.key} className="card flat flex flex-col gap-2" style={{ padding: 12, borderColor: it.state === "failed" ? "var(--tail)" : undefined }}>
          <div className="flex items-center gap-2">
            {mode === "set" && <span className="xs b9 mu" style={{ flex: "none" }}>Part {firstPart.current + i}</span>}
            <input className="inp" style={{ flex: 1, minWidth: 0, minHeight: 40, fontSize: 14 }} maxLength={120} aria-label={`Name of ${it.name}`} disabled={it.state === "done" || it.state === "working"} value={it.title} onChange={(e) => patch(it.key, { title: e.target.value })} />
            {!started && (
              <>
                <button type="button" className="ib" style={{ width: 34, height: 34 }} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevu" size={15} sw={3} /></button>
                <button type="button" className="ib" style={{ width: 34, height: 34 }} aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><Icon name="chevd" size={15} sw={3} /></button>
              </>
            )}
            {it.state !== "done" && it.state !== "working" && <button type="button" className="fa" style={{ padding: 4 }} aria-label={`Remove ${it.name}`} onClick={() => remove(it)}><Icon name="close" size={18} sw={3} /></button>}
          </div>
          {it.state === "working" && <p className="xs b8" style={{ color: "var(--p)" }}>{it.step}</p>}
          {it.state === "done" && <p className="xs b8 flex items-center gap-1" style={{ color: "var(--p)" }}><Icon name="check" size={13} sw={3} />Added</p>}
          {it.state === "failed" && <p className="xs b8" style={{ color: "var(--tail)" }}>{it.err}</p>}
        </div>
      ))}

      {items.length > 0 && !addingTo && (
        <>
          <div className="flex gap-2 flex-wrap">
            {KINDS.map((t) => <button key={t} type="button" className={`chip${kind === t ? " on" : ""}`} disabled={started} onClick={() => setKind(t)}>{TYPE[t][0]}</button>)}
          </div>
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Course (optional)</p>
            <select className="inp" value={cid} disabled={started} onChange={(e) => setCid(e.target.value)}>
              <option value="">None</option>
              {courses.mine.length > 0 && <optgroup label="Your courses">{courses.mine.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</optgroup>}
              <optgroup label="Other courses at your school">{courses.rest.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</optgroup>
            </select></label>
        </>
      )}
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      {items.length > 0 && <button className="btn" disabled={busy} onClick={save}>{busy ? "Adding your files. Keep this page open..." : items.some((x) => x.state === "failed") ? "Retry" : `Add ${items.length} ${items.length === 1 ? "file" : "files"}`}</button>}
    </main>
  );
}
