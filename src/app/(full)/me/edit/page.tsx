"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrink } from "@/components/FilePick";
import { Avatar } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { PageHead } from "@/components/Sheet";
import { SchoolFields, type PickedDept, type PickedSchool } from "@/components/SchoolFields";
import { ContactFields } from "@/components/Contacts";
import { EMPTY_FORM, fromForm, loadContacts, saveContacts, toForm, type ContactForm } from "@/lib/contacts";
import { levelLabel, levelsFor } from "@/lib/levels";

const BIO_MAX = 120;

// Edit profile (blueprint p.21): photo, names, username, a short bio (shown on your buddy card), school,
// department and level, and private contact
// details (shared only in accepted tutor sessions).
// /me/edit?pick=school opens the school list straight away (from the "Pick your school" card on Home);
// /me/edit#contacts jumps to the contact details.
export default function EditProfile() {
  const sb = createClient();
  const router = useRouter();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [uid, setUid] = useState("");
  const [f, setF] = useState({ full_name: "", display_name: "", username: "", level: "", bio: "" });
  const [sch, setSch] = useState<PickedSchool | null>(null);
  const [dep, setDep] = useState<PickedDept | null>(null);
  const [pickNow, setPickNow] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [ct, setCt] = useState<ContactForm>(EMPTY_FORM);
  const [ctState, setCtState] = useState<"loading" | "ready" | "failed">("loading");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      loadContacts(sb, user.id).then((c) => {
        setCt(toForm(c)); setCtState("ready");
        if (location.hash === "#contacts") setTimeout(() => document.getElementById("contacts")?.scrollIntoView({ block: "start" }), 50);
      }).catch(() => setCtState("failed"));
      const { data: p } = await sb.from("profiles").select("full_name,display_name,username,level,bio,avatar_url,schools!profiles_school_id_fkey(id,short,name,kind),departments!profiles_department_id_fkey(id,name)").eq("id", user.id).maybeSingle();
      if (p) {
        setF({ full_name: p.full_name || "", display_name: p.display_name || "", username: p.username || "", level: p.level || "", bio: p.bio || "" });
        setAvatar(p.avatar_url);
        const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
        const s = one(p.schools as PickedSchool | PickedSchool[] | null), d = one(p.departments as PickedDept | PickedDept[] | null);
        setSch(s); setDep(d);
        if (new URLSearchParams(location.search).get("pick") === "school" || !s || !d) setPickNow(true);
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Photos are shrunk to 512px, stored at avatars/<user id>/avatar.jpg, and the ?v= forces phones to show the new one.
  async function upload(file?: File) {
    if (!file || !uid) return;
    setUploading(true); setErr("");
    const blob = await shrink(file, 512);
    const path = `${uid}/avatar.jpg`;
    const { error } = await sb.storage.from("avatars").upload(path, blob, { upsert: true, contentType: "image/jpeg" });
    if (error) { setErr("Couldn't upload that photo. " + error.message); setUploading(false); return; }
    const url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl + `?v=${Date.now()}`;
    await sb.from("profiles").update({ avatar_url: url }).eq("id", uid);
    setAvatar(url); setUploading(false);
  }
  async function useKiki() {
    await sb.from("profiles").update({ avatar_url: "kiki" }).eq("id", uid);
    setAvatar("kiki");
  }

  async function save() {
    const username = f.username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) { setErr("Usernames are 3 to 20 letters, numbers or _ (no spaces)."); return; }
    if (!sch || !dep) { setErr("Pick your school and department from the lists."); return; }
    const c = ctState === "ready" ? fromForm(ct) : null;
    if (c && "error" in c) { setErr(c.error); return; }
    setBusy(true); setErr("");
    const { error } = await sb.from("profiles").update({
      full_name: f.full_name.trim() || null, display_name: f.display_name.trim() || null, username, bio: f.bio.trim().slice(0, BIO_MAX) || null,
      level: f.level || null, school_id: sch?.id ?? null, school: sch?.short ?? null, department_id: dep?.id ?? null, department: dep?.name ?? null,
    }).eq("id", uid);
    if (error) { setBusy(false); setErr(/duplicate|unique/i.test(error.message) ? "That username is taken. Try another." : error.message); return; }
    const cErr = c ? await saveContacts(sb, uid, c.ok) : "";
    setBusy(false);
    if (cErr) { setErr(cErr); return; }
    router.push("/me");
    router.refresh();
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  // A different school starts its department afresh (departments belong to a school).
  const pickSchool = (s: PickedSchool) => { if (s.id !== sch?.id) { setSch(s); setDep(null); } };
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Edit profile" back="/me" close right={<button className="b9" style={{ color: "var(--p)" }} disabled={busy} onClick={save}>Save</button>} />
      <div className="flex flex-col items-center gap-3">
        <div style={{ position: "relative", opacity: uploading ? 0.5 : 1 }}>
          <Avatar url={avatar} name={f.full_name} size={100} bg="linear-gradient(135deg, var(--grape), var(--sky))" />
          <span className="av" style={{ position: "absolute", right: 0, bottom: 2, width: 32, height: 32, background: "var(--p)", color: "var(--onp)", border: "3px solid var(--bg)" }}><Icon name="camera" size={15} sw={2.6} /></span>
        </div>
        <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <div className="flex gap-2 flex-wrap justify-center">
          <button className="chip" onClick={() => cam.current?.click()}><Icon name="camera" size={15} sw={2.6} />Take photo</button>
          <button className="chip" onClick={() => gal.current?.click()}><Icon name="image" size={15} sw={2.6} />Gallery</button>
          <button className={`chip${avatar === "kiki" ? " on" : ""}`} onClick={useKiki}><Icon name="star" size={15} sw={2.6} />Kiki avatar</button>
        </div>
        {uploading && <p className="xs mu b8">Uploading...</p>}
      </div>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Full name</p><input className="inp" autoComplete="name" value={f.full_name} onChange={set("full_name")} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>What should Kiki call you?</p><input className="inp" value={f.display_name} placeholder={f.full_name.split(" ")[0]} onChange={set("display_name")} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Username (buddies find you with this)</p>
        <div className="relative"><span className="mu b8" style={{ position: "absolute", left: 14, top: 15 }}>@</span>
          <input className="inp" style={{ paddingLeft: 32 }} autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().replace(/\s/g, "") })} /></div></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Bio (buddies see this on your card)</p>
        <textarea className="inp" rows={2} maxLength={BIO_MAX} style={{ resize: "none", lineHeight: 1.35 }} placeholder="e.g. 300L Computer Science. CS 324 is my enemy." value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value.replace(/[\r\n]+/g, " ") })} />
        <p className="xs fa b7" style={{ textAlign: "right", marginTop: 4 }}>{f.bio.length}/{BIO_MAX}</p></label>
      <SchoolFields school={sch} dept={dep} onSchool={pickSchool} onDept={setDep} openFirst={pickNow} />
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Level</p>
        <div className="flex gap-2 flex-wrap">{levelsFor(sch?.kind, f.level).map((l) => <button key={l} className={`chip${f.level === l ? " on" : ""}`} onClick={() => setF({ ...f, level: l })}>{levelLabel(l)}</button>)}</div></div>
      <div id="contacts" className="card flat" style={{ padding: 16, marginTop: 6, scrollMarginTop: 16 }}>
        {ctState === "ready" ? <ContactFields value={ct} onChange={setCt} />
          : ctState === "loading" ? <div className="shim" style={{ height: 120, borderRadius: 14 }} />
          : <><p className="h3">Contact details</p><p className="xs mu b7" style={{ marginTop: 4 }}>Couldn&apos;t load your contact details. Check your connection and open this page again. Saving now keeps them as they are.</p></>}
      </div>
      {err &&<p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={save}>{busy ? "Saving..." : "Save changes"}</button>
    </main>
  );
}
