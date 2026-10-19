import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { courseStats, myCourses } from "@/lib/courses";
import { lagosYmd } from "@/lib/time";
import CourseView from "./CourseView";

// Course page (blueprint p.22): readiness, where you left off, weakest topics, and this course's material.
export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getMe();
  const { data: course } = await supabase.from("courses").select("id,code,name").eq("id", id).maybeSingle();
  if (!course) notFound();

  const mine = (await myCourses(supabase, user.id)).find((c) => c.id === id);
  const [stat] = await courseStats(supabase, user.id, [{ ...course, exam_date: mine?.exam_date ?? null }]);
  const [sets, handouts, papers] = await Promise.all([
    supabase.from("cbt_sets").select("id,num_questions,question_type,created_at,cbt_attempts(id,score,total,completed_at)").eq("user_id", user.id).eq("course_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("handouts").select("id,title,created_at").eq("user_id", user.id).eq("course_id", id).order("created_at", { ascending: false }),
    supabase.from("library_items").select("id,title,year,item_type,created_at").eq("course_id", id).order("created_at", { ascending: false }).limit(30),
  ]);

  type Set = { id: string; num_questions: number; question_type: string; created_at: string; cbt_attempts: { id: string; score: number; total: number; completed_at: string | null }[] };
  const setList = (sets.data ?? []) as Set[];

  // Weakest topics: accuracy per topic across this course's quiz answers.
  const topics: { topic: string; pct: number; n: number }[] = [];
  if (setList.length) {
    const { data: qs } = await supabase.from("cbt_questions").select("id,topic_tag").in("cbt_set_id", setList.map((s) => s.id));
    const qTopic = new Map(((qs ?? []) as { id: string; topic_tag: string | null }[]).map((q) => [q.id, (q.topic_tag || "General").trim()]));
    if (qTopic.size) {
      const { data: ans } = await supabase.from("cbt_attempt_answers").select("cbt_question_id,is_correct").in("cbt_question_id", Array.from(qTopic.keys()));
      const agg: Record<string, { c: number; n: number }> = {};
      for (const a of (ans ?? []) as { cbt_question_id: string; is_correct: boolean | null }[]) {
        if (a.is_correct === null) continue;
        const t = qTopic.get(a.cbt_question_id) || "General";
        agg[t] ||= { c: 0, n: 0 };
        agg[t].n += 1;
        if (a.is_correct) agg[t].c += 1;
      }
      for (const [topic, v] of Object.entries(agg)) topics.push({ topic, pct: Math.round((v.c / v.n) * 100), n: v.n });
      topics.sort((a, b) => a.pct - b.pct);
    }
  }

  // "Pick up where you left off": a quiz made but never finished, else the latest finished one.
  const unfinished = setList.find((s) => !s.cbt_attempts?.some((a) => a.completed_at));
  const lastDone = setList.flatMap((s) => (s.cbt_attempts ?? []).filter((a) => a.completed_at).map((a) => ({ ...a, setId: s.id })))
    .sort((a, b) => (b.completed_at! > a.completed_at! ? 1 : -1))[0];
  const resume = unfinished
    ? { href: `/practice/take/${unfinished.id}`, title: "Pick up where you left off", sub: `${unfinished.num_questions}-question ${unfinished.question_type === "theory" ? "theory set" : "quiz"} waiting` }
    : lastDone ? { href: `/practice/take/${lastDone.setId}`, title: "Try your last quiz again", sub: `You scored ${lastDone.score}/${lastDone.total}` } : null;

  const daysToExam = stat.exam_date ? Math.round((new Date(stat.exam_date).getTime() - new Date(lagosYmd()).getTime()) / 86400000) : null;
  return (
    <CourseView course={course} readiness={stat.readiness} attempts={stat.attempts} enrolled={!!mine} daysToExam={daysToExam}
      resume={resume} topics={topics.slice(0, 6)} handouts={(handouts.data ?? []) as { id: string; title: string; created_at: string }[]}
      papers={(papers.data ?? []) as { id: string; title: string; year: string | null; item_type: string | null; created_at: string }[]} />
  );
}
