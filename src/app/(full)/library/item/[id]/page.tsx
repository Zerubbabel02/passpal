"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Icon, Verified } from "@/components/Icon";
import { Avatar } from "@/components/Kiki";
import { BottomSheet, PageHead } from "@/components/Sheet";
import FileView from "@/components/FileView";
import { SUPPORT_EMAIL, TYPE, VERIFIED, timeAgo } from "@/lib/library";
import { downloadFile } from "@/lib/files";
import { fileLabel } from "@/lib/fileRules";
import { getOffline, mb, putOffline, removeOffline } from "@/lib/offline";
import { dropRecent, moveRecent } from "@/lib/recent";
import StudyClock from "@/components/StudyClock";

// One library item. k=h: an item in My library (your own, or one a buddy shared with you). k=p: a School
// library item. Make a quiz or essay from it in one tap; read the original PDF or photo full screen; it opens
// offline once saved on the phone (your own items always are). The text Kiki took from the file sits behind
// "See what Kiki read", where the owner can fix it.
type Item = {
  title: string; text: string; type: string; code: string | null; courseId: string | null; at: string | null;
  fileId: string | null; mime: string | null; size: number | null;
  own: boolean; from: string | null; shareId: string | null; origin?: "school" | "buddy" | null;
  year?: string | null; session?: string | null; role?: string | null; status?: string; hiddenReason?: string | null;
  school?: string | null; dept?: string | null; level?: string | null;
};
const one = <T,>(x: unknown) => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;

