"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient, localUser } from "@/lib/supabase/client";
import { Icon, Verified } from "@/components/Icon";
import { Avatar, Kiki } from "@/components/Kiki";
import { modeTags } from "@/lib/tutorMode";
import type { TutorStats } from "@/lib/sessions";

type T = { id: string; bio: string | null; hourly_rate: number | null; subjects: string | null; verification_status: string | null; teach_mode: string | null };
type Place = { id: string; school_id: string | null; school_short: string | null; state: string | null };
type Where = "school" | "online" | "near";
type Pf = { id: string; display_name: string | null; full_name: string | null; avatar_url: string | null };
type Course = { id: string; code: string };
const COLS = ["var(--grape)", "var(--tail)", "var(--sky)", "var(--p)", "var(--gold-d)"];
// What this tab last showed, kept while the app stays open: coming back shows it at once and fresh data replaces it.
let last: { uid: string; ts: T[]; pf: Record<string, Pf>; tc: Record<string, Course[]>; courses: Course[]; hasSessions: boolean; places: Record<string, Place>; mySchool: { id: string; short: string; state: string | null } | null; stats: Record<string, TutorStats>; online: boolean } | null = null;

// Tutors tab (blueprint p.19). Verified tutors first; pending ones are visible but clearly labelled.
export default function Tutors() {
  const sb = createClient();
  const [ts, setTs] = useState<T[] | null>(null);
  const [pf, setPf] = useState<Record<string, Pf>>({});
  const [tc, setTc] = useState<Record<string, Course[]>>({});
  const [courses, setCourses] = useState<Course[]>([]);
  const [cid, setCid] = useState("");
  const [q, setQ] = useState("");
  const [me, setMe] = useState("");
  const [hasSessions, setHasSessions] = useState(false);
  const [where, setWhere] = useState<Where>("school");
  const [places, setPlaces] = useState<Record<string, Place>>({});
  const [mySchool, setMySchool] = useState<{ id: string; short: string; state: string | null } | null>(null);
  const [stats, setStats] = useState<Record<string, TutorStats>>({});

  useEffect(() => {
    (async () => {
      const user = await localUser(sb);
      setMe(user?.id || "");
      const seen = user && last?.uid === user.id ? last : null;
      if (seen) { setTs(seen.ts); setPf(seen.pf); setTc(seen.tc); setCourses(seen.courses); setHasSessions(seen.hasSessions); setPlaces(seen.places); setMySchool(seen.mySchool); setStats(seen.stats); if (seen.online) setWhere("online"); }
      const [{ data }, { data: pcs }, { count }, { data: pl }, { data: myP }] = await Promise.all([
        sb.from("tutors").select("id,bio,hourly_rate,subjects,verification_status,teach_mode").or("verification_status.is.null,verification_status.neq.rejected").is("left_at", null).order("created_at", { ascending: false }),
        user ? sb.from("profile_courses").select("courses(id,code)").eq("profile_id", user.id) : Promise.resolve({ data: [] }),
        sb.from("bookings").select("id", { count: "exact", head: true }),
        sb.rpc("tutor_places"),
        user ? sb.from("profiles").select("schools!profiles_school_id_fkey(id,short,name,state)").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const placeMap = Object.fromEntries(((pl ?? []) as Place[]).map((x) => [x.id, x]));
      setPlaces(placeMap);
      const s = myP?.schools as unknown as { id: string; short: string; name: string; state: string | null } | { id: string; short: string; name: string; state: string | null }[] | null;
      const sch = (Array.isArray(s) ? s[0] : s) ?? null;
      setMySchool(sch);
      // Open universities have students spread out, so they start on Online. So does anyone with no school yet.
      const online = !sch || /open univ|distance/i.test(sch.name) || /^miva/i.test(sch.short);
      if (online) setWhere("online");
      setHasSessions((count ?? 0) > 0);
      const list = ((data ?? []) as T[]).sort((a, b) => Number(b.verification_status === "verified") - Number(a.verification_status === "verified"));
      if (!seen || !list.length) setTs(list);
      const mine = ((pcs ?? []) as { courses: Course | Course[] }[]).map((r) => (Array.isArray(r.courses) ? r.courses[0] : r.courses)).filter(Boolean);
      setCourses(mine);
      const ids = list.map((t) => t.id);
      if (!ids.length) return;
      const [{ data: ps }, { data: cs }, { data: st }] = await Promise.all([
        sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids),
        sb.from("tutor_courses").select("tutor_id,courses(id,code)").in("tutor_id", ids),
        sb.rpc("tutor_stats", { p_ids: ids }),
      ]);
      const sm = Object.fromEntries(((st ?? []) as TutorStats[]).map((x) => [x.tutor_id, x]));
      setStats(sm);
      // Verified first, then the adjusted score, so one 5-star rating can't outrank a long record.
      const sorted = [...list].sort((a, b) => Number(b.verification_status === "verified") - Number(a.verification_status === "verified") || (sm[b.id]?.score ?? 0) - (sm[a.id]?.score ?? 0));
      setTs(sorted);
      const pfMap = Object.fromEntries(((ps ?? []) as Pf[]).map((p) => [p.id, p]));
      setPf(pfMap);
      const m: Record<string, Course[]> = {};
      ((cs ?? []) as { tutor_id: string; courses: Course | Course[] }[]).forEach((r) => {
        const c = Array.isArray(r.courses) ? r.courses[0] : r.courses;
        if (c) (m[r.tutor_id] ||= []).push(c);
      });
      setTc(m);
      if (user) last = { uid: user.id, ts: sorted, pf: pfMap, tc: m, courses: mine, hasSessions: (count ?? 0) > 0, places: placeMap, mySchool: sch, stats: sm, online };
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const nm = (id: string) => {
    const p = pf[id];
    const full = (p?.full_name || "").trim().split(" ");
    return p?.display_name ? p.display_name : full[0] ? `${full[0]}${full[1] ? " " + full[1][0] + "." : ""}` : "PassPal tutor";
  };
  const needle = q.trim().toLowerCase();
  const shown = (ts ?? []).filter((t) => {
    if (cid && !(tc[t.id] || []).some((c) => c.id === cid)) return false;
    const pl = places[t.id];
    if (where === "school" && pl?.school_id !== mySchool?.id) return false;
    if (where === "online" && t.teach_mode !== "online" && t.teach_mode !== "both") return false;
    if (where === "near" && (!mySchool?.state || pl?.state !== mySchool.state)) return false;
    return !needle || `${nm(t.id)} ${(tc[t.id] || []).map((c) => c.code).join(" ")} ${t.subjects ?? ""}`.toLowerCase().includes(needle);
  });
  const mine = (ts ?? []).find((t) => t.id === me);

  return (
    <main className="pg">
      <div className="flex items-center justify-between">
        <h1 className="h1">Tutors</h1>
        {(hasSessions || mine) && (
          <Link href="/tutors/sessions" className="ib" style={{ width: 42, height: 42 }} aria-label="My sessions"><Icon name="calendar" size={20} /></Link>
        )}
      </div>

      {ts !== null && (mine ? (
        // Already a tutor: your profile and its review status.
        <div className="card flex items-center gap-3" style={{ marginTop: 12, padding: 12, background: "linear-gradient(135deg, color-mix(in srgb, var(--gold) 22%, var(--card)), var(--card) 70%)", borderColor: "color-mix(in srgb, var(--gold) 45%, var(--cb))" }}>
          <Avatar url={pf[me]?.avatar_url} name={nm(me)} size={48} bg="var(--gold-d)" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="h3" style={{ fontSize: 15.5 }}>Your tutor profile</p>
            <div style={{ marginTop: 4 }}>{mine.verification_status === "verified" ? <span className="vlabel"><Verified size={17} />Verified tutor</span> : <span className="tag y">Pending review</span>}</div>
          </div>
          <Link href={`/tutors/${me}`} className="chip" style={{ height: 34 }}>View</Link>
          <Link href="/tutors/apply" className="chip on" style={{ height: 34 }}>Edit</Link>
        </div>
      ) : (
        // Not a tutor yet: invite them.
        <Link href="/tutors/apply" className="card flex items-center gap-3" style={{ marginTop: 12, padding: "10px 14px", overflow: "hidden", background: "linear-gradient(135deg, color-mix(in srgb, var(--gold) 30%, var(--card)), color-mix(in srgb, var(--grape) 14%, var(--card)))", borderColor: "color-mix(in srgb, var(--gold) 50%, var(--cb))" }}>
          <Kiki mood="happy" cap size={78} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="h3">Aced a course? Teach it.</p>
            <p className="xs mu b7" style={{ marginTop: 2 }}>Help your classmates and earn from it.</p>
            <span className="btn gold sm2" style={{ width: "auto", display: "inline-flex", padding: "0 16px", marginTop: 8, marginBottom: 4, height: 36, fontSize: 14 }}>Become a tutor</span>
          </div>
        </Link>
      ))}
      <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 12, paddingBottom: 2 }}>
        {mySchool && <button className={`chip${where === "school" ? " on" : ""}`} onClick={() => setWhere("school")}>My school</button>}
        <button className={`chip${where === "online" ? " on" : ""}`} onClick={() => setWhere("online")}>Online anywhere</button>
        {mySchool?.state && <button className={`chip${where === "near" ? " on" : ""}`} onClick={() => setWhere("near")}>Near me</button>}
      </div>
      <div className="relative" style={{ marginTop: 12 }}>
        <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
        <input className="inp" style={{ paddingLeft: 40 }} placeholder="Search by course or name" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {courses.length > 0 && (
        <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 12, paddingBottom: 2 }}>
          <button className={`chip${!cid ? " on" : ""}`} onClick={() => setCid("")}>All</button>
          {courses.map((c) => <button key={c.id} className={`chip${cid === c.id ? " on" : ""}`} onClick={() => setCid(c.id)}>{c.code}</button>)}
        </div>
      )}
      {/* One column on phones, two or three side by side on bigger screens. */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" style={{ marginTop: 14 }}>
        {ts === null && [0, 1, 2].map((i) => <div key={i} className="shim" style={{ height: 88, borderRadius: 22 }} />)}
        {ts && shown.length === 0 && (
          <div className="flex flex-col items-center text-center col-span-full" style={{ marginTop: 26 }}>
            <Kiki mood="sleep" size={130} />
            <p className="h2" style={{ marginTop: 6 }}>{where === "school" && !needle && !cid ? `No tutors at ${mySchool?.short ?? "your school"} yet` : where === "online" && !needle && !cid ? "No online tutors yet" : ts.length ? "No tutor for that yet" : "No tutors yet"}</p>
            {where !== "online" && <button className="chip" style={{ marginTop: 10 }} onClick={() => setWhere("online")}>See online tutors</button>}
            <p className="mu sm" style={{ margin: "6px 0 16px", maxWidth: 270 }}>Did well in a course? Help your classmates and earn from it.</p>
            <Link href="/tutors/apply" className="btn" style={{ width: "auto", padding: "0 22px" }}>Become a tutor</Link>
          </div>
        )}
        {shown.map((t, i) => {
          const col = COLS[i % COLS.length];
          const verified = t.verification_status === "verified";
          // Compact, so 3 or 4 fit on a phone screen: photo, then name and courses, then price and Request.
          // The whole card opens the profile (the link is stretched over it); Request sits on top of that link.
          return (
            <div key={t.id} className="card tcard" style={{
              background: `linear-gradient(135deg, color-mix(in srgb, ${col} 13%, var(--card)) 0%, var(--card) 62%)`,
              borderColor: `color-mix(in srgb, ${col} 28%, var(--cb))` }}>
              <Link href={`/tutors/${t.id}`} className="tcard-link" aria-label={`${nm(t.id)}${verified ? ", verified tutor" : ""}. Open profile`} />
              <div style={{ flex: "none", borderRadius: "50%", padding: 2.5, background: `linear-gradient(160deg, ${col}, color-mix(in srgb, ${col} 35%, var(--card)))` }}>
                <div style={{ borderRadius: "50%", border: "2.5px solid var(--card)", display: "flex" }}>
                  <Avatar url={pf[t.id]?.avatar_url} name={nm(t.id)} size={54} bg={col} />
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="flex items-center" style={{ gap: 5, minWidth: 0 }}>
                  <p className="h3" style={{ fontSize: 16, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {nm(t.id)}{t.id === me && <span className="xs mu"> (you)</span>}
                  </p>
                  {verified && <Verified size={19} label="Verified tutor" />}
                </div>
                <div className="tcard-tags">
                  {stats[t.id]?.average != null ? <span className="tag y">★ {Number(stats[t.id].average).toFixed(1)} ({stats[t.id].ratings})</span> : <span className="tag v">New tutor</span>}
                  {!verified && <span className="tag y">Pending</span>}
                  {places[t.id]?.school_short && <span className="tag">{places[t.id].school_short}</span>}
                  {modeTags(t.teach_mode).map((m) => <span key={m} className="tag g">{m}</span>)}
                  {(tc[t.id] || []).map((c) => <span key={c.id} className="tag s">{c.code}</span>)}
                  {t.subjects && t.subjects.split(",").filter(Boolean).slice(0, 2).map((s) => <span key={s} className="tag">{s.trim()}</span>)}
                </div>
              </div>
              <div className="tcard-end">
                <p className="f" style={{ fontSize: 16, fontWeight: 700, whiteSpace: "nowrap" }}>{t.hourly_rate ? `₦${t.hourly_rate.toLocaleString()}` : "Free"}<span className="xs mu b8">{t.hourly_rate ? "/hr" : ""}</span></p>
                {t.id !== me && <Link href={`/tutors/${t.id}?request=1`} className="btn sm2">Request</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
