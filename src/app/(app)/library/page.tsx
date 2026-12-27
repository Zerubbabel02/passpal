"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AskFiles from "@/components/AskFiles";
import { createClient } from "@/lib/supabase/client";
import { Icon, Verified } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { BottomSheet } from "@/components/Sheet";
import { TYPE, VERIFIED, timeAgo } from "@/lib/library";
import { loadDepartments, type Department } from "@/lib/schools";
import type { TeamMember } from "@/lib/classRep";
import { downloadFile } from "@/lib/files";
import { FILE_TYPES, fileLabel } from "@/lib/fileRules";
import { listOffline, offlineKeys, putOffline, removeOffline, type OfflineItem } from "@/lib/offline";
import { dropRecent, finished, moveRecent, recentList, type RecentItem } from "@/lib/recent";
import { levelLabel, levelsFor } from "@/lib/levels";

type Origin = "school" | "buddy" | null;
type Row = {
  id: string; k?: "h" | "p"; title: string; type: string; code: string | null; courseId?: string | null; courseName?: string | null; at: string; fileMime: string | null;
  from?: string | null; year?: string | null; session?: string | null; role?: string | null; hidden?: boolean;
  fileId?: string | null; setId?: string | null; parts?: number; partIds?: string[]; search?: string;
  origin?: Origin; copiedFrom?: string | null; sharedBy?: string | null;
  mine?: string | null; // a buddy's file: your own saved copy of it
  phone?: boolean;      // only on this phone (kept with the older Save offline button)
};
// "Anto", "Anto and Favour", "Anto and 2 others".
const names = (l: string[]) => (l.length <= 1 ? l[0] ?? "a buddy" : l.length === 2 ? `${l[0]} and ${l[1]}` : `${l[0]} and ${l.length - 1} others`);
type Me = { id: string; school: string | null; schoolShort: string | null; dept: string | null; deptName: string | null; level: string | null; kind: string | null };
type Role = { role: string; department_id: string; level: string };
// Supabase returns a joined row as an object or a one-item list, depending on the relationship.
const one = <T,>(x: unknown) => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;
const KINDS = ["past_question", "handout", "notes"] as const;
const PLURAL: Record<string, [string, string]> = { past_question: ["past question", "past questions"], handout: ["handout", "handouts"], notes: ["note", "notes"] };
const TABNAME: Record<string, string> = { past_question: "Past questions", handout: "Handouts", notes: "Notes" };
// Text colour for each kind (TYPE's colour is for the icon tile).
const INK: Record<string, string> = { past_question: "var(--sky-d)", handout: "var(--grape-d)", notes: "var(--gold-t)" };
const WEEK = 7 * 864e5;
const here = () => (typeof location === "undefined" ? "/library" : location.pathname + location.search);
const itemHref = (id: string, k: "h" | "p") => `/library/item/${id}?k=${k}&from=${encodeURIComponent(here())}`;

// Library: My library (private: what you uploaded, saved from the School library, or got from buddies) and the
// School library (official handouts and past questions for your class, added only by class reps and admins).
// Both open on short lists: the School library on its courses (tap one for its files by type and year), My library
// on three sections by where each file came from. Typing in search shows matching files as one plain list.
// My library works offline: your own items are saved on the phone automatically.
// Who you are and your lists as last shown, kept while the app stays open: coming back shows them at once and fresh data replaces them.
let lastMe: Me | null = null;
let lastList: { uid: string; own: Row[]; shared: Row[]; sets: [string, { id: string; title: string; item_type: string }][] } | null = null;
let lastItems: { key: string; rows: Row[] } | null = null;

