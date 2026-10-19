import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { KikiFace } from "@/components/Kiki";
import { Ring } from "@/components/Ring";
import { PageHead } from "@/components/Sheet";
import Confetti from "@/components/Confetti";
import EssayReview from "./EssayReview";

type Point = { point: string; awarded: number; max: number };

// Essay practice, step 3 (blueprint p.18): marks ring, Kiki's feedback and a bar per marking-guide point.
export default async function EssayResult({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getMe();
  const { data: s } = await supabase.from("essay_submissions")
    .select("answer_text,marks_awarded,feedback,breakdown,essay_questions(question_text,max_marks,marking_guide,course_id,handout_id)")
    .eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!s) notFound();
  const q = (Array.isArray(s.essay_questions) ? s.essay_questions[0] : s.essay_questions) as
    { question_text: string; max_marks: number; marking_guide: string | null; course_id: string | null; handout_id: string | null } | null;
  const max = q?.max_marks || 10;
  const marks = s.marks_awarded ?? 0;
  const pct = Math.round((marks / max) * 100);
  const points = (Array.isArray(s.breakdown) ? s.breakdown : []) as Point[];
  const bar = (p: Point) => { const r = p.max ? p.awarded / p.max : 0; return r >= 0.99 ? "" : r >= 0.5 ? "gd" : "rd"; };
  const again = q?.handout_id ? `/practice/essay?handout=${q.handout_id}` : q?.course_id ? `/practice/essay?course=${q.course_id}` : "/practice/essay";

  return (
    <main className="pgf flex flex-col gap-4" style={{ position: "relative", overflow: "hidden" }}>
      {pct >= 70 && <Confetti />}
      <PageHead title="Your marks" back="/home" close />
      <div className="flex justify-center" style={{ position: "relative" }}>
        <Ring pct={pct} size={150} stroke={16} color="var(--grape)">
          <p className="f" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1 }}>{marks}<span style={{ fontSize: 20 }} className="mu">/{max}</span></p>
          <p className="xs mu b8">marks</p>
        </Ring>
      </div>
      {s.feedback && (
        <div className="flex gap-2" style={{ alignItems: "flex-start", position: "relative" }}>
          <KikiFace size={38} />
          <div className="card" style={{ padding: "12px 14px", borderRadius: "4px 18px 18px 18px", flex: 1 }}><p className="sm" style={{ lineHeight: 1.5 }}>{s.feedback}</p></div>
        </div>
      )}
      <div className="flex flex-col gap-2" style={{ position: "relative" }}>
        {points.map((p, i) => (
          <div key={i} className="card" style={{ padding: "10px 14px", borderBottomWidth: 3 }}>
            <div className="flex justify-between gap-3"><p className="sm b8">{p.point}</p><p className="sm b9" style={{ color: "var(--grape)", whiteSpace: "nowrap" }}>{p.awarded}/{p.max}</p></div>
            <div className={`bar thin ${bar(p)}`} style={{ marginTop: 8 }}><i style={{ width: `${p.max ? Math.max(3, (p.awarded / p.max) * 100) : 0}%` }} /></div>
          </div>
        ))}
      </div>
      <EssayReview question={q?.question_text ?? ""} answer={s.answer_text ?? ""} guide={q?.marking_guide ?? ""} />
      <div className="flex gap-3" style={{ position: "relative", marginTop: 4 }}>
        <Link href="/home" className="btn sec">Done</Link>
        <Link href={again} className="btn grape">Try another</Link>
      </div>
    </main>
  );
}
