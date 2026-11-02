"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon, Verified } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { BottomSheet } from "@/components/Sheet";
import { TYPE, VERIFIED, recentSessions } from "@/lib/library";
import { loadDepartments, type Department } from "@/lib/schools";
import type { TeamMember } from "@/lib/classRep";
import { downloadFile } from "@/lib/files";
import { FILE_TYPES } from "@/lib/fileRules";
import { listOffline, offlineKeys, putOffline } from "@/lib/offline";
import { levelLabel, levelsFor } from "@/lib/levels";

type Row = {
  id: string; k?: "h" | "p"; title: string; type: string; code: string | null; at: string; fileMime: string | null;
  from?: string | null; shareId?: string; year?: string | null; session?: string | null; role?: string | null; hidden?: boolean;
  fileId?: string | null; froms?: string[]; alsoFrom?: string[]; setId?: string | null; parts?: number; search?: string;
};
// "Anto", "Anto and Favour", "Anto and 2 others".
const names = (l: string[]) => (l.length <= 1 ? l[0] ?? "a buddy" : l.length === 2 ? `${l[0]} and ${l[1]}` : `${l[0]} and ${l.length - 1} others`);
type Me = { id: string; school: string | null; schoolShort: string | null; dept: string | null; deptName: string | null; level: string | null; kind: string | null };
type Role = { role: string; department_id: string; level: string };
// Supabase returns a joined row as an object or a one-item list, depending on the relationship.
const one = <T,>(x: unknown) => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;

// Library: My library (private: what you uploaded or saved, plus what buddies shared with you) and the
// School library (official handouts and past questions for your class, added only by class reps and admins).
// The same file shows once in My library: shares of a file you already have fold into your own copy ("Also
// shared by Anto"), and the same file from several buddies is one card ("Shared by Anto and Favour").
// My library works offline: your own items are saved on the phone automatically.
// Who you are and your list as last shown, kept while the app stays open: coming back shows them at once and fresh data replaces them.
let lastMe: Me | null = null;
let lastList: { uid: string; own: Row[]; parts: Row[]; shared: Row[] } | null = null;

export default function Library() {
  const sb = createClient();
  const [tab, setTab] = useState<"mine" | "school">("mine");
  const [me, setMe] = useState<Me | null>(null);
  const [q, setQ] = useState("");
  const [offline, setOffline] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState<{ dept: string; level: string } | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    if (qs.get("tab") === "school") setTab("school");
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

  return (
    <main className="pg">
      <div className="flex items-center justify-between">
        <h1 className="h1">Library</h1>
        {tab === "mine" && (
          <Link href="/library/new" className="av" aria-label="Add to My library"
            style={{ width: 44, height: 44, background: "var(--p)", color: "var(--onp)", boxShadow: "0 3px 0 var(--pd)" }}><Icon name="plus" size={24} sw={3} /></Link>
        )}
      </div>
      <div className="seg" style={{ marginTop: 12 }}>
        <button className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")}>My library</button>
        <button className={tab === "school" ? "on" : ""} onClick={() => setTab("school")}>School library</button>
      </div>
      {offline && (
        <div className="card flat flex items-center gap-2" style={{ marginTop: 12, padding: "10px 12px", borderColor: "var(--gold)" }}>
          <Icon name="wifi" size={18} style={{ color: "var(--gold-d)" }} />
          <p className="xs b8" style={{ flex: 1 }}>You&apos;re offline. Showing what&apos;s saved on this device.</p>
        </div>
      )}
      <div className="relative" style={{ marginTop: 12 }}>
        <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
        <input className="inp" style={{ paddingLeft: 40 }} placeholder="Search by title, course or year" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {tab === "mine"
        ? <MyLibrary me={me} q={q} saved={saved} setSaved={setSaved} offline={offline} setOffline={setOffline} />
        : <SchoolLibrary me={me} q={q} saved={saved} offline={offline} start={pick} />}
    </main>
  );
}

// Saves your own items for offline in the background. One run at a time, even when the Library is opened again
// while it's still going.
let syncing: Promise<void> | null = null;

