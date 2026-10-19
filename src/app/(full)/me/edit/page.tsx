"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrink } from "@/components/FilePick";
import { Avatar } from "@/components/Kiki";
import { Icon } from "@/components/Icon";
import { PageHead } from "@/components/Sheet";

const LEVELS = ["100", "200", "300", "400", "500", "600"];

// Edit profile (blueprint p.21): photo, names, username, department and level.
export default function EditProfile() {
  const sb = createClient();
  const router = useRouter();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [uid, setUid] = useState("");
  const [f, setF] = useState({ full_name: "", display_name: "", username: "", department: "", level: "", school: "" });
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      const { data: p } = await sb.from("profiles").select("full_name,display_name,username,department,level,school,avatar_url").eq("id", user.id).maybeSingle();
      if (p) {
        setF({ full_name: p.full_name || "", display_name: p.display_name || "", username: p.username || "", department: p.department || "", level: p.level || "", school: p.school || "" });
        setAvatar(p.avatar_url);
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
    setBusy(true); setErr("");
    const { error } = await sb.from("profiles").update({
      full_name: f.full_name.trim() || null, display_name: f.display_name.trim() || null, username,
      department: f.department.trim() || null, level: f.level || null, school: f.school.trim() || null,
    }).eq("id", uid);
    setBusy(false);
    if (error) { setErr(/duplicate|unique/i.test(error.message) ? "That username is taken. Try another." : error.message); return; }
    router.push("/me");
    router.refresh();
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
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
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>School</p><input className="inp" placeholder="e.g. ATBU Bauchi" value={f.school} onChange={set("school")} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Department</p><input className="inp" value={f.department} onChange={set("department")} /></label>
      <div><p className="xs mu b8" style={{ marginBottom: 6 }}>Level</p>
        <div className="flex gap-2 flex-wrap">{LEVELS.map((l) => <button key={l} className={`chip${f.level === l ? " on" : ""}`} onClick={() => setF({ ...f, level: l })}>{l}</button>)}</div></div>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={save}>{busy ? "Saving..." : "Save changes"}</button>
    </main>
  );
}
