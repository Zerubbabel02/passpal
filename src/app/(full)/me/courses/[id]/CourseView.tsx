"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { Ring } from "@/components/Ring";
import { TYPE } from "@/lib/library";

type Props = {
  course: { id: string; code: string; name: string }; readiness: number; attempts: number; enrolled: boolean; daysToExam: number | null;
  resume: { href: string; title: string; sub: string } | null; topics: { topic: string; pct: number; n: number }[];
  handouts: { id: string; title: string; created_at: string }[]; papers: { id: string; title: string; year: string | null; item_type: string | null }[];
};

export default function CourseView(p: Props) {
  const [tab, setTab] = useState<"over" | "hand" | "past">("over");
  const barCls = (pct: number) => (pct < 50 ? "rd" : pct < 75 ? "gd" : "");
  return (
    <main style={{ minHeight: "100dvh", paddingBottom: 110 }}>
      <div style={{ background: "linear-gradient(140deg, var(--sky), color-mix(in srgb, var(--sky) 50%, var(--grape)))", color: "#fff", padding: "calc(env(safe-area-inset-top,0px) + 14px) 20px 22px", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", right: -50, top: -50, width: 190, height: 190, borderRadius: "50%", background: "rgba(255,255,255,.1)" }} />
        <Link href="/me/courses" className="ib" style={{ width: 40, height: 40, background: "rgba(255,255,255,.2)", borderColor: "rgba(255,255,255,.35)", color: "#fff" }} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></Link>
        <div className="flex items-center justify-between gap-3" style={{ marginTop: 14, position: "relative" }}>
          <div style={{ minWidth: 0 }}>
            <p className="xs b9" style={{ opacity: 0.85 }}>{p.course.code}</p>
            <h1 className="h1" style={{ fontSize: 26, color: "#fff" }}>{p.course.name}</h1>
            {p.daysToExam !== null && p.daysToExam >= 0 && (
              <span className="tag" style={{ marginTop: 8, background: "rgba(255,255,255,.22)", color: "#fff" }}>
                <Icon name="calendar" size={12} sw={2.6} />{p.daysToExam === 0 ? "Exam today" : `Exam in ${p.daysToExam} day${p.daysToExam === 1 ? "" : "s"}`}
              </span>
            )}
          </div>
          <Ring pct={p.readiness} size={88} stroke={10} color="#fff" track="rgba(255,255,255,.28)">
            <p className="f" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{p.attempts ? `${p.readiness}%` : "–"}</p>
            <p style={{ fontSize: 10, fontWeight: 800, opacity: 0.85 }}>ready</p>
          </Ring>
        </div>
      </div>

      <div style={{ padding: "16px 20px 0" }} className="flex flex-col gap-4">
        <div className="seg">
          <button className={tab === "over" ? "on" : ""} onClick={() => setTab("over")}>Overview</button>
          <button className={tab === "hand" ? "on" : ""} onClick={() => setTab("hand")}>Handouts</button>
          <button className={tab === "past" ? "on" : ""} onClick={() => setTab("past")}>Past Qs</button>
        </div>

        {tab === "over" && (
          <>
            {p.resume ? (
              <Link href={p.resume.href} className="card flex items-center gap-3" style={{ padding: "10px 14px", background: "var(--pt)", borderColor: "var(--p)" }}>
                <Kiki mood="happy" size={56} />
                <div style={{ flex: 1 }}><p className="h3" style={{ fontSize: 15.5 }}>{p.resume.title}</p><p className="xs mu b8">{p.resume.sub}</p></div>
                <Icon name="chev" size={18} sw={3} style={{ color: "var(--p)" }} />
              </Link>
            ) : (
              <div className="card flex items-center gap-3" style={{ padding: "10px 14px" }}>
                <Kiki mood="remind" size={56} />
                <p className="sm b8" style={{ flex: 1 }}>No quizzes for {p.course.code} yet. Add a handout, then make your first quiz.</p>
              </div>
            )}
            <div>
              <h2 className="h2" style={{ marginBottom: 10 }}>Topics to work on</h2>
              {p.topics.length === 0 ? (
                <p className="mu sm">Your weakest topics show up here after a quiz or two.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {p.topics.map((t) => (
                    <div key={t.topic} className="card" style={{ padding: "10px 14px", borderBottomWidth: 3 }}>
                      <div className="flex justify-between"><p className="sm b8">{t.topic}</p><p className="sm b9">{t.pct}%</p></div>
                      <div className={`bar thin ${barCls(t.pct)}`} style={{ marginTop: 6 }}><i style={{ width: `${Math.max(4, t.pct)}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {!p.enrolled && <p className="xs mu">This course isn&apos;t in your list. Add it from My courses to track it on Home.</p>}
          </>
        )}

        {tab === "hand" && (
          <div className="flex flex-col gap-2">
            {p.handouts.map((h) => (
              <Link key={h.id} href={`/library/item/${h.id}?k=h`} className="card flex items-center gap-3" style={{ padding: "12px 14px" }}>
                <Icon name="book" size={20} style={{ color: "var(--grape)" }} /><span className="sm b8" style={{ flex: 1 }}>{h.title}</span><Icon name="chev" size={18} sw={3} className="fa" />
              </Link>
            ))}
            {!p.handouts.length && <p className="mu sm">No handouts for this course yet.</p>}
            <Link href={`/library/new?kind=handout&course=${p.course.id}`} className="btn sec sm2"><Icon name="plus" size={17} sw={3} />Add a handout</Link>
          </div>
        )}

        {tab === "past" && (
          <div className="flex flex-col gap-2">
            {p.papers.map((x) => (
              <Link key={x.id} href={`/library/item/${x.id}?k=p`} className="card flex items-center gap-3" style={{ padding: "12px 14px" }}>
                <Icon name="book" size={20} style={{ color: "var(--sky)" }} />
                <span className="sm b8" style={{ flex: 1 }}>{x.title}</span>
                <span className={`tag ${(TYPE[x.item_type || "past_question"] ?? TYPE.past_question)[1]}`}>{x.year || (TYPE[x.item_type || "past_question"] ?? TYPE.past_question)[0]}</span>
              </Link>
            ))}
            {!p.papers.length && <p className="mu sm">Nobody has shared past questions for {p.course.code} yet.</p>}
            <Link href={`/library/new?kind=paper&course=${p.course.id}`} className="btn sec sm2"><Icon name="upload" size={17} />Share a past question</Link>
          </div>
        )}
      </div>

      <div className="flex gap-3" style={{ position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 0, width: "100%", maxWidth: 480, padding: "12px 20px calc(env(safe-area-inset-bottom,0px) + 14px)", background: "linear-gradient(transparent, var(--bg) 30%)" }}>
        <Link href={`/practice/generate?course=${p.course.id}`} className="btn">Practice</Link>
        <Link href={`/kiki?course=${p.course.id}`} className="btn grape">Ask Kiki</Link>
      </div>
    </main>
  );
}