function ItemCard({ r, href, saved, extra }: { r: Row; href: string; saved: boolean; extra?: React.ReactNode }) {
  const [label, tc, col] = TYPE[r.type] ?? TYPE.handout;
  const pdf = r.fileMime === "application/pdf", photo = !!r.fileMime?.startsWith("image/");
  const tag = pdf ? "PDF" : r.fileMime && !photo ? (FILE_TYPES[r.fileMime] ?? "").slice(0, 3).toUpperCase() : "";
  return (
    <Link href={href} className="card flex items-center gap-3" style={{ padding: 12, minWidth: 0, opacity: r.hidden ? 0.65 : 1 }}>
      <span className="ico-t" style={{ width: 46, height: 46, background: `color-mix(in srgb, ${col} 16%, var(--card))`, color: col, boxShadow: "none", position: "relative" }}>
        <Icon name={photo ? "image" : "book"} size={21} />
        {tag && <span className="libpdf">{tag}</span>}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p className="h3" style={{ fontSize: 15.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</p>
        <div className="flex gap-1 flex-wrap" style={{ marginTop: 5 }}>
          <span className={`tag ${tc}`}>{label}</span>
          {!!r.parts && <span className="tag s">{r.parts} {r.parts === 1 ? "part" : "parts"}</span>}
          {r.code && <span className="tag">{r.code}</span>}
          {(r.year || r.session) && <span className="tag">{r.year || r.session}</span>}
          {r.hidden && <span className="tag r">Hidden</span>}
        </div>
        {extra}
      </div>
      {saved && <span title="Saved offline" aria-label="Saved offline" style={{ color: "var(--p)", display: "flex" }}><Icon name="check" size={18} sw={3} /></span>}
      <Icon name="chev" size={18} sw={3} className="fa" />
    </Link>
  );
}

function Empty({ title, body, cta }: { title: string; body: string; cta?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center col-span-full" style={{ marginTop: 26 }}>
      <Kiki mood="sleep" size={130} />
      <p className="h2" style={{ marginTop: 6 }}>{title}</p>
      <p className="mu sm" style={{ margin: "6px 0 16px", maxWidth: 290 }}>{body}</p>
      {cta}
    </div>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" style={{ marginTop: 14 }}>{children}</div>;
const match = (r: Row, q: string) => !q || `${r.title} ${r.code ?? ""} ${r.year ?? ""} ${r.session ?? ""} ${r.from ?? ""} ${r.search ?? ""}`.toLowerCase().includes(q);

// ---------- My library ----------
function MyLibrary({ me, q, saved, setSaved, offline, setOffline }: {
  me: Me | null; q: string; saved: Set<string>; setSaved: (s: Set<string>) => void; offline: boolean; setOffline: (o: boolean) => void;
}) {
  const sb = createClient();
  const [own, setOwn] = useState<Row[] | null>(null);
  const [ownParts, setOwnParts] = useState<Row[]>([]);
  const [shared, setShared] = useState<Row[]>([]);
  const [filter, setFilter] = useState<"all" | "shared" | "offline">("all");
  const [schoolSaved, setSchoolSaved] = useState<Row[]>([]);

  const fromLocal = useCallback(async () => {
    const all = await listOffline();
    setOwn(all.filter((x) => x.k === "h" && x.own).map((x) => ({ id: x.id, title: x.title, type: x.type || "handout", code: x.code ?? null, at: "", fileMime: x.mime ?? null })));
    setShared(all.filter((x) => x.k === "h" && !x.own).map((x) => ({ id: x.id, title: x.title, type: x.type || "handout", code: x.code ?? null, at: "", fileMime: x.mime ?? null, from: x.from })));
  }, []);

  // School library items saved for offline show under "Saved offline" too.
  useEffect(() => {
    listOffline().then((all) => setSchoolSaved(all.filter((x) => x.k === "p").map((x) => ({ id: x.id, k: "p" as const, title: x.title, type: x.type || "past_question",
      code: x.code ?? null, at: "", fileMime: x.mime ?? null }))));
  }, [saved]);

  useEffect(() => {
    if (!me) { if (offline) fromLocal(); return; }
    if (lastList?.uid === me.id && own === null && !offline) { setOwn(lastList.own); setOwnParts(lastList.parts); setShared(lastList.shared); }
    (async () => {
      const [{ data: h, error }, { data: s }, { data: sts }] = await Promise.all([
        sb.from("handouts").select("id,title,item_type,created_at,file_id,set_id,courses(code),files(mime)").eq("user_id", me.id).order("created_at", { ascending: false }).limit(200),
        sb.from("handout_shares").select("id,created_at,from_user,handouts(id,title,item_type,created_at,file_id,set_id,courses(code),files(mime))").eq("to_user", me.id).order("created_at", { ascending: false }).limit(100),
        sb.from("handout_sets").select("id,title,item_type"),
      ]);
      if (error) throw error;
      const rows: Row[] = (h ?? []).map((x) => ({ id: x.id, title: x.title, type: x.item_type, code: one<{ code: string }>(x.courses)?.code ?? null, at: x.created_at,
        fileMime: one<{ mime: string }>(x.files)?.mime ?? null, fileId: x.file_id as string | null, setId: x.set_id as string | null }));
      // The parts of a set show as one card; each file still syncs for offline on its own.
      const sets = new Map((sts ?? []).map((x) => [x.id as string, x]));
      const toCards = (list: Row[]) => {
        const out: Row[] = [], seen = new Map<string, Row>();
        for (const r of list) {
          const st = r.setId ? sets.get(r.setId) : undefined;
          if (!st) { out.push(r); continue; }
          const g = seen.get(st.id);
          if (g) { g.parts!++; g.search += ` ${r.title}`; continue; }
          const card: Row = { id: st.id, title: st.title, type: st.item_type, code: r.code, at: r.at, fileMime: null, parts: 1, search: r.title, from: r.from, froms: r.froms };
          seen.set(st.id, card);
          out.push(card);
        }
        return out;
      };
      setOwnParts(rows.filter((r) => r.setId && sets.has(r.setId)));
      setOwn(toCards(rows));
      const senders = [...new Set((s ?? []).map((x) => x.from_user))];
      const { data: ps } = senders.length ? await sb.from("public_profiles").select("id,display_name,full_name").in("id", senders) : { data: [] };
      const nm = (id: string) => { const p = (ps ?? []).find((x) => x.id === id); return p?.display_name || (p?.full_name || "").split(" ")[0] || "A buddy"; };
      // One card per file: newest share first, everyone who sent it listed.
      const groups = new Map<string, Row>();
      for (const x of s ?? []) {
        const hh = one<Record<string, unknown>>(x.handouts);
        if (!hh) continue;
        const fileId = (hh.file_id as string | null) ?? null, key = fileId ?? String(hh.id), who = nm(x.from_user);
        const g = groups.get(key);
        if (g) { if (!g.froms!.includes(who)) g.froms!.push(who); continue; }
        groups.set(key, { id: String(hh.id), title: String(hh.title), type: String(hh.item_type), code: one<{ code: string }>(hh.courses)?.code ?? null, at: x.created_at,
          fileMime: one<{ mime: string }>(hh.files)?.mime ?? null, from: who, froms: [who], shareId: x.id, fileId, setId: (hh.set_id as string | null) ?? null });
      }
      const ownFiles = new Map(rows.filter((r) => r.fileId).map((r) => [r.fileId!, r]));
      for (const g of groups.values()) { const mineToo = g.fileId ? ownFiles.get(g.fileId) : undefined; if (mineToo) mineToo.alsoFrom = [...(mineToo.alsoFrom ?? []), ...g.froms!]; }
      const cards = toCards(rows), sharedCards = toCards([...groups.values()].map((g) => ({ ...g, from: names(g.froms!) })));
      setOwn(cards);
      setShared(sharedCards);
      lastList = { uid: me.id, own: cards, parts: rows.filter((r) => r.setId && sets.has(r.setId)), shared: sharedCards };
      if (!syncing) syncing = syncOwn(rows).finally(() => { syncing = null; });
    })().catch(() => { setOffline(true); fromLocal(); });
  }, [me, offline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Your own items are kept on this phone: anything not saved yet is fetched quietly in the background, newest
  // first (up to 40), skipping big files on "data saver".
  async function syncOwn(rows: (Row & { fileId?: string | null })[]) {
    const have = await offlineKeys();
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    for (const r of rows.slice(0, 40)) {
      if (have.has(`h:${r.id}`)) continue;
      const { data } = await sb.from("handouts").select("extracted_text").eq("id", r.id).maybeSingle();
      let blob: Blob | null = null;
      if (r.fileId && !saveData) blob = await downloadFile(r.fileId).catch(() => null);
      if (r.fileId && !blob && !saveData) continue; // try again next time
      const ok = await putOffline({ id: r.id, k: "h", title: r.title, text: data?.extracted_text ?? "", code: r.code, type: r.type, own: true,
        fileId: r.fileId ?? null, mime: r.fileMime, blob });
      if (!ok) break; // the phone is out of space: stop, and try again another time
      have.add(`h:${r.id}`);
      setSaved(new Set(have));
    }
  }

  const needle = q.trim().toLowerCase();
  // "All": your own items (with any buddies who sent the same file), then up to 3 shared files you don't have.
  const ownFileIds = new Set((own ?? []).flatMap((r) => (r.fileId ? [r.fileId] : [])));
  const sharedNew = shared.filter((r) => !r.fileId || !ownFileIds.has(r.fileId));
  const rows = filter === "shared" ? shared : filter === "offline" ? [...(own ?? []), ...ownParts, ...shared, ...schoolSaved].filter((r) => saved.has(`${r.k ?? "h"}:${r.id}`)) : [...sharedNew.slice(0, 3), ...(own ?? [])];
  const shown = rows.filter((r) => match(r, needle));
  const seenIds = new Set<string>();
  const unique = shown.filter((r) => (seenIds.has(r.id) ? false : (seenIds.add(r.id), true)));
  return (
    <>
      <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 12, paddingBottom: 2 }}>
        <button className={`chip${filter === "all" ? " on" : ""}`} onClick={() => setFilter("all")}>All</button>
        <button className={`chip${filter === "shared" ? " on" : ""}`} onClick={() => setFilter("shared")}>
          <Icon name="users" size={15} sw={2.6} />Shared with me{shared.length ? ` (${shared.length})` : ""}
        </button>
        <button className={`chip${filter === "offline" ? " on" : ""}`} onClick={() => setFilter("offline")}><Icon name="check" size={15} sw={3} />Saved offline</button>
      </div>
      <Grid>
        {own === null && [0, 1, 2].map((i) => <div key={i} className="shim" style={{ height: 80, borderRadius: 22 }} />)}
        {own && unique.length === 0 && (needle ? <Empty title="Nothing matches that" body="Try another word, or the course code." />
          : filter === "shared" ? <Empty title="Nothing shared yet" body="When a buddy shares a handout with you, it appears here. Only you can see it." />
          : filter === "offline" ? <Empty title="Nothing saved offline yet" body="Your own uploads are saved for offline automatically. Open anything else and tap Save offline." />
          : <Empty title="Your library is empty" body="Add your handouts, past questions and notes. Kiki can quiz you from them any time, even offline."
              cta={!offline && <Link href="/library/new" className="btn" style={{ width: "auto", padding: "0 22px" }}>Add your first item</Link>} />)}
        {unique.map((r) => (
          <ItemCard key={`${r.k ?? "h"}${r.id}`} r={r} href={r.parts ? `/library/set/${r.id}` : `/library/item/${r.id}?k=${r.k ?? "h"}`} saved={saved.has(`${r.k ?? "h"}:${r.id}`)}
            extra={r.from ? <p className="xs b8 flex items-center gap-1" style={{ marginTop: 5, color: "var(--sky-d)" }}><Icon name="users" size={12} sw={2.6} />Shared by {r.from}{r.fileId && ownFileIds.has(r.fileId) ? " · you have it too" : ""}</p>
              : r.alsoFrom?.length ? <p className="xs b8 flex items-center gap-1" style={{ marginTop: 5, color: "var(--sky-d)" }}><Icon name="users" size={12} sw={2.6} />Also shared by {names([...new Set(r.alsoFrom)])}</p> : undefined} />
        ))}
      </Grid>
      {filter === "all" && sharedNew.length > 3 && (
        <button className="chip" style={{ margin: "14px auto 0", display: "flex" }} onClick={() => setFilter("shared")}>See all {shared.length} shared with you</button>
      )}
    </>
  );
}

// ---------- School library ----------
function SchoolLibrary({ me, q, saved, offline, start }: { me: Me | null; q: string; saved: Set<string>; offline: boolean; start: { dept: string; level: string } | null }) {
  const sb = createClient();
  const [dept, setDept] = useState<{ id: string; name: string } | null>(null);
  const [level, setLevel] = useState("");
  const [session, setSession] = useState("");
  const [cid, setCid] = useState("");
  const [courses, setCourses] = useState<{ id: string; code: string }[]>([]);
  const [classCids, setClassCids] = useState<Set<string>>(new Set());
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
    sb.rpc("school_courses").select("id,code").then(({ data }) => setCourses((data ?? []) as { id: string; code: string }[]));
    sb.from("class_roles").select("role,department_id,level").eq("user_id", me.id).eq("status", "active").gt("ends_at", new Date().toISOString())
      .then(({ data }) => setRoles((data ?? []) as Role[]));
    sb.rpc("is_admin").then(({ data }) => setAdmin(!!data));
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!me?.school || !dept || !level) return;
    setItems(null);
    let r = sb.from("library_items").select("id,title,item_type,year,session,uploader_role,status,created_at,courses(code),files(mime)")
      .eq("school_id", me.school).eq("department_id", dept.id).eq("level", level).neq("status", "removed").order("created_at", { ascending: false }).limit(200);
    if (cid) r = r.eq("course_id", cid);
    if (session) r = r.eq("session", session);
    // The filter chips only offer courses this class actually has items for.
    if (!cid && !session) sb.from("library_items").select("course_id").eq("school_id", me.school).eq("department_id", dept.id).eq("level", level).neq("status", "removed")
      .then(({ data }) => setClassCids(new Set((data ?? []).map((x) => x.course_id as string))));
    r.then(({ data }) => setItems((data ?? []).map((x) => ({ id: x.id, title: x.title, type: x.item_type || "past_question", code: one<{ code: string }>(x.courses)?.code ?? null,
      at: x.created_at, fileMime: one<{ mime: string }>(x.files)?.mime ?? null, year: x.year, session: x.session, role: x.uploader_role, hidden: x.status === "hidden" }))));
  }, [me, dept, level, cid, session]); // eslint-disable-line react-hooks/exhaustive-deps

  const isRep = roles.some((r) => r.department_id === dept?.id && r.level === level);
  if (offline) return <Empty title="The School library needs a connection" body="Items you saved offline are in My library, under Saved offline." />;
  if (me && !me.school) return <Empty title="Pick your school first" body="The School library shows official handouts for your school and class."
    cta={<Link href="/me/edit?pick=school" className="btn" style={{ width: "auto", padding: "0 22px" }}>Pick your school</Link>} />;
  const needle = q.trim().toLowerCase();
  const shown = (items ?? []).filter((r) => match(r, needle));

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

      {(isRep || admin) ? (
        <Link href={`/library/school/new?dept=${dept?.id ?? ""}&level=${level}`} className="card flex items-center gap-3"
          style={{ marginTop: 10, padding: "10px 14px", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))", background: "var(--pt)" }}>
          <Icon name="shield" size={20} style={{ color: "var(--p)" }} />
          <span className="sm b8" style={{ flex: 1 }}>{isRep ? "You're a class rep here." : "You're an admin."} Add an official handout or past question.</span>
          <Icon name="plus" size={20} sw={3} style={{ color: "var(--p)" }} />
        </Link>
      ) : (
        <Link href="/me/class-rep" className="xs b8" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 10, color: "var(--p)" }}>
          <Icon name="shield" size={14} />Are you a class rep? Apply to add official handouts
        </Link>
      )}

      <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 12, paddingBottom: 2 }}>
        <button className={`chip${!cid ? " on" : ""}`} onClick={() => setCid("")}>All courses</button>
        {courses.filter((c) => classCids.has(c.id) || cid === c.id).map((c) => <button key={c.id} className={`chip${cid === c.id ? " on" : ""}`} onClick={() => setCid(c.id)}>{c.code}</button>)}
      </div>
      <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 8, paddingBottom: 2 }}>
        <button className={`chip${!session ? " on" : ""}`} onClick={() => setSession("")}>Every session</button>
        {recentSessions(5).map((s) => <button key={s} className={`chip${session === s ? " on" : ""}`} onClick={() => setSession(s)}>{s}</button>)}
      </div>

      <Grid>
        {items === null && dept && level && [0, 1, 2].map((i) => <div key={i} className="shim" style={{ height: 80, borderRadius: 22 }} />)}
        {me && (!dept || !level) && <Empty title="Choose a class" body="Tap the box above to pick a department and level, and see its official handouts and past questions." />}
        {items && shown.length === 0 && <Empty title={needle ? "Nothing matches that" : "Nothing here yet"}
          body={needle ? "Try another word, or the course code." : "When your class rep adds handouts and past questions for this class, they appear here."} />}
        {shown.map((r) => (
          <ItemCard key={r.id} r={r} href={`/library/item/${r.id}?k=p`} saved={saved.has(`p:${r.id}`)}
            extra={r.role && VERIFIED[r.role] ? <p className="vlabel" style={{ marginTop: 5 }}><Verified size={17} />{VERIFIED[r.role]}</p> : undefined} />
        ))}
      </Grid>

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