export default function Library() {
  const sb = createClient();
  const [tab, setTab] = useState<"mine" | "school">("mine");
  const [me, setMe] = useState<Me | null>(null);
  const [q, setQ] = useState("");
  const [offline, setOffline] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState<{ dept: string; level: string } | null>(null);
  // The open course ("shelf"), kept in the address (?c=) so Back from a file returns to it: a course id in the School
  // library, a course code in My library.
  const [shelf, setShelf] = useState<string | null>(null);
  const pushed = useRef(false);

  // The address is the source of truth for the tab and the open course (opening a course, phone back, the tab bar).
  const fromUrl = useCallback((s: string) => {
    const qs = new URLSearchParams(s);
    setTab(qs.get("tab") === "school" ? "school" : "mine");
    setShelf(qs.get("c"));
    if (!qs.get("c")) pushed.current = false;
  }, []);
  const nav = useMemo(() => ({
    open(url: string) { history.pushState(null, "", url); pushed.current = true; scrollTo(0, 0); },
    // Back to the list: undo our own step if we made one, otherwise (opened from a file's Back) just change the address.
    close(url: string) { if (pushed.current) { pushed.current = false; history.back(); } else history.replaceState(null, "", url); },
  }), []);
  function switchTab(t: "mine" | "school") {
    if (t === tab) return;
    history.replaceState(null, "", t === "school" ? "/library?tab=school" : "/library");
  }

  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    // A class rep's dashboard links straight to their class (?dept=...&level=...).
    if (qs.get("dept") && /^\d{3}$/.test(qs.get("level") || "")) setPick({ dept: qs.get("dept")!, level: qs.get("level")! });
    offlineKeys().then(setSaved);
    (async () => {
      // No connection (or it dropped): show what's saved on the phone.
      if (!navigator.onLine) { setOffline(true); return; }
      // Read from this phone's saved session, so no trip to the server before the list can load.
      const { data: { session }, error: noSession } = await sb.auth.getSession();
      const user = session?.user;
      if (!user) { if (noSession) setOffline(true); return; }
      if (lastMe?.id === user.id) setMe(lastMe);
      const { data: p, error } = await sb.from("profiles").select("school_id,department_id,level,schools!profiles_school_id_fkey(short,kind),departments!profiles_department_id_fkey(name)")
        .eq("id", user.id).maybeSingle();
      if (error) { setOffline(true); return; }
      const fresh: Me = { id: user.id, school: p?.school_id ?? null, schoolShort: one<{ short: string }>(p?.schools)?.short ?? null,
        dept: p?.department_id ?? null, deptName: one<{ name: string }>(p?.departments)?.name ?? null, level: p?.level ?? null, kind: one<{ kind: string }>(p?.schools)?.kind ?? null };
      lastMe = fresh;
      setMe((cur) => (JSON.stringify(cur) === JSON.stringify(fresh) ? cur : fresh));
    })().catch(() => setOffline(true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const notice = offline && (
    <div className="card flat flex items-center gap-2" style={{ marginTop: 12, padding: "10px 12px", borderColor: "var(--gold)" }}>
      <Icon name="wifi" size={18} style={{ color: "var(--gold-d)" }} />
      <p className="xs b8" style={{ flex: 1 }}>You&apos;re offline. Showing what&apos;s saved on this device.</p>
    </div>
  );
  return (
    <main className="pg">
      <Suspense fallback={null}><UrlWatch onChange={fromUrl} /></Suspense>
      {!shelf && (
        <>
          <div className="flex items-center justify-between">
            <h1 className="h1">Library</h1>
            {tab === "mine" && (
              <Link href="/library/new" className="av" aria-label="Add to My library"
                style={{ width: 44, height: 44, background: "var(--p)", color: "var(--onp)", boxShadow: "0 3px 0 var(--pd)" }}><Icon name="plus" size={24} sw={3} /></Link>
            )}
          </div>
          <div className="seg" style={{ marginTop: 12 }}>
            <button className={tab === "mine" ? "on" : ""} onClick={() => switchTab("mine")}>My library</button>
            <button className={tab === "school" ? "on" : ""} onClick={() => switchTab("school")}>School library</button>
          </div>
          {notice}
          <div className="relative" style={{ marginTop: 12 }}>
            <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
            <input className="inp" style={{ paddingLeft: 40 }} placeholder={tab === "mine" ? "Search your files" : "Search by title, course or year"} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!q.trim() && <Recent me={me} offline={offline} saved={saved} />}
        </>
      )}
      {shelf && notice}
      {tab === "mine"
        ? <MyLibrary me={me} q={q} setSaved={setSaved} offline={offline} setOffline={setOffline} shelf={shelf} nav={nav} />
        : <SchoolLibrary me={me} q={q} offline={offline} start={pick} shelf={shelf} nav={nav} toMine={() => switchTab("mine")} />}
    </main>
  );
}

// Tells the page when the address changes (opening a course, phone back, tapping Library in the tab bar). Kept in its
// own Suspense so the rest of the page is still drawn ahead of time.
function UrlWatch({ onChange }: { onChange: (s: string) => void }) {
  const s = useSearchParams().toString();
  useEffect(() => { onChange(s); }, [s, onChange]);
  return null;
}
type Nav = { open: (url: string) => void; close: (url: string) => void };

// Recent: the last 2 files read, newest on the left, on both tabs. A tap goes straight into the reader on the page
// you stopped on (page 1 again once finished). With no data, files that aren't on this phone are greyed out.
// Deleted or hidden files drop out. Hidden when empty.
function Recent({ me, offline, saved }: { me: Me | null; offline: boolean; saved: Set<string> }) {
  const sb = createClient();
  const router = useRouter();
  const [list, setList] = useState<RecentItem[]>([]);
  useEffect(() => { setList(recentList()); }, []);
  useEffect(() => {
    if (!me || offline) return;
    const all = recentList();
    const ids = (k: string) => all.filter((x) => x.key.startsWith(`${k}:`)).map((x) => x.key.slice(2));
    const h = ids("h"), p = ids("p");
    if (!h.length && !p.length) return;
    (async () => {
      const [a, b] = await Promise.all([h.length ? sb.from("handouts").select("id").in("id", h) : null, p.length ? sb.from("library_items").select("id,status").in("id", p) : null]);
      if (a?.error || b?.error) return;
      const keep = new Set([...(a?.data ?? []).map((x) => `h:${x.id}`), ...(b?.data ?? []).filter((x) => x.status === "active").map((x) => `p:${x.id}`)]);
      const gone = all.filter((x) => !keep.has(x.key)).map((x) => x.key);
      if (gone.length) { dropRecent(gone); setList(recentList()); }
    })().catch(() => {});
  }, [me, offline]); // eslint-disable-line react-hooks/exhaustive-deps

  const two = list.slice(0, 2);
  if (!two.length) return null;
  return (
    <>
      <div className="lb-rh"><b>Recent</b><span>{offline ? "Saved files open with no data" : "Picks up where you stopped"}</span></div>
      <div className="lb-rk2">
        {two.map((x) => {
          const k = x.key.slice(0, 1), id = x.key.slice(2);
          const nd = offline && !saved.has(x.key), done = finished(x);
          const bar = x.mime === "application/pdf" && x.pages > 0;
          const pct = done ? 100 : Math.round((Math.min(x.page, x.pages) / Math.max(x.pages, 1)) * 100);
          const what = x.mime.startsWith("image/") ? "Photo" : bar ? `p.${Math.min(x.page, x.pages)}/${x.pages}` : fileLabel(x.mime);
          return (
            <button key={x.key} className={`lb-rk${nd ? " nd" : ""}`} style={{ ["--c" as string]: (TYPE[x.type] ?? TYPE.handout)[2] }} disabled={nd}
              aria-label={`${x.title}, ${nd ? "needs data" : done ? "finished" : what}`}
              onClick={() => router.push(`/library/item/${id}?k=${k}&read=1${done ? "&page=1" : ""}&from=${encodeURIComponent(here())}`)}>
              <b>{x.title}</b>
              <span>{bar && !nd && <span className="pbar"><i style={{ width: `${pct}%` }} /></span>}<small>{nd ? "Needs data" : done ? "Finished" : what}</small></span>
            </button>
          );
        })}
      </div>
    </>
  );
}

// Saves your own items for offline in the background. One run at a time, even when the Library is opened again
// while it's still going. `tried`: older offline copies already offered to My library this time the app is open.
let syncing: Promise<void> | null = null;
const tried = new Set<string>();

// One compact row: the file's tile (PDF/DOC badge), its title and one line about it. `end` sits on the right (a Save
// button); without it the row shows a chevron.
function FileRow({ r, href, meta, end }: { r: Row; href: string; meta: React.ReactNode; end?: React.ReactNode }) {
  const col = (TYPE[r.type] ?? TYPE.handout)[2];
  const photo = !!r.fileMime?.startsWith("image/");
  const tag = r.fileMime === "application/pdf" ? "PDF" : r.fileMime && !photo ? (FILE_TYPES[r.fileMime] ?? "").slice(0, 3).toUpperCase() : "";
  return (
    <div className="lb-row" style={{ ["--c" as string]: col, ["--ci" as string]: INK[r.type] ?? INK.handout, opacity: r.hidden ? 0.65 : 1 }}>
      <Link href={href} className="lb-main">
        <span className="lb-ic"><Icon name={photo ? "image" : "book"} size={21} />{tag && <i>{tag}</i>}</span>
        <span className="lb-tx"><b>{r.title}</b><span>{meta}</span></span>
        {!end && <Icon name="chev" size={18} sw={3} className="fa" />}
      </Link>
      {end}
    </div>
  );
}
function CourseRow({ code, name, sub, fresh, onClick }: { code: string; name?: string | null; sub: string; fresh?: boolean; onClick: () => void }) {
  const badge = code.match(/\d{2,}/)?.[0] ?? code.slice(0, 3);
  return (
    <button className="lb-row lb-main" onClick={onClick}>
      <span className="lb-ic lb-cc">{badge}</span>
      <span className="lb-tx"><b>{code}{name ? ` · ${name}` : ""}</b><span>{sub}</span></span>
      {fresh && <span className="lb-new">New</span>}
      <Icon name="chev" size={18} sw={3} className="fa" />
    </button>
  );
}
const List = ({ children }: { children: React.ReactNode }) => <div className="lb-list">{children}</div>;
const Head = ({ title, sub }: { title: string; sub?: string }) => <div className="lb-sh"><b>{title}</b>{sub && <span>{sub}</span>}</div>;
const Shim = () => <div className="lb-list">{[0, 1, 2].map((i) => <div key={i} className="lb-main"><span className="shim" style={{ display: "block", width: 42, height: 42, borderRadius: 13 }} /><span className="shim" style={{ display: "block", flex: 1, height: 14, borderRadius: 7 }} /></div>)}</div>;
const kindLine = (r: Row, extra = "") => <><u>{(TYPE[r.type] ?? TYPE.handout)[0]}</u>{r.code ? ` · ${r.code}` : ""}{extra}</>;
const counts = (n: Record<string, number>) => KINDS.filter((k) => n[k]).map((k) => `${n[k]} ${PLURAL[k][n[k] === 1 ? 0 : 1]}`).join(" · ");
// A back arrow with the course's code and a line under it, at the top of a course.
function ShelfHead({ title, sub, onBack }: { title: string; sub: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3" style={{ minHeight: 48 }}>
      <button className="ib" style={{ width: 40, height: 40 }} onClick={onBack} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></button>
      <div style={{ minWidth: 0 }}>
        <h1 className="h1" style={{ fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h1>
        <p className="xs mu b8" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</p>
      </div>
    </div>
  );
}

function Empty({ title, body, cta }: { title: string; body: string; cta?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center" style={{ marginTop: 26 }}>
      <Kiki mood="sleep" size={130} />
      <p className="h2" style={{ marginTop: 6 }}>{title}</p>
      <p className="mu sm" style={{ margin: "6px 0 16px", maxWidth: 290 }}>{body}</p>
      {cta}
    </div>
  );
}
const Hint = ({ children }: { children: React.ReactNode }) => <p className="lb-hint">{children}</p>;
const match = (r: Row, q: string) => !q || `${r.title} ${r.code ?? ""} ${r.courseName ?? ""} ${r.year ?? ""} ${r.session ?? ""} ${r.from ?? ""} ${r.search ?? ""}`.toLowerCase().includes(q);

// ---------- My library ----------
type SetInfo = { id: string; title: string; item_type: string };
function MyLibrary({ me, q, setSaved, offline, setOffline, shelf, nav }: {
  me: Me | null; q: string; setSaved: (s: Set<string>) => void; offline: boolean; setOffline: (o: boolean) => void; shelf: string | null; nav: Nav;
}) {
  const sb = createClient();
  const [own, setOwn] = useState<Row[] | null>(null);     // all your handouts, each part on its own
  const [shared, setShared] = useState<Row[]>([]);        // buddies' files shared with you, one per file
  const [sets, setSets] = useState<Map<string, SetInfo>>(new Map());
  const [local, setLocal] = useState<OfflineItem[]>([]);  // what's on this phone
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [tick, setTick] = useState(0);     // the phone's copies changed
  const [reload, setReload] = useState(0); // fetch the lists again (after a Save)

  const fromLocal = useCallback(async () => {
    const all = await listOffline();
    setLocal(all);
    setOwn(all.filter((x) => x.k === "h" && x.own).map((x) => ({ id: x.id, title: x.title, type: x.type || "handout", code: x.code ?? null, at: "", fileMime: x.mime ?? null,
      fileId: x.fileId ?? null, origin: x.origin ?? null, from: x.from ?? null })));
    setShared(all.filter((x) => x.k === "h" && !x.own).map((x) => ({ id: x.id, title: x.title, type: x.type || "handout", code: x.code ?? null, at: "", fileMime: x.mime ?? null, from: x.from ?? null })));
  }, []);

  // School library files saved on this phone with the older Save offline button still show, under their course.
  useEffect(() => { listOffline().then(setLocal); }, [tick]);

  useEffect(() => {
    if (!me) { if (offline) fromLocal(); return; }
    if (lastList?.uid === me.id && own === null && !offline) { setOwn(lastList.own); setShared(lastList.shared); setSets(new Map(lastList.sets)); }
    (async () => {
      const [{ data: h, error }, { data: s }, { data: sts }] = await Promise.all([
        sb.from("handouts").select("id,title,item_type,created_at,file_id,set_id,copied_from,saved_from,shared_by,course_id,courses(code,name),files(mime)").eq("user_id", me.id).order("created_at", { ascending: false }).limit(300),
        sb.from("handout_shares").select("id,created_at,from_user,handouts(id,title,item_type,created_at,file_id,set_id,courses(code,name),files(mime))").eq("to_user", me.id).order("created_at", { ascending: false }).limit(100),
        sb.from("handout_sets").select("id,title,item_type"),
      ]);
      if (error) throw error;
      const senders = [...new Set([...(s ?? []).map((x) => x.from_user as string), ...(h ?? []).flatMap((x) => (x.shared_by ? [x.shared_by as string] : []))])];
      const { data: ps } = senders.length ? await sb.from("public_profiles").select("id,display_name,full_name").in("id", senders) : { data: [] };
      const nm = (id: string | null) => { const p = (ps ?? []).find((x) => x.id === id); return p?.display_name || (p?.full_name || "").split(" ")[0] || "A buddy"; };
      const rows: Row[] = (h ?? []).map((x) => {
        const c = one<{ code: string; name: string | null }>(x.courses);
        const origin = (x.saved_from as Origin) ?? (x.copied_from ? "buddy" : null);
        return { id: x.id, title: x.title, type: x.item_type, code: c?.code ?? null, courseName: c?.name ?? null, at: x.created_at,
          fileMime: one<{ mime: string }>(x.files)?.mime ?? null, fileId: x.file_id as string | null, setId: x.set_id as string | null,
          origin, copiedFrom: x.copied_from as string | null, sharedBy: x.shared_by as string | null, from: origin === "buddy" ? nm(x.shared_by as string | null) : null };
      });
      // One row per shared file: newest share first, everyone who sent it listed.
      const groups = new Map<string, Row & { froms: string[] }>();
      for (const x of s ?? []) {
        const hh = one<Record<string, unknown>>(x.handouts);
        if (!hh) continue;
        const fileId = (hh.file_id as string | null) ?? null, key = fileId ?? String(hh.id), who = nm(x.from_user);
        const g = groups.get(key);
        if (g) { if (!g.froms.includes(who)) g.froms.push(who); continue; }
        const c = one<{ code: string; name: string | null }>(hh.courses);
        groups.set(key, { id: String(hh.id), title: String(hh.title), type: String(hh.item_type), code: c?.code ?? null, courseName: c?.name ?? null, at: x.created_at,
          fileMime: one<{ mime: string }>(hh.files)?.mime ?? null, froms: [who], fileId, setId: (hh.set_id as string | null) ?? null });
      }
      const sharedRows = [...groups.values()].map(({ froms, ...g }) => ({ ...g, from: names(froms) }));
      const setMap = new Map((sts ?? []).map((x) => [x.id as string, x as SetInfo]));
      setOwn(rows); setShared(sharedRows); setSets(setMap);
      lastList = { uid: me.id, own: rows, shared: sharedRows, sets: [...setMap] };
      if (!syncing) syncing = adoptOld().then((changed) => { if (changed) setReload((n) => n + 1); return syncOwn(rows); })
        .finally(() => { syncing = null; setTick((t) => t + 1); });
    })().catch(() => { setOffline(true); fromLocal(); });
  }, [me, offline, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps one of your own items on this phone (its text and original). null: not this time (no connection).
  async function keepOne(r: Row) {
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const { data } = await sb.from("handouts").select("extracted_text").eq("id", r.id).maybeSingle();
    let blob: Blob | null = null;
    if (r.fileId && !saveData) blob = await downloadFile(r.fileId).catch(() => null);
    if (r.fileId && !blob && !saveData) return null; // try again next time
    return putOffline({ id: r.id, k: "h", title: r.title, text: data?.extracted_text ?? "", code: r.code, type: r.type, own: true,
      fileId: r.fileId ?? null, mime: r.fileMime, blob, origin: r.origin ?? null, from: r.from ?? null });
  }
  // Your own items are kept on this phone: anything not saved yet is fetched quietly in the background, newest
  // first (up to 40), skipping big files on "data saver". Where each came from is kept with it, so My library
  // shows the right sections with no data.
  async function syncOwn(rows: Row[]) {
    const have = new Map((await listOffline()).map((x) => [x.key, x]));
    const keys = new Set(have.keys());
    for (const r of rows.slice(0, 40)) {
      const l = have.get(`h:${r.id}`);
      if (l) {
        if ((l.origin ?? null) !== (r.origin ?? null) || l.title !== r.title) await putOffline({ ...l, title: r.title, origin: r.origin ?? null, from: r.from ?? l.from ?? null });
        continue;
      }
      const ok = await keepOne(r);
      if (ok === null) continue;
      if (!ok) break; // the phone is out of space: stop, and try again another time
      keys.add(`h:${r.id}`);
      setSaved(new Set(keys));
    }
  }
  // Files kept with the older "Save offline" button (School files, buddies' files) become My library saves once
  // online, as if Save were tapped. One that can't be saved any more (removed, or no longer shared) stays on the
  // phone and still shows in its section.
  async function adoptOld() {
    let changed = false;
    for (const x of (await listOffline()).filter((l) => !l.own && !tried.has(l.key))) {
      tried.add(x.key);
      const { data } = x.k === "p" ? await sb.rpc("save_school_item", { p_item: x.id }) : await sb.rpc("save_shared_handout", { p_handout: x.id });
      if (!data) continue;
      const copy = data as string;
      if (!(await putOffline({ ...x, id: copy, k: "h", own: true, origin: x.k === "p" ? "school" : "buddy" }))) break;
      await removeOffline(x.k, x.id);
      moveRecent(x.key, `h:${copy}`);
      changed = true;
    }
    if (changed) setSaved(await offlineKeys());
    return changed;
  }

  // One Save: a buddy's file (or every part of a shared set) becomes your own copy, kept on this phone at once.
  async function save(r: Row) {
    setBusy(r.id); setNote("");
    const copies = new Map<string, string>();
    for (const id of r.partIds ?? [r.id]) {
      const { data, error } = await sb.rpc("save_shared_handout", { p_handout: id });
      if (error || !data) break;
      copies.set(id, data as string);
    }
    if (copies.size < (r.partIds?.length ?? 1)) setNote("Couldn't save it. Check your connection and try again.");
    if (!copies.size) { setBusy(""); return; }
    setShared((l) => l.map((x) => (copies.has(x.id) ? { ...x, mine: copies.get(x.id) } : x)));
    for (const [orig, copy] of copies) {
      const part = shared.find((x) => x.id === orig);
      if (part) await keepOne({ ...part, id: copy, origin: "buddy" }).catch(() => null);
      moveRecent(`h:${orig}`, `h:${copy}`);
    }
    setSaved(await offlineKeys());
    setBusy("");
    setReload((n) => n + 1);
  }

  // Sets show as one card; each part still syncs for offline on its own.
  const toCards = (list: Row[]) => {
    const out: Row[] = [], seen = new Map<string, Row>();
    for (const r of list) {
      const st = r.setId ? sets.get(r.setId) : undefined;
      if (!st) { out.push(r); continue; }
      const g = seen.get(st.id);
      if (g) { g.parts!++; g.partIds!.push(r.id); g.search += ` ${r.title}`; if (!r.mine) g.mine = null; continue; }
      const card: Row = { ...r, id: st.id, title: st.title, type: st.item_type, fileMime: null, parts: 1, partIds: [r.id], search: r.title };
      seen.set(st.id, card);
      out.push(card);
    }
    return out;
  };

  const mineList = own ?? [];
  const uploads = toCards(mineList.filter((r) => !r.origin));
  // Saved from the School library: your copies, plus School files kept on the phone with the older Save offline button.
  const schoolCopies = mineList.filter((r) => r.origin === "school");
  const copyFiles = new Set(schoolCopies.flatMap((r) => (r.fileId ? [r.fileId] : [])));
  const phoneOnly: Row[] = local.filter((x) => x.k === "p" && !(x.fileId && copyFiles.has(x.fileId)))
    .map((x) => ({ id: x.id, k: "p", title: x.title, type: x.type || "past_question", code: x.code ?? null, at: "", fileMime: x.mime ?? null, fileId: x.fileId ?? null, origin: "school" }));
  const schoolSaved = [...schoolCopies, ...phoneOnly];
  const shelves = new Map<string, { code: string; name: string | null; rows: Row[] }>();
  for (const r of schoolSaved) {
    const key = r.code ?? "Other";
    const g = shelves.get(key) ?? { code: key, name: r.courseName ?? null, rows: [] };
    g.rows.push(r); shelves.set(key, g);
  }
  const shelfList = [...shelves.values()].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  // Shared by buddies: each shared file, ticked once you have your own copy; copies whose share has since gone stay too.
  const buddyCopies = mineList.filter((r) => r.origin === "buddy");
  const byCopied = new Map(buddyCopies.flatMap((c) => (c.copiedFrom ? [[c.copiedFrom, c.id] as const] : [])));
  const ownByFile = new Map(mineList.flatMap((r) => (r.fileId ? [[r.fileId, r.id] as const] : [])));
  const withMine = shared.map((r) => ({ ...r, mine: r.mine ?? byCopied.get(r.id) ?? (r.fileId ? ownByFile.get(r.fileId) : undefined) ?? null }));
  const sharedIds = new Set(shared.map((r) => r.id)), sharedFiles = new Set(shared.flatMap((r) => (r.fileId ? [r.fileId] : [])));
  const orphans = buddyCopies.filter((c) => !(c.copiedFrom && sharedIds.has(c.copiedFrom)) && !(c.fileId && sharedFiles.has(c.fileId))).map((c) => ({ ...c, mine: c.id }));
  // A buddy's file kept with the older Save offline button that can't be saved any more still shows, from the phone.
  const phoneShares: Row[] = local.filter((x) => x.k === "h" && !x.own && !sharedIds.has(x.id))
    .map((x) => ({ id: x.id, title: x.title, type: x.type || "handout", code: x.code ?? null, at: "", fileMime: x.mime ?? null, from: x.from ?? null, phone: true }));
  const buddies = [...toCards(withMine), ...orphans, ...phoneShares].sort((a, b) => (b.at || "").localeCompare(a.at || ""));

  const needle = q.trim().toLowerCase();
  const buddyHref = (r: Row) => (r.parts ? `/library/set/${r.setId}` : r.mine ? itemHref(r.mine, "h") : itemHref(r.id, "h"));
  const savedHref = (r: Row) => itemHref(r.id, r.k ?? "h");
  const buddyEnd = (r: Row) => (r.mine
    ? <span className="lb-ok" title="Saved to My library" aria-label="Saved to My library"><Icon name="check" size={17} sw={3} /></span>
    : offline || !me || r.phone ? undefined
    : <button className="lb-save" disabled={!!busy} onClick={() => save(r)}>{busy === r.id ? "Saving..." : <><Icon name="plus" size={13} sw={3.2} />Save</>}</button>);
  const buddyMeta = (r: Row) => <><span className="lb-by">From {r.from || "a buddy"}</span> · {kindLine(r, r.parts ? ` · ${r.parts} parts` : "")}</>;

  // One course of your School library saves.
  if (shelf) {
    const g = shelves.get(shelf);
    return (
      <>
        <ShelfHead title={shelf} sub={`${g?.name ? `${g.name} · ` : ""}Saved · ${g?.rows.length ?? 0} ${g?.rows.length === 1 ? "file" : "files"}`} onBack={() => nav.close("/library")} />
        {own === null && !g ? <div style={{ marginTop: 12 }}><Shim /></div> : !g ? <div style={{ marginTop: 12 }}><Hint>Nothing saved for this course any more.</Hint></div> : (
          <div style={{ marginTop: 12 }}>
            <List>{g.rows.map((r) => <FileRow key={`${r.k ?? "h"}${r.id}`} r={r} href={savedHref(r)} meta={kindLine({ ...r, code: null }, " · From School library")} />)}</List>
          </div>
        )}
      </>
    );
  }

  if (own === null) return <div style={{ marginTop: 14 }}><Shim /></div>;
  if (!uploads.length && !schoolSaved.length && !buddies.length) return (
    <Empty title="Your library is empty" body="Add your handouts, past questions and notes. Kiki can quiz you from them any time, even offline."
      cta={!offline && <Link href="/library/new" className="btn" style={{ width: "auto", padding: "0 22px" }}>Add your first item</Link>} />
  );

  // Search: every file in My library that matches, as one list.
  if (needle) {
    const seen = new Set<string>();
    const hits = [...uploads.map((r) => ({ r, href: r.parts ? `/library/set/${r.id}` : savedHref(r), meta: kindLine(r, r.parts ? ` · ${r.parts} parts` : "") })),
      ...schoolSaved.map((r) => ({ r, href: savedHref(r), meta: kindLine(r, " · From School library") })),
      ...buddies.map((r) => ({ r, href: buddyHref(r), meta: buddyMeta(r) }))]
      .filter(({ r }) => match(r, needle) && !seen.has(r.id) && !!seen.add(r.id));
    return hits.length ? <div style={{ marginTop: 14 }}><List>{hits.map(({ r, href, meta }) => <FileRow key={`${r.k ?? "h"}${r.id}`} r={r} href={href} meta={meta} />)}</List></div>
      : <Empty title="Nothing matches that" body="Try another word, or the course code." />;
  }

  return (
    <>
      <Head title="Saved from School library" sub={shelfList.length ? "By course" : undefined} />
      {shelfList.length ? (
        <List>{shelfList.map((g) => <CourseRow key={g.code} code={g.code} name={g.name} sub={`${g.rows.length} ${g.rows.length === 1 ? "file" : "files"}`} onClick={() => nav.open(`/library?c=${encodeURIComponent(g.code)}`)} />)}</List>
      ) : <Hint>Files you save from the School library show here, by course.</Hint>}

      <Head title="Your uploads" sub={uploads.length ? "Newest first" : undefined} />
      {uploads.length ? (
        <List>{uploads.map((r) => <FileRow key={r.id} r={r} href={r.parts ? `/library/set/${r.id}` : savedHref(r)} meta={kindLine(r, r.parts ? ` · ${r.parts} parts` : "")} />)}</List>
      ) : <Hint>Nothing yet. Tap + to add a handout, past question or notes.</Hint>}

      <Head title="Shared by buddies" sub={buddies.some((r) => !r.mine) ? "Save to keep them" : undefined} />
      {note && <p className="xs b8" style={{ color: "var(--tail)", margin: "0 4px 8px" }}>{note}</p>}
      {buddies.length ? (
        <List>{buddies.map((r) => <FileRow key={`b${r.id}`} r={r} href={buddyHref(r)} meta={buddyMeta(r)} end={buddyEnd(r)} />)}</List>
      ) : <Hint>When a buddy shares a file with you, it shows here. Only you can see it.</Hint>}
    </>
  );
}

// ---------- School library ----------
type Course = { id: string; code: string; name: string | null; n: Record<string, number>; total: number; fresh: boolean };
function SchoolLibrary({ me, q, offline, start, shelf, nav, toMine }: {
  me: Me | null; q: string; offline: boolean; start: { dept: string; level: string } | null; shelf: string | null; nav: Nav; toMine: () => void;
}) {
  const sb = createClient();
  const [dept, setDept] = useState<{ id: string; name: string } | null>(null);
  const [level, setLevel] = useState("");
  const [items, setItems] = useState<Row[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [admin, setAdmin] = useState(false);
  const [pick, setPick] = useState(false);
  const [depts, setDepts] = useState<Department[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);

  // Who this class's reps are, so students know who looks after their library.
  useEffect(() => {
    if (!me?.school || !dept || !level) return;
    sb.rpc("class_team", { p_school: me.school, p_department: dept.id, p_level: level }).then(({ data }) => setTeam((data ?? []) as TeamMember[]));
  }, [me, dept, level]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!me?.school) return;
    if (start && !dept) {
      // Show that class straight away; its name follows a moment later.
      setLevel(start.level);
      setDept({ id: start.dept, name: start.dept === me.dept && me.deptName ? me.deptName : "..." });
      sb.from("departments").select("id,name").eq("id", start.dept).maybeSingle().then(({ data }) => { if (data) setDept(data); });
    } else {
      if (me.dept && me.deptName && !dept) setDept({ id: me.dept, name: me.deptName });
      if (me.level && !level) setLevel(me.level);
    }
    sb.from("class_roles").select("role,department_id,level").eq("user_id", me.id).eq("status", "active").gt("ends_at", new Date().toISOString())
      .then(({ data }) => setRoles((data ?? []) as Role[]));
    sb.rpc("is_admin").then(({ data }) => setAdmin(!!data));
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  // Every file of the class in one go: the course list, each course and search are all made from it.
  useEffect(() => {
    if (!me?.school || !dept || !level) return;
    // The class goes in the address too, so Back from a file returns to it.
    const qs = new URLSearchParams(location.search);
    qs.set("tab", "school"); qs.set("dept", dept.id); qs.set("level", level);
    if (`?${qs}` !== location.search) history.replaceState(null, "", `/library?${qs}`);
    const key = `${me.school}:${dept.id}:${level}`;
    setItems(lastItems?.key === key ? lastItems.rows : null);
    sb.from("library_items").select("id,title,item_type,year,session,uploader_role,status,created_at,course_id,courses(code,name),files(mime)")
      .eq("school_id", me.school).eq("department_id", dept.id).eq("level", level).neq("status", "removed").order("created_at", { ascending: false }).limit(500)
      .then(({ data, error }) => {
        if (error) { setItems((x) => x ?? []); return; }
        const rows: Row[] = (data ?? []).map((x) => {
          const c = one<{ code: string; name: string | null }>(x.courses);
          return { id: x.id, k: "p", title: x.title, type: x.item_type || "past_question", code: c?.code ?? null, courseName: c?.name ?? null, courseId: x.course_id,
            at: x.created_at, fileMime: one<{ mime: string }>(x.files)?.mime ?? null, year: x.year, session: x.session, role: x.uploader_role, hidden: x.status === "hidden" };
        });
        lastItems = { key, rows };
        setItems(rows);
      });
  }, [me, dept, level]); // eslint-disable-line react-hooks/exhaustive-deps

  const courses = useMemo(() => {
    const m = new Map<string, Course>();
    for (const r of items ?? []) {
      const id = r.courseId ?? "none";
      const c = m.get(id) ?? { id, code: r.code ?? "Other", name: r.courseName ?? null, n: {}, total: 0, fresh: false };
      c.n[r.type] = (c.n[r.type] ?? 0) + 1; c.total++;
      if (!r.hidden && Date.now() - new Date(r.at).getTime() < WEEK) c.fresh = true;
      m.set(id, c);
    }
    return [...m.values()].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [items]);

  const isRep = roles.some((r) => r.department_id === dept?.id && r.level === level);
  if (offline) return <Empty title="The School library needs a connection" body="Files you saved are in My library, and they open with no data."
    cta={<button className="btn" style={{ width: "auto", padding: "0 22px" }} onClick={toMine}>Go to My library</button>} />;
  if (me && !me.school) return <Empty title="Pick your school first" body="The School library shows official handouts for your school and class."
    cta={<Link href="/me/edit?pick=school" className="btn" style={{ width: "auto", padding: "0 22px" }}>Pick your school</Link>} />;
  const listUrl = () => { const qs = new URLSearchParams(location.search); qs.delete("c"); return `/library?${qs}`; };

  if (shelf) {
    const c = courses.find((x) => x.id === shelf);
    return (
      <>
        <ShelfHead title={c?.code ?? "Course"} sub={`${c?.name ? `${c.name} · ` : ""}${level ? levelLabel(level) : ""}${c ? ` · ${c.total} ${c.total === 1 ? "file" : "files"}` : ""}`}
          onBack={() => nav.close(listUrl())} />
        {items === null ? <div style={{ marginTop: 12 }}><Shim /></div>
          : !c ? <div style={{ marginTop: 12 }}><Hint>Nothing here any more. Your class rep may have moved or hidden these files.</Hint></div>
          : <CoursePage key={c.id} course={c} items={items.filter((r) => (r.courseId ?? "none") === c.id)} />}
      </>
    );
  }

  const needle = q.trim().toLowerCase();
  const canAsk = !!me?.dept && dept?.id === me.dept && level === me.level && !isRep;
  const verified = (r: Row) => !!(r.role && VERIFIED[r.role]);
  return (
    <>
      <button type="button" className="card flex items-center gap-3" style={{ marginTop: 12, padding: "10px 14px", width: "100%" }}
        onClick={() => { setPick(true); if (me?.school && !depts.length) loadDepartments(sb, me.school).then((r) => setDepts(r.list)); }}>
        <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: "var(--sky)", color: "#fff" }}><Icon name="grad" size={19} /></span>
        <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
          <span className="sm b9 fx" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {me?.schoolShort ?? "..."} · {dept?.name ?? "Department"} · {level ? levelLabel(level) : "Level"}
          </span>
          <span className="xs mu b7">Tap to see another department or level</span>
        </span>
        <Icon name="chevd" size={18} sw={2.6} className="fa" />
      </button>
      {team.length > 0 && (
        <p className="xs mu b8 flex items-center gap-1" style={{ marginTop: 8 }}>
          <Icon name="shield" size={13} style={{ color: "var(--p)" }} />
          {team.filter((t) => t.role === "rep").map((t) => `Class rep: ${t.name}`).join("")}
          {team.some((t) => t.role === "assistant") && `${team.some((t) => t.role === "rep") ? " · " : ""}Assistant${team.filter((t) => t.role === "assistant").length > 1 ? "s" : ""}: ${team.filter((t) => t.role === "assistant").map((t) => t.name).join(", ")}`}
        </p>
      )}
      {(isRep || admin) && (
        <Link href={`/library/school/new?dept=${dept?.id ?? ""}&level=${level}`} className="card flex items-center gap-3"
          style={{ marginTop: 10, padding: "10px 14px", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))", background: "var(--pt)" }}>
          <Icon name="shield" size={20} style={{ color: "var(--p)" }} />
          <span className="sm b8" style={{ flex: 1 }}>{isRep ? "You're a class rep here." : "You're an admin."} Add an official handout or past question.</span>
          <Icon name="plus" size={20} sw={3} style={{ color: "var(--p)" }} />
        </Link>
      )}

      {me && (!dept || !level) ? <Empty title="Choose a class" body="Tap the box above to pick a department and level, and see its official handouts and past questions." />
        : items === null ? <div style={{ marginTop: 14 }}><Shim /></div>
        : needle ? (() => {
          const hits = items.filter((r) => match(r, needle));
          return hits.length ? <div style={{ marginTop: 14 }}><List>{hits.map((r) => (
            <FileRow key={r.id} r={r} href={itemHref(r.id, "p")} meta={<>{verified(r) && <Verified size={15} />}{kindLine(r, `${r.session || r.year ? ` · ${r.session || r.year}` : ""}${r.hidden ? " · Hidden" : ""}`)}</>} />
          ))}</List></div> : <Empty title="Nothing matches that" body="Try another word, or the course code." />;
        })()
        : !items.length ? !canAsk && <Empty title="Nothing here yet" body="When this class's rep adds handouts and past questions, they appear here." />
        : (
          <>
            <Head title="Courses" sub={`${courses.length} with files`} />
            <List>{courses.map((c) => (
              <CourseRow key={c.id} code={c.code} name={c.name} sub={counts(c.n)} fresh={c.fresh}
                onClick={() => { const qs = new URLSearchParams(location.search); qs.set("c", c.id); nav.open(`/library?${qs}`); }} />
            ))}</List>
          </>
        )}

      {/* Asking is for your own class: its courses, at your level. */}
      {canAsk && items !== null && !needle && <AskFiles level={level} empty={!items.length} hasRep={team.length > 0} />}

      {!isRep && !admin && (
        <Link href="/me/class-rep" className="xs b8" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 14, color: "var(--p)" }}>
          <Icon name="shield" size={14} />Are you a class rep? Apply to add official handouts
        </Link>
      )}

      <BottomSheet open={pick} onClose={() => setPick(false)}>
        <p className="h2" style={{ marginBottom: 12 }}>Which class?</p>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Level</p>
        <div className="flex gap-2 flex-wrap">{levelsFor(me?.kind, level).map((l) => <button key={l} className={`chip${level === l ? " on" : ""}`} onClick={() => setLevel(l)}>{levelLabel(l)}</button>)}</div>
        <p className="xs mu b8" style={{ margin: "14px 0 6px" }}>Department</p>
        <select className="inp" aria-label="Department" value={dept?.id ?? ""} onChange={(e) => { const d = depts.find((x) => x.id === e.target.value); if (d) setDept({ id: d.id, name: d.name }); }}>
          {dept && !depts.some((d) => d.id === dept.id) && <option value={dept.id}>{dept.name}</option>}
          {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button className="btn" style={{ marginTop: 18 }} onClick={() => setPick(false)}>Show this class</button>
      </BottomSheet>
    </>
  );
}

// One course of the School library: Past questions, Handouts and Notes tabs, a row of years, and the files grouped
// by year, newest first.
function CoursePage({ course, items }: { course: Course; items: Row[] }) {
  const yearOf = (r: Row) => r.session || r.year || "Other years";
  const [kind, setKind] = useState<string>(KINDS.find((k) => course.n[k]) ?? "past_question");
  const [year, setYear] = useState("");
  const years = [...new Set(items.map(yearOf))].sort((a, b) => (a === "Other years" ? 1 : b === "Other years" ? -1 : b.localeCompare(a)));
  const shown = items.filter((r) => r.type === kind && (!year || yearOf(r) === year));
  const groups = years.map((y) => [y, shown.filter((r) => yearOf(r) === y)] as const).filter(([, l]) => l.length);
  return (
    <>
      <div className="seg lb-seg3" style={{ marginTop: 10 }}>
        {KINDS.map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{TABNAME[k]} <span className="lb-n">{course.n[k] ?? 0}</span></button>)}
      </div>
      {years.length > 0 && (
        <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 10, paddingBottom: 2 }}>
          <button className={`chip lb-chip${!year ? " on" : ""}`} onClick={() => setYear("")}>All years</button>
          {years.map((y) => <button key={y} className={`chip lb-chip${year === y ? " on" : ""}`} onClick={() => setYear(y)}>{y}</button>)}
        </div>
      )}
      {groups.length ? groups.map(([y, l]) => (
        <div key={y}>
          <p className="lb-gh">{y}</p>
          <List>{l.map((r) => (
            <FileRow key={r.id} r={r} href={itemHref(r.id, "p")}
              meta={<>{r.role && VERIFIED[r.role] ? <><Verified size={15} /><span className="lb-v">{VERIFIED[r.role]}</span></> : <u>{(TYPE[r.type] ?? TYPE.handout)[0]}</u>}
                {` · ${timeAgo(r.at)}`}{r.hidden && <span className="lb-hid"> · Hidden</span>}</>} />
          ))}</List>
        </div>
      )) : <div style={{ marginTop: 12 }}><Hint>No {PLURAL[kind][1]} {year ? `from ${year}` : `for ${course.code}`} yet.</Hint></div>}
    </>
  );
}
