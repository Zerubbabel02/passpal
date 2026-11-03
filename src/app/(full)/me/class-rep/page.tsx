"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { PageHead } from "@/components/Sheet";
import { shrink } from "@/components/FilePick";
import { currentSession, recentSessions } from "@/lib/library";
import { mb } from "@/lib/offline";
import { myRoles, untilLabel, type Role } from "@/lib/classRep";
import RepDashboard from "./RepDashboard";
import { levelLabel, levelsFor } from "@/lib/levels";

type Me = { id: string; school: string | null; short: string | null; dept: string | null; deptName: string | null; level: string | null };
type App = { id: string; role: string; level: string; session: string; status: string; reason: string | null; created_at: string; department_id: string };
const PROOF_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

// Class reps apply here with any proof they have; an admin checks it and approves or says why not.
// Once approved, this page becomes their class rep dashboard (RepDashboard) for as long as the role runs.
// One class rep and up to two assistants per class; powers last one session (12 months).
export default function ClassRep() {
  const sb = createClient();
  const pickRef = useRef<HTMLInputElement>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [apps, setApps] = useState<App[] | null>(null);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [role, setRole] = useState<"rep" | "assistant">("rep");
  const [level, setLevel] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [session, setSession] = useState(currentSession());
  const [note, setNote] = useState("");
  const [proofs, setProofs] = useState<{ blob: Blob; name: string; type: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function load() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    const [{ data: p }, { data: a }, r] = await Promise.all([
      sb.from("profiles").select("school_id,department_id,level,schools!profiles_school_id_fkey(short,kind),departments!profiles_department_id_fkey(name)").eq("id", user.id).maybeSingle(),
      sb.from("rep_applications").select("id,role,level,session,status,reason,created_at,department_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5),
      myRoles(sb, user.id),
    ]);
    const one = <T,>(x: unknown) => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;
    setMe({ id: user.id, school: p?.school_id ?? null, short: one<{ short: string }>(p?.schools)?.short ?? null, dept: p?.department_id ?? null,
      deptName: one<{ name: string }>(p?.departments)?.name ?? null, level: p?.level ?? null });
    setKind(one<{ kind: string }>(p?.schools)?.kind ?? null);
    if (p?.level) setLevel((l) => l || p.level);
    setApps((a ?? []) as App[]);
    setRoles(r);
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(files: FileList | null) {
    setErr("");
    for (const f of Array.from(files ?? []).slice(0, 6 - proofs.length)) {
      const blob = f.type.startsWith("image/") ? await shrink(f, 1800) : f;
      const type = blob.type || f.type;
      if (!PROOF_TYPES.includes(type)) { setErr("Add PDFs or photos (JPG or PNG)."); continue; }
      if (blob.size > 10 * 1024 * 1024) { setErr("Each file can be up to 10 MB."); continue; }
      setProofs((p) => [...p, { blob, name: f.name, type }]);
    }
    if (pickRef.current) pickRef.current.value = "";
  }

  async function send() {
    if (!me?.school || !me.dept) return setErr("Pick your school and department first (Profile, then Edit profile).");
    if (!proofs.length) return setErr("Add at least one proof.");
    setBusy(true); setErr("");
    try {
      const paths: string[] = [];
      for (const p of proofs) {
        const ext = p.type === "application/pdf" ? "pdf" : p.type.split("/")[1].replace("jpeg", "jpg");
        const path = `${me.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await sb.storage.from("proofs").upload(path, p.blob, { contentType: p.type });
        if (error) throw new Error("A proof didn't upload. Check your connection and try again.");
        paths.push(path);
      }
      const { error } = await sb.from("rep_applications").insert({ user_id: me.id, school_id: me.school, department_id: me.dept, level, session, role, note: note.trim() || null, proofs: paths });
      if (error) throw new Error(/one_pending/.test(error.message) ? "You already have an application waiting." : "Couldn't send it. Try again.");
      setProofs([]); setNote("");
      await load();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function withdraw(id: string) {
    await sb.from("rep_applications").delete().eq("id", id);
    load();
  }

  const pending = apps?.find((a) => a.status === "pending");
  const lastNo = apps?.[0]?.status === "rejected" ? apps[0] : null;
  if (roles === null || !me) return (
    <main className="pgf flex flex-col gap-4"><PageHead title="Class rep" back="/me/settings/study" /><div className="shim" style={{ height: 220, borderRadius: 22 }} /></main>
  );
  // Approved: the class rep dashboard instead of the application form.
  if (roles.length) return (
    <main className="pgf flex flex-col gap-6">
      <PageHead title="Class rep" back="/me/settings/study" />
      {roles.map((r) => <RepDashboard key={r.id} role={r} me={me.id} />)}
      <p className="xs mu b7 text-center">Your powers end on {untilLabel(roles[0].ends_at)}. For a new session, apply again here when it ends.</p>
    </main>
  );
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Class rep" back="/me/settings/study" />
      {pending ? (
        <div className="card flex flex-col gap-2" style={{ padding: 16 }}>
          <span className="tag y" style={{ alignSelf: "flex-start" }}>Waiting for review</span>
          <p className="sm b8">You applied to be {pending.role === "rep" ? "the class rep" : "an assistant class rep"} for {me?.deptName} {levelLabel(pending.level)} ({pending.session}).</p>
          <p className="xs mu b7">We check your proof and let you know with a notification, usually within a few days.</p>
          <button className="btn sec sm2" style={{ marginTop: 6 }} onClick={() => withdraw(pending.id)}>Withdraw my application</button>
        </div>
      ) : apps !== null && (
        <>
          {lastNo && <div className="card flat" style={{ padding: 14, borderColor: "var(--tail)" }}>
            <p className="sm b8">Your last application wasn&apos;t approved.</p>
            {lastNo.reason && <p className="xs b7" style={{ marginTop: 4 }}>Reason: {lastNo.reason}</p>}
            <p className="xs mu b7" style={{ marginTop: 4 }}>You can apply again with better proof.</p>
          </div>}
          <div className="card" style={{ padding: 16 }}>
            <p className="h3">What class reps can do</p>
            <ul className="sm b7" style={{ margin: "8px 0 0", paddingLeft: 18, lineHeight: 1.6, listStyle: "disc" }}>
              <li>Add official handouts and past questions to your class&apos;s School library, marked &ldquo;Verified by class rep&rdquo;.</li>
              <li>Hide anything in your class at once, for example when a lecturer asks.</li>
              <li>One class rep and up to two assistants per class. Powers last one session.</li>
            </ul>
          </div>
          <div className="seg">
            <button className={role === "rep" ? "on" : ""} onClick={() => setRole("rep")}>Class rep</button>
            <button className={role === "assistant" ? "on" : ""} onClick={() => setRole("assistant")}>Assistant rep</button>
          </div>
          <div>
            <p className="xs mu b8" style={{ marginBottom: 6 }}>Your class</p>
            <p className="sm b8" style={{ marginBottom: 8 }}>{me?.short ?? "No school yet"} · {me?.deptName ?? "No department yet"}
              {(!me?.school || !me?.dept) && <> · <Link href="/me/edit?pick=school" style={{ color: "var(--p)" }}>Pick them</Link></>}</p>
            <div className="flex gap-2 flex-wrap">{levelsFor(kind, level).map((l) => <button key={l} className={`chip${level === l ? " on" : ""}`} onClick={() => setLevel(l)}>{levelLabel(l)}</button>)}</div>
          </div>
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Session</p>
            <select className="inp" value={session} onChange={(e) => setSession(e.target.value)}>{recentSessions(2).map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          <div>
            <p className="xs mu b8" style={{ marginBottom: 6 }}>Proof that you&apos;re the {role === "rep" ? "class rep" : "assistant rep"}</p>
            <p className="xs mu b7" style={{ marginBottom: 8 }}>Anything works: your school ID card, an appointment letter, a screenshot of the class WhatsApp group you run. Only admins see these.</p>
            <input ref={pickRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => add(e.target.files)} />
            <div className="flex flex-col gap-2">
              {proofs.map((p, i) => (
                <div key={i} className="card flat flex items-center gap-2" style={{ padding: "8px 12px" }}>
                  <Icon name={p.type === "application/pdf" ? "book" : "image"} size={18} style={{ color: "var(--grape)" }} />
                  <span className="sm b8" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                  <span className="xs mu b7">{mb(p.blob.size)}</span>
                  <button className="fa" style={{ padding: 4 }} aria-label="Remove" onClick={() => setProofs((x) => x.filter((_, j) => j !== i))}><Icon name="close" size={18} sw={3} /></button>
                </div>
              ))}
              {proofs.length < 6 && <button className="chip" style={{ alignSelf: "flex-start", height: 40 }} onClick={() => pickRef.current?.click()}>
                <Icon name="plus" size={16} sw={3} />{proofs.length ? "Add another" : "Add proof"}</button>}
            </div>
          </div>
          <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Anything else? (optional)</p>
            <textarea className="inp" style={{ minHeight: 90 }} maxLength={1000} placeholder="e.g. I was elected in October; my HOD is Dr Bello." value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
          <button className="btn" disabled={busy || !level} onClick={send}>{busy ? "Sending..." : "Send my application"}</button>
        </>
      )}
    </main>
  );
}
