"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Kiki";
import { PageHead } from "@/components/Sheet";
import { TYPE, timeAgo, saveOffline, forgetOffline } from "@/lib/library";

type Item = { title: string; text: string; code?: string | null; courseId?: string | null; year?: string | null; type: string; by?: string | null; byName?: string | null; own: boolean; at: string };
type More = { id: string; title: string };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

// One handout or past question (blueprint p.15): make a quiz or essay from it in one tap.
export default function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = createClient();
  const router = useRouter();
  const [k, setK] = useState("h");
  const [it, setIt] = useState<Item | null>(null);
  const [missing, setMissing] = useState(false);
  const [more, setMore] = useState<More[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const kk = new URLSearchParams(location.search).get("k") === "p" ? "p" : "h";
    setK(kk);
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      let item: Item | null = null;
      if (kk === "p") {
        const { data } = await sb.from("library_items").select("title,content,year,item_type,uploader_name,uploaded_by,created_at,course_id,courses(code)").eq("id", id).maybeSingle();
        if (data) item = { title: data.title, text: data.content ?? "", year: data.year, type: data.item_type || "past_question", by: data.uploaded_by === user?.id ? "you" : data.uploader_name, byName: data.uploader_name,
          own: data.uploaded_by === user?.id, code: one(data.courses as { code: string } | { code: string }[] | null)?.code, courseId: data.course_id, at: data.created_at };
      } else {
        const { data } = await sb.from("handouts").select("title,extracted_text,created_at,course_id,courses(code)").eq("id", id).maybeSingle();
        if (data) item = { title: data.title, text: data.extracted_text ?? "", type: "handout", own: true, by: "you",
          code: one(data.courses as { code: string } | { code: string }[] | null)?.code, courseId: data.course_id, at: data.created_at };
      }
      if (!item) { setMissing(true); return; }
      setIt(item);
      saveOffline({ id, k: kk, title: item.title, text: item.text, code: item.code, at: Date.now() });
      if (item.courseId) {
        const table = kk === "p" ? "library_items" : "handouts";
        const { data: m } = await sb.from(table).select("id,title").eq("course_id", item.courseId).neq("id", id).order("created_at", { ascending: false }).limit(4);
        setMore((m ?? []) as More[]);
      }
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function del() {
    await sb.from(k === "p" ? "library_items" : "handouts").delete().eq("id", id);
    forgetOffline(id);
    router.push(k === "p" ? "/library?tab=papers" : "/library");
    router.refresh();
  }
  async function share() {
    const url = location.href;
    if (navigator.share) { try { await navigator.share({ title: it?.title, url }); } catch {} return; }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
  }

  const back = k === "p" ? "/library?tab=papers" : "/library";
  if (missing) return (
    <main className="pgf"><PageHead title="" back={back} /><p className="mu text-center" style={{ marginTop: 60 }}>This item was deleted or you don&apos;t have access to it.</p></main>
  );
  if (!it) return <main className="pgf flex flex-col gap-4"><PageHead title="" back={back} /><div className="shim" style={{ height: 60, borderRadius: 18 }} /><div className="shim" style={{ height: 320, borderRadius: 24 }} /></main>;

  const [label, tc] = TYPE[it.type] ?? TYPE.handout;
  const q = `${k === "p" ? `paper=${id}` : `handout=${id}`}${it.courseId ? `&course=${it.courseId}` : ""}`;
  const words = it.text.trim() ? it.text.trim().split(/\s+/).length : 0;
  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="" back={back} right={k === "p" ? <button className="ib" style={{ width: 40, height: 40 }} onClick={share} aria-label="Share"><Icon name="share" size={19} /></button> : undefined} />
      <div>
        <div className="flex gap-2 flex-wrap">
          <span className={`tag ${tc}`}>{k === "h" ? "My notes" : label}</span>
          {it.year && <span className="tag">{it.year}</span>}
          {it.code && <span className="tag g">{it.code}</span>}
        </div>
        <h1 className="h1" style={{ fontSize: 28, marginTop: 10 }}>{it.title}</h1>
        <div className="flex items-center gap-2" style={{ marginTop: 8 }}>
          {k === "p" && <Avatar name={it.byName || "?"} size={22} bg="var(--grape)" />}
          <p className="xs mu b8">{k === "p" ? `Shared by ${it.by || "a classmate"}, ` : "Saved "}{timeAgo(it.at)} · {words.toLocaleString()} words</p>
        </div>
        {copied && <p className="xs b8" style={{ color: "var(--p)", marginTop: 6 }}>Link copied</p>}
      </div>
      <div className="flex gap-3">
        <Link href={`/practice/generate?${q}`} className="btn"><Icon name="target" size={20} />Make a quiz</Link>
        <Link href={`/practice/essay?${q}`} className="btn grape"><Icon name="pencil" size={20} />Essay</Link>
      </div>
      <div className="card" style={{ padding: 18, borderRadius: 24 }}>
        <p className="h3" style={{ marginBottom: 8 }}>{k === "p" ? "Preview" : "Your notes"}</p>
        <p className="sm" style={{ whiteSpace: "pre-wrap", lineHeight: 1.55, wordBreak: "break-word" }}>{it.text || "No text saved for this item."}</p>
      </div>
      {more.length > 0 && (
        <div>
          <p className="h3" style={{ marginBottom: 8 }}>More for {it.code}</p>
          <div className="flex flex-col gap-2">
            {more.map((m) => (
              <Link key={m.id} href={`/library/item/${m.id}?k=${k}`} className="card flex items-center gap-3" style={{ padding: "10px 12px" }}>
                <span className="ico-t" style={{ width: 34, height: 34, borderRadius: 11, background: "color-mix(in srgb, var(--grape) 16%, var(--card))", color: "var(--grape)", boxShadow: "none" }}><Icon name="book" size={17} /></span>
                <span className="sm b8" style={{ flex: 1 }}>{m.title}</span><Icon name="chev" size={18} sw={3} className="fa" />
              </Link>
            ))}
          </div>
        </div>
      )}
      {it.own && (confirm ? (
        <div className="card flat flex flex-col gap-2" style={{ padding: 14, borderColor: "var(--tail)" }}>
          <p className="sm b8">Delete this for good?{k === "p" ? " Classmates will no longer see it." : ""}</p>
          <div className="flex gap-2"><button className="btn sec sm2" onClick={() => setConfirm(false)}>Keep it</button><button className="btn tail sm2" onClick={del}>Delete</button></div>
        </div>
      ) : (
        <button className="btn sec" style={{ color: "var(--tail)" }} onClick={() => setConfirm(true)}><Icon name="trash" size={19} />Delete</button>
      ))}
    </main>
  );
}
