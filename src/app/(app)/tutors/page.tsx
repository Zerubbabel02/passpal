"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { Avatar, Kiki } from "@/components/Kiki";

type T = { id: string; bio: string | null; hourly_rate: number | null; subjects: string | null; verification_status: string | null };
type Pf = { id: string; display_name: string | null; full_name: string | null; avatar_url: string | null };
type Course = { id: string; code: string };
const COLS = ["var(--grape)", "var(--tail)", "var(--sky)", "var(--p)", "var(--gold-d)"];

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

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      setMe(user?.id || "");
      const [{ data }, { data: pcs }, { count }] = await Promise.all([
        sb.from("tutors").select("id,bio,hourly_rate,subjects,verification_status").order("created_at", { ascending: false }),
        user ? sb.from("profile_courses").select("courses(id,code)").eq("profile_id", user.id) : Promise.resolve({ data: [] }),
        sb.from("bookings").select("id", { count: "exact", head: true }),
      ]);
      setHasSessions((count ?? 0) > 0);
      const list = ((data ?? []) as T[]).sort((a, b) => Number(b.verification_status === "verified") - Number(a.verification_status === "verified"));
      setTs(list);
      setCourses(((pcs ?? []) as { courses: Course | Course[] }[]).map((r) => (Array.isArray(r.courses) ? r.courses[0] : r.courses)).filter(Boolean));
      const ids = list.map((t) => t.id);
      if (!ids.length) return;
      const [{ data: ps }, { data: cs }] = await Promise.all([
        sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids),
        sb.from("tutor_courses").select("tutor_id,courses(id,code)").in("tutor_id", ids),
      ]);
      setPf(Object.fromEntries(((ps ?? []) as Pf[]).map((p) => [p.id, p])));
      const m: Record<string, Course[]> = {};
      ((cs ?? []) as { tutor_id: string; courses: Course | Course[] }[]).forEach((r) => {
        const c = Array.isArray(r.courses) ? r.courses[0] : r.courses;
        if (c) (m[r.tutor_id] ||= []).push(c);
      });
      setTc(m);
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
    return !needle || `${nm(t.id)} ${(tc[t.id] || []).map((c) => c.code).join(" ")} ${t.subjects ?? ""}`.toLowerCase().includes(needle);
  });
  const amTutor = (ts ?? []).some((t) => t.id === me);

  return (
    <main className="pg">
      <div className="flex items-center justify-between">
        <h1 className="h1">Tutors</h1>
        <div className="flex gap-2">
          {(hasSessions || amTutor) && <Link href="/tutors/sessions" className="chip" style={{ height: 38 }}><Icon name="calendar" size={16} sw={2.6} />Sessions</Link>}
          <Link href="/tutors/apply" className="chip on" style={{ height: 38 }}>{amTutor ? "Edit profile" : "Become one"}</Link>
        </div>
      </div>
      <div className="relative" style={{ marginTop: 12 }}>
        <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
        <input className="inp" style={{ paddingLeft: 40 }} placeholder="Search by course or name" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {courses.length > 0 && (
        <div className="flex gap-2 noscroll" style={{ overflowX: "auto", margin: "12px -20px 0", padding: "0 20px 2px" }}>
          <button className={`chip${!cid ? " on" : ""}`} onClick={() => setCid("")}>All</button>
          {courses.map((c) => <button key={c.id} className={`chip${cid === c.id ? " on" : ""}`} onClick={() => setCid(c.id)}>{c.code}</button>)}
        </div>
      )}
      <div className="flex flex-col gap-3" style={{ marginTop: 14 }}>
        {ts === null && [0, 1].map((i) => <div key={i} className="shim" style={{ height: 140, borderRadius: 22 }} />)}
        {ts && shown.length === 0 && (
          <div className="flex flex-col items-center text-center" style={{ marginTop: 26 }}>
            <Kiki mood="sleep" size={130} />
            <p className="h2" style={{ marginTop: 6 }}>{ts.length ? "No tutor for that yet" : "No tutors yet"}</p>
            <p className="mu sm" style={{ margin: "6px 0 16px", maxWidth: 270 }}>Did well in a course? Help your classmates and earn from it.</p>
            <Link href="/tutors/apply" className="btn" style={{ width: "auto", padding: "0 22px" }}>Become a tutor</Link>
          </div>
        )}
        {shown.map((t, i) => (
          <div key={t.id} className="card" style={{ padding: 14 }}>
            <Link href={`/tutors/${t.id}`} className="flex gap-3" style={{ alignItems: "flex-start" }}>
              <Avatar url={pf[t.id]?.avatar_url} name={nm(t.id)} size={50} bg={COLS[i % COLS.length]} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="h3" style={{ fontSize: 17 }}>{nm(t.id)}{t.id === me && <span className="xs mu"> (you)</span>}</p>
                <div style={{ marginTop: 5 }}>
                  {t.verification_status === "verified" ? <span className="tag g"><Icon name="shield" size={12} sw={2.6} />Verified</span> : <span className="tag">Pending review</span>}
                </div>
                <div className="flex gap-2 flex-wrap" style={{ marginTop: 8 }}>
                  {(tc[t.id] || []).map((c) => <span key={c.id} className="tag s">{c.code}</span>)}
                  {t.subjects && t.subjects.split(",").filter(Boolean).slice(0, 2).map((s) => <span key={s} className="tag">{s.trim()}</span>)}
                </div>
              </div>
            </Link>
            <div className="flex items-center justify-between" style={{ marginTop: 12 }}>
              <p className="f" style={{ fontSize: 18, fontWeight: 700 }}>{t.hourly_rate ? `₦${t.hourly_rate.toLocaleString()}` : "Free"}<span className="xs mu b8"> / hour</span></p>
              {t.id !== me && <Link href={`/tutors/${t.id}?request=1`} className="btn sm2" style={{ width: "auto", padding: "0 18px", marginBottom: 4 }}>Request</Link>}
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
