"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon, Verified } from "@/components/Icon";
import { Avatar, Kiki } from "@/components/Kiki";
import { BottomSheet } from "@/components/Sheet";
import { ContactButtons } from "@/components/Contacts";
import { hasContact, loadContacts, normPhone, prettyPhone, saveWhatsApp, type Contacts } from "@/lib/contacts";
import { levelLabel } from "@/lib/levels";
import { modeTags } from "@/lib/tutorMode";

type Course = { id: string; code: string };
type Tutor = { bio: string | null; hourly_rate: number | null; subjects: string | null; verification_status: string | null; teach_mode: string | null };
type Pf = { display_name: string | null; full_name: string | null; avatar_url: string | null; department: string | null; level: string | null; school_short: string | null } | null;

// Tutor profile (blueprint p.19). Requesting opens a sheet that asks for a course, a time and a message, and
// for the student's WhatsApp number if their profile has none (the tutor sees it only after accepting).
// Once the tutor has accepted a request, their contact buttons show here too.
export default function TutorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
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
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [mine, setMine] = useState<Contacts | null | undefined>(undefined); // undefined: not loaded (yet)
  const [theirs, setTheirs] = useState<Contacts | null>(null);
  const [wa, setWa] = useState("");

  useEffect(() => {
    if (new URLSearchParams(location.search).get("request")) setOpen(true);
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      setMe(user?.id || "");
      if (user) loadContacts(sb, user.id).then(setMine).catch(() => {});
      if (user && user.id !== id) loadContacts(sb, id).then(setTheirs).catch(() => {}); // only there after an accepted request
      const [{ data: tt }, { data: p }, { data: tc }] = await Promise.all([
        sb.from("tutors").select("bio,hourly_rate,subjects,verification_status,teach_mode").eq("id", id).maybeSingle(),
        sb.from("public_profiles").select("display_name,full_name,avatar_url,department,level,school_short").eq("id", id).maybeSingle(),
        sb.from("tutor_courses").select("courses(id,code)").eq("tutor_id", id),
      ]);
      if (!tt) { setMissing(true); return; }
      setT(tt as Tutor);
      setPf(p as Pf);
      const cs = ((tc ?? []) as { courses: Course | Course[] }[]).map((r) => (Array.isArray(r.courses) ? r.courses[0] : r.courses)).filter(Boolean);
      setCodes(cs);
      if (cs[0]) setCid(cs[0].id);
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function request() {
    if (!msg.trim()) { setErr("Tell the tutor what you need help with."); return; }
    const n = mine?.whatsapp ? null : normPhone(wa);
    if (n === undefined) { setErr("That WhatsApp number doesn't look right. Type it like 0803 123 4567."); return; }
    if (!n && !hasContact(mine)) { setErr("Add your WhatsApp number so the tutor can reach you once they accept."); return; }
    setBusy(true); setErr("");
    if (n) {
      const alsoPhone = mine !== undefined && !mine?.phone; // only fill the call number when we know there's none
      const e = await saveWhatsApp(sb, me, n, alsoPhone);
      if (e) { setBusy(false); setErr(e); return; }
      if (mine !== undefined) setMine({ ...(mine ?? { phone: null, telegram: null, instagram: null, other_url: null }), whatsapp: n, phone: mine?.phone ?? (alsoPhone ? n : null) });
      setWa("");
    }
    const whenTxt = when ? new Date(when).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
    const { data: booked, error } = await sb.from("bookings").insert({
      student_id: me, tutor_id: id, course_id: cid || null, amount: t?.hourly_rate ?? null,
      message: `${whenTxt ? `When: ${whenTxt}\n` : ""}${msg.trim()}`,
    }).select("id").single();
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setDone(true); setOpen(false);
    fetch("/api/sessions/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: booked.id }) }).catch(() => {});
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
        {t.bio && <div style={{ marginTop: 18 }}><p className="h3">About</p><p className="mu sm" style={{ marginTop: 6, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{t.bio}</p></div>}
        <div style={{ marginTop: 16 }}>
          <p className="h3">Courses</p>
          <div className="flex gap-2 flex-wrap" style={{ marginTop: 8 }}>
            {codes.map((c) => <span key={c.id} className="tag s">{c.code}</span>)}
            {(t.subjects || "").split(",").filter((s) => s.trim()).map((s) => <span key={s} className="tag">{s.trim()}</span>)}
            {!codes.length && !t.subjects && <span className="xs mu">No courses listed yet.</span>}
          </div>
        </div>
        <div className="card flat flex gap-3" style={{ marginTop: 18, padding: 14, borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 12%, var(--card))" }}>
          <Icon name="shield" size={22} style={{ color: "var(--gold-d)" }} />
          <p className="xs b8" style={{ lineHeight: 1.45 }}>When {name} accepts your request, you&apos;ll both see each other&apos;s WhatsApp and contacts. Payments aren&apos;t handled in PassPal yet: agree the fee together and pay directly, ideally after the session.</p>
        </div>
        {theirs && hasContact(theirs) && (
          <div className="card" style={{ marginTop: 18, padding: 16 }}>
            <p className="h3">Contact {name}</p>
            <p className="xs mu b7" style={{ margin: "4px 0 12px" }}>{name} accepted your session request.</p>
            <ContactButtons c={theirs} waText="Hi! I'm messaging from PassPal about our tutoring session." />
          </div>
        )}
        {done && (
          <div className="card pop flex items-center gap-3" style={{ marginTop: 18, padding: 14, background: "var(--pt)", borderColor: "var(--p)" }}>
            <Kiki mood="cheer" size={70} />
            <div><p className="h3">Request sent!</p><p className="xs mu b7">{name} will accept or decline. Once they accept, you&apos;ll both see each other&apos;s contacts in <Link href="/tutors/sessions" style={{ color: "var(--p)" }}>My sessions</Link>.</p></div>
          </div>
        )}
      </div>

      {id !== me && !done && (
        <div className="dock" style={{ bottom: 0, padding: "12px var(--padx) calc(env(safe-area-inset-bottom,0px) + 14px)", background: "linear-gradient(transparent, var(--bg) 30%)" }}>
          <button className="btn" onClick={() => setOpen(true)}>Request a session</button>
        </div>
      )}
      {id === me && <p className="mu text-center sm" style={{ marginTop: 24 }}>This is your tutor profile. <Link href="/tutors/apply" style={{ color: "var(--p)" }}>Edit it</Link></p>}

      <BottomSheet open={open && id !== me && !done} onClose={() => setOpen(false)}>
        <p className="h2">Request a session</p>
        <p className="xs mu b7" style={{ marginTop: 4 }}>with {name}</p>
        <div className="flex flex-col gap-3" style={{ marginTop: 14 }}>
          <div className="flex gap-3">
            <label style={{ flex: 1 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>Course</p>
              <select className="inp" value={cid} onChange={(e) => setCid(e.target.value)}>
                <option value="">General</option>
                {codes.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select></label>
            <label style={{ flex: 1.3 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>When</p>
              <input className="inp" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} style={{ fontSize: 14 }} /></label>
          </div>
          <textarea className="inp" style={{ minHeight: 100 }} placeholder="What do you need help with?" value={msg} onChange={(e) => setMsg(e.target.value)} />
          {mine?.whatsapp ? (
            <p className="xs mu b7"><Icon name="lock" size={12} sw={2.6} style={{ display: "inline-block", verticalAlign: -1 }} /> If {name} accepts, they&apos;ll see your WhatsApp ({prettyPhone(mine.whatsapp)}). <Link href="/me/edit#contacts" style={{ color: "var(--p)" }}>Change</Link></p>
          ) : (
            <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Your WhatsApp number{hasContact(mine) ? " (optional)" : ""}</p>
              <input className="inp" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={wa} onChange={(e) => setWa(e.target.value)} />
              <p className="xs mu b7" style={{ marginTop: 6 }}><Icon name="lock" size={12} sw={2.6} style={{ display: "inline-block", verticalAlign: -1 }} /> {name} sees it only if they accept. It&apos;s saved to your profile&apos;s contact details.</p></label>
          )}
          {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" disabled={busy} onClick={request}>{busy ? "Sending..." : "Send request"}</button>
        </div>
      </BottomSheet>
    </main>
  );
}