export default function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const router = useRouter();
  const [k, setK] = useState<"h" | "p">("h");
  const [it, setIt] = useState<Item | null>(null);
  const [missing, setMissing] = useState<"" | "gone" | "offline">("");
  const [offline, setOffline] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [onPhone, setOnPhone] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [sheet, setSheet] = useState<"" | "share" | "delete" | "hide" | "remove" | "text">("");
  const [openNow, setOpenNow] = useState(false);
  const [mod, setMod] = useState({ rep: false, admin: false });
  const [notes, setNotes] = useState("");
  const [inSet, setInSet] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [startAt, setStartAt] = useState<number | undefined>();

  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    const kk = qs.get("k") === "p" ? "p" : "h";
    setK(kk);
    // Opened from a Library list (a course, a search): Back returns there.
    const f = qs.get("from") || "";
    if (f.startsWith("/library") && !f.startsWith("/library/")) setFrom(f);
    // From a Recent card: straight into the reader (on the saved page, or page 1 once finished).
    const read = qs.get("read") === "1";
    if (qs.get("page") === "1") setStartAt(1);
    (async () => {
      const local = await getOffline(kk, id);
      if (local) { setOnPhone(true); if (local.blob) setBlob(local.blob); if (read && local.blob) setOpenNow(true); }
      try {
        const { data: { user } } = await sb.auth.getUser();
        if (!user) throw new Error("offline");
        let item: Item | null = null;
        if (kk === "h") {
          const { data, error } = await sb.from("handouts").select("user_id,title,item_type,extracted_text,created_at,course_id,file_id,set_id,saved_from,courses(code),files(mime,size)").eq("id", id).maybeSingle();
          if (error) throw error;
          if (data) {
            const own = data.user_id === user.id;
            setInSet(data.set_id ?? null);
            let from: string | null = null, shareId: string | null = null;
            if (!own) {
              const { data: s } = await sb.from("handout_shares").select("id,from_user").eq("handout_id", id).eq("to_user", user.id).maybeSingle();
              shareId = s?.id ?? null;
              if (s) { const { data: p } = await sb.from("public_profiles").select("display_name,full_name").eq("id", s.from_user).maybeSingle(); from = p?.display_name || (p?.full_name || "").split(" ")[0] || "A buddy"; }
            }
            const f = one<{ mime: string; size: number }>(data.files);
            item = { title: data.title, text: data.extracted_text ?? "", type: data.item_type || "handout", code: one<{ code: string }>(data.courses)?.code ?? null,
              courseId: data.course_id, at: data.created_at, fileId: data.file_id, mime: f?.mime ?? null, size: f?.size ?? null, own, from, shareId,
              origin: (data.saved_from as "school" | "buddy" | null) ?? null };
          }
        } else {
          const { data, error } = await sb.from("library_items").select("title,item_type,content,year,session,uploader_role,status,hidden_reason,created_at,course_id,file_id,school_id,department_id,level,courses(code),files(mime,size)").eq("id", id).maybeSingle();
          if (error) throw error;
          if (data) {
            const f = one<{ mime: string; size: number }>(data.files);
            item = { title: data.title, text: data.content ?? "", type: data.item_type || "past_question", code: one<{ code: string }>(data.courses)?.code ?? null,
              courseId: data.course_id, at: data.created_at, fileId: data.file_id, mime: f?.mime ?? null, size: f?.size ?? null, own: false, from: null, shareId: null,
              year: data.year, session: data.session, role: data.uploader_role, status: data.status, hiddenReason: data.hidden_reason,
              school: data.school_id, dept: data.department_id, level: data.level };
            const [{ data: rep }, { data: admin }] = await Promise.all([
              sb.rpc("is_class_rep", { u: user.id, p_school: data.school_id, p_department: data.department_id, p_level: data.level }),
              sb.rpc("is_admin"),
            ]);
            setMod({ rep: !!rep, admin: !!admin });
          }
        }
        if (!item) { if (local) await removeOffline(kk, id); dropRecent([`${kk}:${id}`]); setMissing("gone"); return; }
        if (read && !local?.blob && item.fileId) downloadFile(item.fileId).then((b) => { setOpenNow(true); setBlob(b); }).catch(() => {});
        setIt(item);
        // Your own items always live on the phone too.
        if (item.own && (!local || (item.fileId && !local.blob))) keep(kk, item, local?.blob ?? null, true);
        else if (local) putOffline({ ...local, title: item.title, text: item.text, code: item.code, type: item.type });
      } catch {
        if (!local) { setMissing("offline"); return; }
        setOffline(true);
        setIt({ title: local.title, text: local.text, type: local.type || "handout", code: local.code ?? null, courseId: null, at: null, fileId: local.fileId ?? null,
          mime: local.mime ?? null, size: local.blob?.size ?? null, own: local.own, from: local.from ?? null, shareId: null });
      }
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saves the item (text and original) on this phone.
  async function keep(kk: "h" | "p", item: Item, have: Blob | null, quiet = false) {
    if (!quiet) setBusy("Saving for offline...");
    try {
      let b = have;
      if (item.fileId && !b) { b = await downloadFile(item.fileId); setBlob(b); }
      const ok = await putOffline({ id, k: kk, title: item.title, text: item.text, code: item.code, type: item.type, from: item.from, own: item.own,
        fileId: item.fileId, mime: item.mime, blob: b, origin: item.origin ?? null });
      setOnPhone(ok);
      if (!quiet) setMsg(ok ? "Saved. It opens even with no connection." : "Your phone has no space left for this.");
    } catch (e) { if (!quiet) setMsg((e as Error).message); }
    setBusy("");
  }
  async function showOriginal() {
    if (!it?.fileId) return;
    setBusy("Opening...");
    try { const b = await downloadFile(it.fileId); setOpenNow(true); setBlob(b); } catch (e) { setMsg((e as Error).message); }
    setBusy("");
  }
  // One Save: the file becomes your own copy in My library, and that copy is kept on this phone straight away,
  // so it opens with no data. Recent and the page you're on move across to the copy.
  async function saveToMine() {
    if (!it) return;
    setBusy("Saving to My library...");
    const { data, error } = k === "p" ? await sb.rpc("save_school_item", { p_item: id }) : await sb.rpc("save_shared_handout", { p_handout: id });
    if (error || !data) { setBusy(""); setMsg("Couldn't save it. Try again."); return; }
    const copy = data as string;
    try {
      const b = blob ?? (it.fileId ? await downloadFile(it.fileId) : null);
      const ok = await putOffline({ id: copy, k: "h", title: it.title, text: it.text, code: it.code, type: it.type, from: it.from, own: true,
        fileId: it.fileId, mime: it.mime, blob: b, origin: k === "p" ? "school" : "buddy" });
      if (ok && onPhone) await removeOffline(k, id); // an older "Save offline" copy of the same file
    } catch {} // the Library keeps your newest files on the phone anyway, next time it opens
    moveRecent(`${k}:${id}`, `h:${copy}`);
    setBusy("");
    router.push(`/library/item/${copy}?k=h`);
  }
  async function del() {
    setBusy("Deleting...");
    const { error } = await sb.from("handouts").delete().eq("id", id);
    setBusy(""); setSheet("");
    if (error) { setMsg("Couldn't delete it. Check your connection and try again."); return; }
    await removeOffline("h", id);
    dropRecent([`h:${id}`]);
    router.push("/library");
    router.refresh();
  }
  async function leaveShare() {
    if (it?.shareId) await sb.from("handout_shares").delete().eq("id", it.shareId);
    await removeOffline("h", id);
    dropRecent([`h:${id}`]);
    router.push("/library");
  }
  async function moderate(action: "hide" | "restore" | "remove", reason = "") {
    setBusy("Working...");
    const r = await fetch("/api/school-library/moderate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, reason }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(""); setSheet("");
    if (!r) { setMsg("Couldn't reach PassPal. Check your connection and try again."); return; }
    if (!r.ok) { setMsg(j.error || "Couldn't do that. Try again."); return; }
    setIt((x) => (x ? { ...x, status: j.status, hiddenReason: reason || null } : x));
    setMsg(action === "hide" ? "Hidden. Students in this class can't see it now." : action === "restore" ? "Restored for the class." : "Removed.");
  }
  // Your own item's text (what Kiki quizzes you on): typed notes, or a fix to what Kiki read from the file.
  async function saveText(raw: string) {
    const text = raw.trim();
    if (text.length < 20) return "Write a little more so Kiki has something to quiz you on.";
    const { error } = await sb.from("handouts").update({ extracted_text: text, status: "ready" }).eq("id", id);
    if (error) return "Couldn't save it. Check your connection and try again.";
    setIt((x) => (x ? { ...x, text } : x));
    if (onPhone) getOffline("h", id).then((l) => l && putOffline({ ...l, text }));
    return "";
  }
  async function addNotes() { const e = await saveText(notes); if (e) setMsg(e); }

  const back = from || (k === "p" ? "/library?tab=school" : "/library");
  if (missing) return (
    <main className="pgf"><PageHead title="" back={back} />
      <p className="mu text-center" style={{ marginTop: 60 }}>{missing === "offline"
        ? "You're offline, and this item isn't saved on this device. Open it again when you're connected."
        : "This item was deleted, hidden, or it isn't shared with you."}</p>
      {missing === "offline" && <button className="btn sec" style={{ maxWidth: 220, margin: "18px auto 0" }} onClick={() => location.reload()}>Try again</button>}
    </main>
  );
  if (!it) return <main className="pgf flex flex-col gap-4"><PageHead title="" back={back} /><div className="shim" style={{ height: 60, borderRadius: 18 }} /><div className="shim" style={{ height: 320, borderRadius: 24 }} /></main>;

  const [label, tc] = TYPE[it.type] ?? TYPE.handout;
  const q = `${k === "p" ? `paper=${id}` : `handout=${id}`}${it.courseId ? `&course=${it.courseId}` : ""}`;
  const words = it.text.trim() ? it.text.trim().split(/\s+/).length : 0;
  const by = k === "p" ? (it.role && VERIFIED[it.role]) || "Shared by a student" : it.own ? (it.origin === "school" ? "Saved from School library" : it.origin === "buddy" ? "Saved from a buddy" : "In your library") : `Shared by ${it.from || "a buddy"}`;
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="" back={back} right={it.own && !offline ? (
        <button className="chip" onClick={() => setSheet("share")}><Icon name="share" size={16} sw={2.6} />Share</button>) : undefined} />
      <div>
        <div className="flex gap-2 flex-wrap">
          <span className={`tag ${tc}`}>{label}</span>
          {it.code && <span className="tag g">{it.code}</span>}
          {(it.year || it.session) && <span className="tag">{it.year || it.session}</span>}
          {it.status === "hidden" && <span className="tag r">Hidden from the class</span>}
          {onPhone && <span className="tag g"><Icon name="check" size={11} sw={3.2} />Saved offline</span>}
        </div>
        <h1 className="h1" style={{ fontSize: 27, marginTop: 10 }}>{it.title}</h1>
        {inSet && <Link href={`/library/set/${inSet}`} className="xs b8" style={{ color: "var(--p)", display: "block", marginTop: 6 }}>Part of a set. See all parts</Link>}
        <div className="flex items-center gap-2" style={{ marginTop: 8 }}>
          {k === "p" && it.role && VERIFIED[it.role] ? <Verified size={19} /> : !it.own && <Avatar name={it.from || "?"} size={22} bg="var(--sky)" />}
          <p className="xs mu b8">{k === "p" && it.role && VERIFIED[it.role] ? <span className="vlabel">{by}</span> : by}{it.at ? ` · ${timeAgo(it.at)}` : ""}{words ? ` · ${words.toLocaleString()} words` : ""}</p>
        </div>
        {it.status === "hidden" && it.hiddenReason && <p className="xs b8" style={{ marginTop: 6, color: "var(--tail)" }}>Reason: {it.hiddenReason}</p>}
      </div>

      {words > 0 ? (
        <div className="flex gap-3">
          <Link href={`/practice/generate?${q}`} className="btn"><Icon name="target" size={20} />Make a quiz</Link>
          <Link href={`/practice/essay?${q}`} className="btn grape"><Icon name="pencil" size={20} />Essay</Link>
        </div>
      ) : it.own && !offline ? (
        <div className="card flat flex flex-col gap-2" style={{ padding: 14 }}>
          <p className="sm b8">Kiki can&apos;t read this file yet, so there&apos;s nothing to quiz you on.</p>
          <p className="xs mu b7">Type the key points below and Kiki will use them.</p>
          <textarea className="inp" style={{ minHeight: 110 }} placeholder="Key points, definitions, formulas..." value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className="btn sm2" onClick={addNotes}>Save notes</button>
        </div>
      ) : (
        <p className="xs mu b7">There&apos;s no text in this item yet, so Kiki can&apos;t make a quiz from it.</p>
      )}

      <StudyClock source="read" />
      {/* The original file */}
      {it.fileId && it.mime && (blob ? (
        <FileView blob={blob} mime={it.mime} title={it.title} readKey={`${k}:${id}`} startOpen={openNow} startPage={startAt} kind={it.type} text={it.text}
          quizHref={words > 0 && !offline ? `/practice/generate?${q}` : null} onKikiText={words > 0 ? () => setSheet("text") : undefined} />
      ) : offline ? (
        <p className="xs mu b7">The original isn&apos;t saved offline. Open it again when you&apos;re online.</p>
      ) : (
        <button className="card flex items-center gap-3" style={{ padding: 14, width: "100%" }} onClick={showOriginal} disabled={!!busy}>
          <span className="ico-t" style={{ width: 42, height: 42, background: it.mime === "application/pdf" ? "var(--tail)" : it.mime.startsWith("image/") ? "var(--sky)" : "var(--grape)", color: "#fff" }}>
            <Icon name={it.mime.startsWith("image/") ? "image" : "book"} size={20} /></span>
          <span style={{ flex: 1, textAlign: "left" }}><span className="sm b8 fx" style={{ display: "block" }}>{it.mime === "application/pdf" || it.mime.startsWith("image/") ? "Read" : "Get"} the original {fileLabel(it.mime).replace(/^Photo$/, "photo")}</span>
            <span className="xs mu b7">{it.size ? mb(it.size) : ""}</span></span>
          <Icon name="chev" size={18} sw={3} className="fa" />
        </button>
      ))}

      {words > 0 && (it.fileId ? (
        <button className="flex items-center gap-2 xs b9" style={{ color: "var(--p)", alignSelf: "flex-start", padding: "2px 0" }} onClick={() => setSheet("text")}>
          <Icon name="eye" size={16} sw={2.6} />See what Kiki read{it.own && !offline ? " (and fix it)" : ""}
        </button>
      ) : (
        <div className="card" style={{ padding: 16, borderRadius: 22 }}>
          <div className="flex items-center justify-between gap-2">
            <p className="h3">{it.own ? "Your notes" : "Text"}</p>
            {it.own && !offline && <button className="chip" style={{ height: 32 }} onClick={() => setSheet("text")}><Icon name="pencil" size={14} sw={2.6} />Edit</button>}
          </div>
          <p className="sm" style={{ whiteSpace: "pre-wrap", lineHeight: 1.55, wordBreak: "break-word", marginTop: 10 }}>{it.text}</p>
        </div>
      ))}

      {busy && <p className="xs mu b8">{busy}</p>}
      {msg && <p className="xs b8" style={{ color: "var(--p)" }}>{msg}</p>}

      {!offline && (
        <div className="flex flex-col gap-2">
          {!it.own && (it.status ?? "active") === "active" && (
            <>
              <button className="btn sec" onClick={saveToMine} disabled={!!busy}><Icon name="plus" size={19} sw={3} />Save to My library</button>
              <p className="xs mu b7 text-center">It goes into your account, and it opens with no data on this phone.</p>
            </>
          )}
          {it.shareId && <button className="btn sec" style={{ color: "var(--tail)" }} onClick={leaveShare}>Remove from my list</button>}
          {it.own && <button className="btn sec" style={{ color: "var(--tail)" }} onClick={() => setSheet("delete")}><Icon name="trash" size={19} />Delete</button>}
          {k === "p" && (mod.rep || mod.admin) && it.status === "active" && (
            <button className="btn sec" style={{ color: "var(--tail)" }} onClick={() => setSheet("hide")}><Icon name="eye" size={19} />Hide from the class</button>
          )}
          {k === "p" && mod.admin && it.status === "hidden" && <button className="btn sec" onClick={() => moderate("restore")}>Restore for the class</button>}
          {k === "p" && mod.admin && it.status !== "removed" && <button className="btn sec" style={{ color: "var(--tail)" }} onClick={() => setSheet("remove")}>Remove for good</button>}
        </div>
      )}

      {k === "p" && <Takedown />}

      <BottomSheet open={sheet === "delete"} onClose={() => setSheet("")}>
        <p className="h2">Delete this for good?</p>
        <p className="sm mu b7" style={{ margin: "8px 0 18px" }}>Buddies you shared it with lose it too, unless they saved their own copy.</p>
        <div className="flex gap-2"><button className="btn sec" onClick={() => setSheet("")}>Keep it</button><button className="btn tail" disabled={!!busy} onClick={del}>{busy || "Delete"}</button></div>
      </BottomSheet>
      <ReasonSheet open={sheet === "hide"} title="Hide from the class?" body="Students in this class stop seeing it at once. Admins can restore it."
        cta="Hide it" onClose={() => setSheet("")} onDone={(r) => moderate("hide", r)} />
      <ReasonSheet open={sheet === "remove"} title="Remove for good?" body="It leaves the School library for everyone. Copies students saved stay with them."
        cta="Remove" onClose={() => setSheet("")} onDone={(r) => moderate("remove", r)} />
      {it.own && <ShareSheet open={sheet === "share"} handoutId={id} title={it.title} onClose={() => setSheet("")} />}
      <KikiTextSheet open={sheet === "text"} text={it.text} fromFile={!!it.fileId} canEdit={it.own && !offline && k === "h"} onClose={() => setSheet("")} onSave={saveText} />
    </main>
  );
}

// "What Kiki read": the text Kiki took from the file (or your notes), which quizzes and essays are made from.
// The owner can fix words or formulas that came out wrong.
function KikiTextSheet({ open, text, fromFile, canEdit, onClose, onSave }: {
  open: boolean; text: string; fromFile: boolean; canEdit: boolean; onClose: () => void; onSave: (t: string) => Promise<string>;
}) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(text);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<[string, boolean]>(["", false]);
  useEffect(() => { if (open) { setV(text); setEdit(!fromFile && canEdit); setMsg(["", false]); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    setBusy(true);
    const e = await onSave(v);
    setBusy(false);
    if (e) { setMsg([e, true]); return; }
    if (fromFile) { setEdit(false); setMsg(["Saved. New quizzes use the fixed text.", false]); } else onClose();
  }
  return (
    <BottomSheet open={open} onClose={onClose} style={{ maxHeight: "min(94dvh, 860px)" }}>
      <div className="flex items-center justify-between gap-2">
        <p className="h2">{fromFile ? "What Kiki read" : "Your notes"}</p>
        {canEdit && !edit && <button className="chip" style={{ height: 34 }} onClick={() => { setEdit(true); setMsg(["", false]); }}><Icon name="pencil" size={14} sw={2.6} />Fix the text</button>}
      </div>
      <p className="xs mu b7" style={{ margin: "6px 0 12px", lineHeight: 1.45 }}>
        {fromFile ? "Kiki took this text from the file. Your quizzes and essay questions are made from it." : "Kiki makes your quizzes and essay questions from these notes."}
        {fromFile && (canEdit ? " If a word or formula came out wrong, fix it here." : " Only the person who added it can change it.")}
      </p>
      {edit ? (
        <>
          <textarea className="inp" style={{ minHeight: "46dvh", lineHeight: 1.5, fontSize: 15 }} value={v} onChange={(e) => setV(e.target.value)} aria-label="Text" />
          {msg[0] && <p className="xs b8" style={{ marginTop: 8, color: msg[1] ? "var(--tail)" : "var(--p)" }}>{msg[0]}</p>}
          <div className="flex gap-2" style={{ marginTop: 12 }}>
            <button className="btn sec" onClick={() => (fromFile ? (setEdit(false), setV(text)) : onClose())}>Cancel</button>
            <button className="btn" disabled={busy || v.trim() === text.trim()} onClick={save}>{busy ? "Saving..." : "Save"}</button>
          </div>
        </>
      ) : (
        <>
          {msg[0] && <p className="xs b8" style={{ marginBottom: 8, color: msg[1] ? "var(--tail)" : "var(--p)" }}>{msg[0]}</p>}
          <div className="card flat" style={{ padding: 14, maxHeight: "62dvh", overflowY: "auto" }}>
            <p className="sm" style={{ whiteSpace: "pre-wrap", lineHeight: 1.55, wordBreak: "break-word" }}>{text}</p>
          </div>
        </>
      )}
    </BottomSheet>
  );
}

function ReasonSheet({ open, title, body, cta, onClose, onDone }: { open: boolean; title: string; body: string; cta: string; onClose: () => void; onDone: (reason: string) => void }) {
  const [r, setR] = useState("");
  return (
    <BottomSheet open={open} onClose={onClose}>
      <p className="h2">{title}</p>
      <p className="sm mu b7" style={{ margin: "8px 0 12px" }}>{body}</p>
      <textarea className="inp" style={{ minHeight: 90 }} maxLength={300} placeholder="Why? (e.g. the lecturer asked for it to be taken down)" value={r} onChange={(e) => setR(e.target.value)} />
      <div className="flex gap-2" style={{ marginTop: 14 }}><button className="btn sec" onClick={onClose}>Cancel</button>
        <button className="btn tail" disabled={r.trim().length < 3} onClick={() => onDone(r.trim())}>{cta}</button></div>
    </BottomSheet>
  );
}

// Lecturers and authors ask PassPal directly; students can't report items.
function Takedown() {
  const [copied, setCopied] = useState(false);
  return (
    <p className="xs mu b7" style={{ lineHeight: 1.5 }}>
      Lecturer or author? If this is your material and you want it taken down, email{" "}
      <button className="b9" style={{ color: "var(--p)" }} onClick={() => navigator.clipboard?.writeText(SUPPORT_EMAIL).then(() => setCopied(true)).catch(() => {})}>{SUPPORT_EMAIL}</button>
      {copied ? " (copied)" : ""}.
    </p>
  );
}

// Pick buddies to share with. Only they see it; you can stop sharing any time.
function ShareSheet({ open, handoutId, title, onClose }: { open: boolean; handoutId: string; title: string; onClose: () => void }) {
  const sb = createClient();
  const [buddies, setBuddies] = useState<{ id: string; name: string; avatar: string | null }[] | null>(null);
  const [already, setAlready] = useState<Map<string, string>>(new Map());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!open) return;
    setMsg(""); setSel(new Set());
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const [{ data: fr }, { data: sh }] = await Promise.all([
        sb.from("friendships").select("requester,addressee").eq("status", "accepted").or(`requester.eq.${user.id},addressee.eq.${user.id}`),
        sb.from("handout_shares").select("id,to_user").eq("handout_id", handoutId),
      ]);
      const ids = (fr ?? []).map((f) => (f.requester === user.id ? f.addressee : f.requester));
      const { data: ps } = ids.length ? await sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids) : { data: [] };
      setBuddies((ps ?? []).map((p) => ({ id: p.id, name: p.display_name || (p.full_name || "").split(" ")[0] || "Buddy", avatar: p.avatar_url })).sort((a, b) => a.name.localeCompare(b.name)));
      setAlready(new Map((sh ?? []).map((s) => [s.to_user, s.id])));
    })();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    setBusy(true); setMsg("");
    const r = await fetch("/api/library/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handoutId, to: [...sel] }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r) { setMsg("Couldn't reach PassPal. Check your connection and try again."); return; }
    if (!r.ok) { setMsg(j.error || "Couldn't share it. Try again."); return; }
    setAlready((m) => { const n = new Map(m); sel.forEach((id) => n.set(id, "new")); return n; });
    setSel(new Set());
    setMsg(`Shared with ${j.shared} ${j.shared === 1 ? "buddy" : "buddies"}. They'll get a notification.`);
  }
  async function unshare(to: string) {
    await sb.from("handout_shares").delete().eq("handout_id", handoutId).eq("to_user", to);
    setAlready((m) => { const n = new Map(m); n.delete(to); return n; });
  }

  return (
    <BottomSheet open={open} onClose={onClose} style={{ maxHeight: "min(88dvh, 700px)" }}>
      <p className="h2">Share with buddies</p>
      <p className="sm mu b7" style={{ margin: "6px 0 12px" }}>Only the buddies you pick will see &ldquo;{title}&rdquo;. Nobody else can.</p>
      {buddies === null && <div className="shim" style={{ height: 120, borderRadius: 16 }} />}
      {buddies?.length === 0 && <p className="sm mu b7" style={{ padding: "8px 0 14px" }}>Add study buddies first (Profile, then Study buddies), then you can share with them.</p>}
      <div className="flex flex-col">
        {buddies?.map((b) => {
          const shared = already.has(b.id), on = sel.has(b.id);
          return (
            <div key={b.id} className="pick-row" style={{ minHeight: 56 }}>
              <Avatar url={b.avatar} name={b.name} size={36} />
              <span className="b8 fx" style={{ flex: 1 }}>{b.name}</span>
              {shared ? <button className="chip" style={{ height: 32 }} onClick={() => unshare(b.id)}>Shared · Stop</button>
                : <button className={`chip${on ? " on" : ""}`} style={{ height: 32 }} aria-pressed={on}
                    onClick={() => setSel((s) => { const n = new Set(s); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n; })}>{on ? "Selected" : "Pick"}</button>}
            </div>
          );
        })}
      </div>
      {msg && <p className="xs b8" style={{ color: "var(--p)", marginTop: 10 }}>{msg}</p>}
      <button className="btn" style={{ marginTop: 16 }} disabled={busy || !sel.size} onClick={send}>{busy ? "Sharing..." : `Share${sel.size ? ` with ${sel.size}` : ""}`}</button>
    </BottomSheet>
  );
}
