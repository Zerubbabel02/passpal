"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHead, BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Kiki";
import StudyClock from "@/components/StudyClock";
import SetReader, { SET_PLACE, type SetPart } from "@/components/SetReader";
import { lastPage } from "@/components/Reader";
import { removeOffline } from "@/lib/offline";
import { TYPE } from "@/lib/library";

type Part = SetPart & { pages: number | null };
type Info = { title: string; user_id: string; item_type: string; code: string | null; course_id: string | null };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

// A handout set: one card in the library, its parts inside. Parts can be opened alone, renamed, moved or taken out.
export default function HandoutSet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [me, setMe] = useState("");
  const [missing, setMissing] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"" | "share" | "delete" | "add">("");
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [loose, setLoose] = useState<{ id: string; title: string }[]>([]);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data: { user } } = await sb.auth.getUser();
    setMe(user?.id ?? "");
    const [{ data: s }, { data: p }] = await Promise.all([
      sb.from("handout_sets").select("title,user_id,item_type,course_id,courses(code)").eq("id", id).maybeSingle(),
      sb.from("handouts").select("id,title,file_id,part_no,created_at,files(mime,pages)").eq("set_id", id).order("part_no").order("created_at"),
    ]);
    if (!s) { setMissing(true); return; }
    setInfo({ title: s.title, user_id: s.user_id, item_type: s.item_type, course_id: s.course_id, code: one(s.courses as { code: string } | { code: string }[] | null)?.code ?? null });
    setParts(((p ?? []) as { id: string; title: string; file_id: string | null; files: unknown }[]).map((x) => {
      const f = one(x.files as { mime: string; pages: number | null } | { mime: string; pages: number | null }[] | null);
      return { id: x.id, title: x.title, file_id: x.file_id, mime: f?.mime ?? null, pages: f?.pages ?? null };
    }));
    try { setPlace(localStorage.getItem(SET_PLACE(id))); } catch {}
  }
  useEffect(() => { load().catch(() => setMsg("Couldn't load this. Check your connection and try again.")); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const own = !!info && info.user_id === me;
  const at = Math.max(0, parts.findIndex((p) => p.id === place));
  const page = parts[at] ? lastPage(`h:${parts[at].id}`) : 1;
  const totalPages = parts.reduce((n, p) => n + (p.pages ?? 0), 0);

  async function move(i: number, by: number) {
    const n = [...parts], j = i + by;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    setParts(n);
    await Promise.all(n.map((p, k) => sb.from("handouts").update({ part_no: k + 1 }).eq("id", p.id)));
  }
  async function takeOut(p: Part) {
    await sb.from("handouts").update({ set_id: null, part_no: null }).eq("id", p.id);
    setParts((l) => l.filter((x) => x.id !== p.id));
    setMsg(`"${p.title}" is now a separate item in your library.`);
  }
  async function rename() {
    if (!renaming?.title.trim()) return;
    await sb.from("handouts").update({ title: renaming.title.trim() }).eq("id", renaming.id);
    setParts((l) => l.map((x) => (x.id === renaming.id ? { ...x, title: renaming.title.trim() } : x)));
    setRenaming(null);
  }
  async function openAdd() {
    setSheet("add");
    const { data } = await sb.from("handouts").select("id,title").eq("user_id", me).is("set_id", null).order("created_at", { ascending: false }).limit(50);
    setLoose((data ?? []) as { id: string; title: string }[]);
  }
  async function addExisting(hid: string) {
    await sb.from("handouts").update({ set_id: id, part_no: parts.length + 1 }).eq("id", hid);
    setSheet("");
    load();
  }
  async function ungroup() {
    await sb.from("handouts").update({ set_id: null, part_no: null }).eq("set_id", id);
    await sb.from("handout_sets").delete().eq("id", id);
    router.push("/library"); router.refresh();
  }
  async function deleteAll() {
    const { error } = await sb.from("handouts").delete().eq("set_id", id).eq("user_id", me);
    if (error) { setMsg("Couldn't delete it. Check your connection and try again."); setSheet(""); return; }
    await Promise.all(parts.map((p) => removeOffline("h", p.id)));
    await sb.from("handout_sets").delete().eq("id", id);
    router.push("/library"); router.refresh();
  }

  if (missing) return <main className="pgf"><PageHead title="" back="/library" /><p className="mu text-center" style={{ marginTop: 60 }}>This handout was deleted, or it isn&apos;t shared with you.</p></main>;
  if (!info) return <main className="pgf flex flex-col gap-4"><PageHead title="" back="/library" /><div className="shim" style={{ height: 240, borderRadius: 24 }} /></main>;
  const [label, tc] = TYPE[info.item_type] ?? TYPE.handout;
  const quiz = `set=${id}${info.course_id ? `&course=${info.course_id}` : ""}`;

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="" back="/library" right={own ? <button className="chip" onClick={() => setSheet("share")}><Icon name="share" size={16} sw={2.6} />Share</button> : undefined} />
      {reading !== null && (
        <>
          <StudyClock source="read" />
          <SetReader setId={id} title={info.title} parts={parts} start={reading} onClose={() => { setReading(null); try { setPlace(localStorage.getItem(SET_PLACE(id))); } catch {} }} />
        </>
      )}
      <div>
        <div className="flex gap-2 flex-wrap"><span className={`tag ${tc}`}>{label}</span>{info.code && <span className="tag g">{info.code}</span>}</div>
        <h1 className="h1" style={{ fontSize: 27, marginTop: 10 }}>{info.title}</h1>
        <p className="xs mu b8" style={{ marginTop: 6 }}>{parts.length} {parts.length === 1 ? "part" : "parts"}{totalPages ? ` · ${totalPages} ${totalPages === 1 ? "page" : "pages"}` : ""}</p>
      </div>
      {parts.length > 0 && (
        <button className="btn" onClick={() => setReading(at)}><Icon name="book" size={20} />{place ? `Continue reading · Part ${at + 1}${page > 1 ? `, page ${page}` : ""}` : "Start reading"}</button>
      )}
      {parts.length > 0 && <Link href={`/practice/generate?${quiz}`} className="btn grape"><Icon name="target" size={20} />Make a quiz</Link>}
      {msg && <p className="xs b8" style={{ color: "var(--p)" }}>{msg}</p>}
      <div className="flex flex-col gap-2">
        {parts.map((p, i) => (
          <div key={p.id} className="card flat" style={{ padding: "10px 12px", borderColor: place && i === at ? "var(--p)" : undefined }}>
            <button className="w-full" style={{ textAlign: "left" }} onClick={() => setReading(i)}>
              <span className="xs mu b8" style={{ display: "block" }}>Part {i + 1}{p.pages ? ` · ${p.pages} ${p.pages === 1 ? "page" : "pages"}` : ""}</span>
              <span className="sm b9">{p.title}</span>
            </button>
            <div className="flex items-center gap-3 flex-wrap" style={{ marginTop: 6 }}>
              <Link href={`/library/item/${p.id}?k=h`} className="xs b8" style={{ color: "var(--p)" }}>Open alone</Link>
              {own && (
                <>
                  <button className="xs b8 mu" onClick={() => setRenaming({ id: p.id, title: p.title })}>Rename</button>
                  <button className="xs b8 mu" onClick={() => takeOut(p)}>Take out of set</button>
                  <span style={{ flex: 1 }} />
                  <button className="ib" style={{ width: 32, height: 32 }} aria-label={`Move ${p.title} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevu" size={14} sw={3} /></button>
                  <button className="ib" style={{ width: 32, height: 32 }} aria-label={`Move ${p.title} down`} disabled={i === parts.length - 1} onClick={() => move(i, 1)}><Icon name="chevd" size={14} sw={3} /></button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {own && (
        <div className="flex gap-2 flex-wrap">
          <Link href={`/library/bulk?set=${id}`} className="chip"><Icon name="upload" size={15} sw={2.6} />Add new files</Link>
          <button className="chip" onClick={openAdd}><Icon name="plus" size={15} sw={3} />Add from My library</button>
          <button className="chip" style={{ color: "var(--tail)" }} onClick={() => setSheet("delete")}>Delete</button>
        </div>
      )}

      <BottomSheet open={!!renaming} onClose={() => setRenaming(null)}>
        <p className="h2">Rename this part</p>
        <input className="inp" style={{ marginTop: 12 }} maxLength={120} value={renaming?.title ?? ""} onChange={(e) => renaming && setRenaming({ ...renaming, title: e.target.value })} />
        <button className="btn" style={{ marginTop: 12 }} onClick={rename}>Save</button>
      </BottomSheet>
      <BottomSheet open={sheet === "add"} onClose={() => setSheet("")}>
        <p className="h2">Add from My library</p>
        <div className="flex flex-col gap-2" style={{ marginTop: 12 }}>
          {loose.length === 0 && <p className="sm mu b7">You have no other items to add.</p>}
          {loose.map((x) => <button key={x.id} className="card flat sm b8" style={{ padding: "10px 12px", textAlign: "left" }} onClick={() => addExisting(x.id)}>{x.title}</button>)}
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === "delete"} onClose={() => setSheet("")}>
        <p className="h2">Delete &ldquo;{info.title}&rdquo;?</p>
        <button className="btn sec" style={{ marginTop: 14 }} onClick={ungroup}>Ungroup and keep the files</button>
        <button className="btn" style={{ marginTop: 10, background: "var(--tail)" }} onClick={deleteAll}>Delete the set and its files</button>
      </BottomSheet>
      <ShareSet open={sheet === "share"} setId={id} title={info.title} partIds={parts.map((p) => p.id)} onClose={() => setSheet("")} />
    </main>
  );
}

function ShareSet({ open, setId, title, partIds, onClose }: { open: boolean; setId: string; title: string; partIds: string[]; onClose: () => void }) {
  const sb = createClient();
  const [buddies, setBuddies] = useState<{ id: string; name: string; avatar: string | null }[] | null>(null);
  const [already, setAlready] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!open) return;
    setMsg(""); setSel(new Set());
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const [{ data: fr }, { data: sh }] = await Promise.all([
        sb.from("friendships").select("requester,addressee").eq("status", "accepted").or(`requester.eq.${user.id},addressee.eq.${user.id}`),
        sb.from("handout_shares").select("to_user").in("handout_id", partIds),
      ]);
      const ids = (fr ?? []).map((f) => (f.requester === user.id ? f.addressee : f.requester));
      const { data: ps } = ids.length ? await sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids) : { data: [] };
      setBuddies((ps ?? []).map((p) => ({ id: p.id, name: p.display_name || (p.full_name || "").split(" ")[0] || "Buddy", avatar: p.avatar_url })).sort((a, b) => a.name.localeCompare(b.name)));
      setAlready(new Set((sh ?? []).map((s) => s.to_user as string)));
    })();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    setBusy(true); setMsg("");
    const r = await fetch("/api/library/share-set", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ setId, to: [...sel] }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setMsg(j.error || "Couldn't share it. Check your connection and try again."); return; }
    setAlready((s) => new Set([...s, ...sel]));
    setSel(new Set());
    setMsg(`Shared with ${j.shared} ${j.shared === 1 ? "buddy" : "buddies"}. They'll get a notification.`);
  }
  async function stop(to: string) {
    await sb.from("handout_shares").delete().in("handout_id", partIds).eq("to_user", to);
    setAlready((s) => { const n = new Set(s); n.delete(to); return n; });
  }
  return (
    <BottomSheet open={open} onClose={onClose} style={{ maxHeight: "min(88dvh, 700px)" }}>
      <p className="h2">Share with buddies</p>
      <p className="sm mu b7" style={{ margin: "6px 0 12px" }}>All parts of &ldquo;{title}&rdquo; go to the buddies you pick. Nobody else can see them.</p>
      {buddies === null && <div className="shim" style={{ height: 120, borderRadius: 16 }} />}
      {buddies?.length === 0 && <p className="sm mu b7" style={{ padding: "8px 0 14px" }}>Add study buddies first (Profile, then Study buddies), then you can share with them.</p>}
      <div className="flex flex-col">
        {buddies?.map((b) => {
          const on = sel.has(b.id);
          return (
            <div key={b.id} className="pick-row" style={{ minHeight: 56 }}>
              <Avatar url={b.avatar} name={b.name} size={36} />
              <span className="b8 fx" style={{ flex: 1 }}>{b.name}</span>
              {already.has(b.id) ? <button className="chip" style={{ height: 32 }} onClick={() => stop(b.id)}>Shared · Stop</button>
                : <button className={`chip${on ? " on" : ""}`} style={{ height: 32 }} aria-pressed={on} onClick={() => setSel((s) => { const n = new Set(s); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n; })}>{on ? "Selected" : "Pick"}</button>}
            </div>
          );
        })}
      </div>
      {msg && <p className="xs b8" style={{ color: "var(--p)", marginTop: 10 }}>{msg}</p>}
      <button className="btn" style={{ marginTop: 16 }} disabled={busy || !sel.size} onClick={send}>{busy ? "Sharing..." : `Share${sel.size ? ` with ${sel.size}` : ""}`}</button>
    </BottomSheet>
  );
}
