"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { TYPE } from "@/lib/library";

type Item = { id: string; title: string; created_at: string; item_type?: string; year?: string | null; uploader_name?: string | null; uploaded_by?: string | null; code?: string | null };
type Course = { id: string; code: string };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

// Library (blueprint p.15): private handouts and the shared past-questions library, side by side.
export default function Library() {
  const sb = createClient();
  const [tab, setTab] = useState<"mine" | "papers">("mine");
  const [courses, setCourses] = useState<Course[]>([]);
  const [cid, setCid] = useState("");
  const [q, setQ] = useState("");
  const [me, setMe] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("tab") === "papers") setTab("papers");
    sb.from("courses").select("id, code").order("code").then(({ data }) => data && setCourses(data as Course[]));
    sb.auth.getUser().then(({ data }) => setMe(data.user?.id || ""));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setItems(null);
    const map = (rows: Record<string, unknown>[] | null) => (rows ?? []).map((r) => ({ ...r, code: one(r.courses as { code: string } | null)?.code ?? null }) as Item);
    if (tab === "mine") {
      let r = sb.from("handouts").select("id,title,created_at,courses(code)").order("created_at", { ascending: false }).limit(100);
      if (cid) r = r.eq("course_id", cid);
      r.then(({ data }) => setItems(map(data)));
    } else {
      let r = sb.from("library_items").select("id,title,item_type,year,uploader_name,uploaded_by,created_at,courses(code)").order("created_at", { ascending: false }).limit(100);
      if (cid) r = r.eq("course_id", cid);
      r.then(({ data }) => setItems(map(data)));
    }
  }, [tab, cid]); // eslint-disable-line react-hooks/exhaustive-deps

  const needle = q.trim().toLowerCase();
  const shown = (items ?? []).filter((i) => !needle || `${i.title} ${i.code ?? ""} ${i.year ?? ""}`.toLowerCase().includes(needle));
  const newHref = `/library/new?kind=${tab === "mine" ? "handout" : "paper"}`;

  return (
    <main className="pg">
      <div className="flex items-center justify-between">
        <h1 className="h1">Library</h1>
        <Link href={newHref} className="av" aria-label={tab === "mine" ? "Add a handout" : "Upload a past question"}
          style={{ width: 44, height: 44, background: "var(--p)", color: "var(--onp)", boxShadow: "0 3px 0 var(--pd)" }}><Icon name="plus" size={24} sw={3} /></Link>
      </div>
      <div className="seg" style={{ marginTop: 12 }}>
        <button className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")}>My handouts</button>
        <button className={tab === "papers" ? "on" : ""} onClick={() => setTab("papers")}>Past questions</button>
      </div>
      <div className="relative" style={{ marginTop: 12 }}>
        <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
        <input className="inp" style={{ paddingLeft: 40 }} placeholder="Search by title, course or year" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 12, paddingBottom: 2 }}>
        <button className={`chip${!cid ? " on" : ""}`} onClick={() => setCid("")}>All</button>
        {courses.map((c) => <button key={c.id} className={`chip${cid === c.id ? " on" : ""}`} onClick={() => setCid(c.id)}>{c.code}</button>)}
      </div>

      {/* One column on phones, two or three side by side on bigger screens. */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" style={{ marginTop: 14 }}>
        {items === null && [0, 1, 2].map((i) => <div key={i} className="shim" style={{ height: 88, borderRadius: 22 }} />)}
        {items && shown.length === 0 && (
          <div className="flex flex-col items-center text-center col-span-full" style={{ marginTop: 30 }}>
            <Kiki mood="sleep" size={140} />
            <p className="h2" style={{ marginTop: 6 }}>{needle ? "Nothing matches that" : tab === "mine" ? "No handouts yet" : "No past questions yet"}</p>
            <p className="mu sm" style={{ margin: "6px 0 18px", maxWidth: 270 }}>
              {tab === "mine" ? "Save your notes once and Kiki can quiz you from them any time." : "Be the first to share a past question with your class."}
            </p>
            {!needle && <Link href={newHref} className="btn" style={{ width: "auto", padding: "0 22px" }}>{tab === "mine" ? "Add your first handout" : "Share a past question"}</Link>}
          </div>
        )}
        {shown.map((i) => {
          const [label, tc, col] = tab === "mine" ? TYPE.handout : TYPE[i.item_type || "past_question"] ?? TYPE.past_question;
          return (
            <Link key={i.id} href={`/library/item/${i.id}?k=${tab === "mine" ? "h" : "p"}`} className="card flex items-center gap-3" style={{ padding: 14 }}>
              <span className="ico-t" style={{ width: 48, height: 48, background: `color-mix(in srgb, ${col} 16%, var(--card))`, color: col, boxShadow: "none" }}><Icon name="book" size={22} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="h3" style={{ fontSize: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.title}</p>
                <div className="flex gap-2 flex-wrap" style={{ marginTop: 6 }}>
                  <span className={`tag ${tc}`}>{tab === "mine" ? "My notes" : label}</span>
                  {i.year && <span className="tag">{i.year}</span>}
                  {i.code && <span className="tag">{i.code}</span>}
                </div>
                {tab === "papers" && <p className="xs mu" style={{ marginTop: 6 }}>Shared by {i.uploaded_by === me ? "you" : i.uploader_name || "a classmate"}</p>}
              </div>
              <Icon name="chev" size={20} sw={3} className="fa" />
            </Link>
          );
        })}
      </div>
    </main>
  );
}
