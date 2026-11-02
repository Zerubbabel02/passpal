"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon, Verified } from "@/components/Icon";
import { Avatar, Kiki } from "@/components/Kiki";
import { BottomSheet } from "@/components/Sheet";
import { levelLabel } from "@/lib/levels";
import { modeTags } from "@/lib/tutorMode";
import { modeText, replyText, type TutorStats } from "@/lib/sessions";

type Course = { id: string; code: string };
type Tutor = { bio: string | null; hourly_rate: number | null; subjects: string | null; verification_status: string | null; teach_mode: string | null; left_at: string | null };
type Review = { stars: number; comment: string; name: string; created_at: string };
type Pf = { display_name: string | null; full_name: string | null; avatar_url: string | null; department: string | null; level: string | null; school_short: string | null } | null;

// Tutor profile (blueprint p.19), with the tutor's numbers. Requesting opens a sheet that asks for a course, in person
// or online, a time and a message, then goes straight to the chat, where the two agree everything else.
export default function TutorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const router = useRouter();
  const [t, setT] = useState<Tutor | null>(null);
  const [missing, setMissing] = useState(false);
  const [pf, setPf] = useState<Pf>(null);
  const [codes, setCodes] = useState<Course[]>([]);
  const [me, setMe] = useState("");
  const [open, setOpen] = useState(false);
  const [cid, setCid] = useState("");
  const [when, setWhen] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState("in_person");
  const [stats, setStats] = useState<TutorStats | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("request")) setOpen(true);
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      setMe(user?.id || "");
      const [{ data: tt }, { data: p }, { data: tc }, { data: st }, { data: rv }] = await Promise.all([
        sb.from("tutors").select("bio,hourly_rate,subjects,verification_status,teach_mode,left_at").eq("id", id).maybeSingle(),
        sb.from("public_profiles").select("display_name,full_name,avatar_url,department,level,school_short").eq("id", id).maybeSingle(),
        sb.from("tutor_courses").select("courses(id,code)").eq("tutor_id", id),
        sb.rpc("tutor_stats", { p_ids: [id] }),
        sb.rpc("tutor_reviews", { p_tutor: id }),
      ]);
      if (!tt || (tt as Tutor).left_at) { setMissing(true); return; }
      setT(tt as Tutor);
      setMode((tt as Tutor).teach_mode === "online" ? "online" : "in_person");
      setStats(((st ?? []) as TutorStats[])[0] ?? null);
      setReviews((rv ?? []) as Review[]);
      setPf(p as Pf);
      const cs = ((tc ?? []) as { courses: Course | Course[] }[]).map((r) => (Array.isArray(r.courses) ? r.courses[0] : r.courses)).filter(Boolean);
      setCodes(cs);
      if (cs[0]) setCid(cs[0].id);
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function request() {
    if (!msg.trim()) { setErr("Tell the tutor what you need help with."); return; }
    setBusy(true); setErr("");
    const r = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      action: "request", tutorId: id, courseId: cid || null, mode, preferredAt: when ? new Date(when).toISOString() : null, message: msg.trim(),
    }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(j.error || "Couldn't send your request. Check your connection and try again."); return; }
    router.push(`/tutors/sessions/${j.bookingId}`);
  }

  if (missing) return <main className="pgf"><Link href="/tutors" className="ib" aria-label="Back"><Icon name="chevl" size={20} sw={3} /></Link><p className="mu text-center" style={{ marginTop: 60 }}>This tutor is no longer listed.</p></main>;
  if (!t) return <main className="pgf"><div className="shim" style={{ height: 300, borderRadius: 28 }} /></main>;
  const full = (pf?.full_name || "").trim().split(" ");
  const name = pf?.display_name ? `${pf.display_name}${full[1] ? " " + full[1][0] + "." : ""}` : full[0] ? `${full[0]}${full[1] ? " " + full[1][0] + "." : ""}` : "PassPal tutor";
  const verified = t.verification_status === "verified";

  return (
    <main className="hpage" style={{ paddingBottom: 120, ["--dockw" as string]: "880px" }}>
      <div className="mehead" style={{ height: 170, background: "linear-gradient(135deg, var(--grape), color-mix(in srgb, var(--grape) 55%, var(--sky)))", padding: "calc(env(safe-area-inset-top,0px) + 14px) 20px 0" }}>
        <Link href="/tutors" className="ib" style={{ width: 40, height: 40, background: "rgba(255,255,255,.2)", borderColor: "rgba(255,255,255,.35)", color: "#fff" }} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></Link>
      </div>
      <div style={{ padding: "0 20px", marginTop: -46 }}>
        <div className="flex items-end gap-3">
          <div style={{ border: "4px solid var(--bg)", borderRadius: "50%" }}><Avatar url={pf?.avatar_url} name={name} size={92} bg="var(--grape)" /></div>
          <div style={{ paddingBottom: 6 }}>
            <h1 className="h1" style={{ fontSize: 26 }}>{name}</h1>
            <div style={{ marginTop: 4 }}>{verified ? <span className="vlabel"><Verified size={18} />Verified tutor</span> : <span className="tag">Pending review</span>}</div>
            <div className="flex gap-2 flex-wrap" style={{ marginTop: 6 }}>{pf?.school_short && <span className="tag">{pf.school_short}</span>}{modeTags(t.teach_mode).map((m) => <span key={m} className="tag s">{m}</span>)}</div>
          </div>
        </div>
        <div className="flex gap-3" style={{ marginTop: 16 }}>
          {[[t.hourly_rate ? `₦${t.hourly_rate >= 1000 ? (t.hourly_rate / 1000).toFixed(t.hourly_rate % 1000 ? 1 : 0) + "k" : t.hourly_rate}` : "Free", "Per hour"],
            [String(codes.length), codes.length === 1 ? "Course" : "Courses"], [pf?.level ? levelLabel(pf.level) : "–", "Level"]].map(([v, l]) => (
            <div key={l} className="card text-center" style={{ flex: 1, padding: "10px 4px" }}>
              <p className="f" style={{ fontSize: 20, fontWeight: 700 }}>{v}</p><p className="xs mu b8">{l}</p>
            </div>
          ))}
        </div>
        {stats && stats.average !== null ? (
          <div className="card" style={{ marginTop: 14, padding: 14 }}>
            <div className="flex items-center gap-3">
              <div className="text-center" style={{ width: 70, flex: "none" }}>
                <p className="f" style={{ fontSize: 34, fontWeight: 700, lineHeight: 1 }}>{Number(stats.average).toFixed(1)}</p>
                <p className="xs mu b8" style={{ marginTop: 4 }}>{stats.ratings} ratings</p>
              </div>
              <div className="flex flex-col" style={{ flex: 1, minWidth: 0, gap: 3 }}>
                {[5, 4, 3, 2, 1].map((n) => {
                  const c = stats.stars?.[n - 1] ?? 0;
                  return (
                    <div key={n} className="flex items-center gap-2 xs b8">
                      <span style={{ width: 10 }}>{n}</span>
                      <div className="bar thin" style={{ flex: 1 }}><i style={{ width: `${stats.ratings ? (100 * c) / stats.ratings : 0}%`, background: "var(--gold)" }} /></div>
                      <span className="mu" style={{ width: 22, textAlign: "right" }}>{c}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex gap-3" style={{ marginTop: 12 }}>
              {[[String(stats.sessions), "Sessions"], [stats.completed_pct === null ? "–" : `${stats.completed_pct}%`, "Completed"], [stats.satisfied_pct === null ? "–" : `${stats.satisfied_pct}%`, "Satisfied"]].map(([v, l]) => (
                <div key={l} className="text-center" style={{ flex: 1 }}><p className="f" style={{ fontSize: 18, fontWeight: 700 }}>{v}</p><p className="xs mu b8">{l}</p></div>
              ))}
            </div>
          </div>
        ) : <div style={{ marginTop: 12 }}><span className="tag v">New tutor</span>{!!stats?.sessions && <span className="xs mu b8" style={{ marginLeft: 8 }}>{stats.sessions} session{stats.sessions === 1 ? "" : "s"}</span>}</div>}
        {stats?.reply_minutes != null && <p className="xs mu b8" style={{ marginTop: 10 }}>{replyText(stats.reply_minutes)}</p>}
        {t.bio && <div style={{ marginTop: 18 }}><p className="h3">About</p><p className="mu sm" style={{ marginTop: 6, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{t.bio}</p></div>}
        <div style={{ marginTop: 16 }}>
          <p className="h3">Courses</p>
          <div className="flex gap-2 flex-wrap" style={{ marginTop: 8 }}>
            {codes.map((c) => <span key={c.id} className="tag s">{c.code}</span>)}
            {(t.subjects || "").split(",").filter((s) => s.trim()).map((s) => <span key={s} className="tag">{s.trim()}</span>)}
            {!codes.length && !t.subjects && <span className="xs mu">No courses listed yet.</span>}
          </div>
        </div>
        {reviews.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <p className="h3">What students say</p>
            <div className="flex flex-col gap-2" style={{ marginTop: 8 }}>
              {reviews.map((r, i) => <div key={i} className="card flat" style={{ padding: "10px 12px" }}><p className="xs b8">{"★".repeat(r.stars)} · {r.name}</p><p className="sm mu" style={{ marginTop: 3, lineHeight: 1.45, overflowWrap: "anywhere" }}>{r.comment}</p></div>)}
            </div>
          </div>
        )}
        <div className="card flat flex gap-3" style={{ marginTop: 18, padding: 14, borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 12%, var(--card))" }}>
          <Icon name="shield" size={22} style={{ color: "var(--gold-d)" }} />
          <p className="xs b8" style={{ lineHeight: 1.45 }}>You and {name} talk in PassPal&apos;s chat, and numbers stay hidden so PassPal can protect you both. Payment coming soon.</p>
        </div>
      </div>

      {id !== me && (
        <div className="dock" style={{ bottom: 0, padding: "12px var(--padx) calc(env(safe-area-inset-bottom,0px) + 14px)", background: "linear-gradient(transparent, var(--bg) 30%)" }}>
          <button className="btn" onClick={() => setOpen(true)}>Request a session</button>
        </div>
      )}
      {id === me && <p className="mu text-center sm" style={{ marginTop: 24 }}>This is your tutor profile. <Link href="/tutors/apply" style={{ color: "var(--p)" }}>Edit it</Link></p>}

      <BottomSheet open={open && id !== me} onClose={() => setOpen(false)}>
        <p className="h2">Request a session</p>
        <p className="xs mu b7" style={{ marginTop: 4 }}>with {name}</p>
        <div className="flex flex-col gap-3" style={{ marginTop: 14 }}>
          <div className="flex gap-3">
            <label style={{ flex: 1 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Course</p>
              <select className="inp" value={cid} onChange={(e) => setCid(e.target.value)}>
                <option value="">General</option>
                {codes.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select></label>
            <label style={{ flex: 1.3 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Preferred time</p>
              <input className="inp" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} style={{ fontSize: 14 }} /></label>
          </div>
          {t.teach_mode === "both" && <div><p className="xs mu b8" style={{ marginBottom: 6 }}>How</p>
            <div className="flex gap-2">{["in_person", "online"].map((m) => <button key={m} className={`chip${mode === m ? " on" : ""}`} onClick={() => setMode(m)}>{modeText(m)}</button>)}</div></div>}
          <textarea className="inp" style={{ minHeight: 100 }} placeholder="What do you need help with?" value={msg} onChange={(e) => setMsg(e.target.value)} />
          {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" disabled={busy} onClick={request}>{busy ? "Sending..." : "Send request"}</button>
        </div>
      </BottomSheet>
    </main>
  );
}
