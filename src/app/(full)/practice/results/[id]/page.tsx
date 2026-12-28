import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { liveStreak } from "@/lib/time";
import { quizXp } from "@/lib/rules";
import { adminClient } from "@/lib/supabase/admin";
import { Kiki } from "@/components/Kiki";
import { Flame } from "@/components/Icon";
import Confetti from "@/components/Confetti";
import NewBadges from "@/components/NewBadges";
import Review from "./Review";

type Ans = { selected_answer: string | null; is_correct: boolean | null; cbt_questions: { question_text: string; options: unknown; correct_answer: string | null; explanation: string | null; topic_tag: string | null; order_index: number } | null };

// Quiz complete (blueprint p.17): celebration, three numbers, streak card, topics to revisit.
export default async function Results({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, profile } = await getMe();
  const { data: a } = await supabase.from("cbt_attempts").select("id,score,total,cbt_set_id,completed_at,started_at,cbt_sets(question_type,course_id)").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!a) notFound();
  const set = (Array.isArray(a.cbt_sets) ? a.cbt_sets[0] : a.cbt_sets) as { question_type: string; course_id: string | null } | null;
  const theory = set?.question_type === "theory";

  const [{ data: ans }, { data: prev }, paid] = await Promise.all([
    supabase.from("cbt_attempt_answers").select("selected_answer,is_correct,cbt_questions(question_text,options,correct_answer,explanation,topic_tag,order_index)").eq("attempt_id", id),
    supabase.from("cbt_attempts").select("score,total").eq("user_id", user.id).eq("cbt_set_id", a.cbt_set_id).lt("started_at", a.started_at).not("completed_at", "is", null).order("started_at", { ascending: false }),
    adminClient()?.from("xp_claims").select("xp").eq("user_id", user.id).eq("key", `quiz:${id}`).maybeSingle(),
  ]);
  const rows = ((ans ?? []) as unknown as Ans[]).filter((r) => r.cbt_questions).sort((x, y) => x.cbt_questions!.order_index - y.cbt_questions!.order_index);

  const score = a.score ?? 0, total = a.total ?? 0;
  const pct = total ? Math.round((score / total) * 100) : 0;
  const good = theory || pct >= 70;
  // The XP that was really added, not a guess: a repeat pays less, and there's a limit per quiz and per day.
  const best = prev?.length ? Math.max(...prev.map((x) => x.score ?? 0)) : null;
  const full = quizXp(score, best), xp = (paid?.data?.xp as number | null | undefined) ?? Math.min(150, full);
  const xpNote = xp < Math.min(150, full) ? "You've reached today's XP limit. It starts again at midnight." : full > 150 ? "One quiz can earn up to 150 XP."
    : best !== null ? "You've done this quiz before, so XP is for new right answers." : "";
  const last = prev?.[0];
  const lastPct = last?.total ? Math.round((last.score / last.total) * 100) : null;
  const delta = lastPct === null ? null : pct - lastPct;
  const streak = liveStreak(profile.streak_count, profile.last_practiced_date);

  // Topics with wrong answers, worst first.
  const t: Record<string, { wrong: number; n: number }> = {};
  for (const r of rows) {
    const tag = (r.cbt_questions!.topic_tag || "General").trim();
    t[tag] ||= { wrong: 0, n: 0 };
    t[tag].n += 1;
    if (r.is_correct === false) t[tag].wrong += 1;
  }
  const revisit = Object.entries(t).filter(([, v]) => v.wrong > 0).sort((x, y) => y[1].wrong / y[1].n - x[1].wrong / x[1].n).slice(0, 4);

  const headline = theory ? "Theory practice done!" : pct === 100 ? "Perfect score!" : good ? "Quiz complete!" : "Good effort!";
  const sub = theory ? "Compare your answers with the marking guides below." : delta !== null && delta > 0 ? `You beat your last score by ${delta}%` :
    good ? "Kiki is proud of you." : "Every mistake now is one you won't make in the exam.";

  return (
    <main className="pgf flex flex-col gap-4" style={{ position: "relative", overflow: "hidden" }}>
      {good && <Confetti />}
      <NewBadges />
      <div className="flex flex-col items-center text-center" style={{ position: "relative", marginTop: 8 }}>
        <Kiki mood={good ? "celebrate" : "happy"} cap={good} size={190} className="pop" />
        <h1 className="h1" style={{ fontSize: 32, marginTop: 4 }}>{headline}</h1>
        <p className="mu b8 sm" style={{ marginTop: 4 }}>{sub}</p>
      </div>
      {!theory && (
        <div className="grid grid-cols-3 gap-3" style={{ position: "relative" }}>
          {[["Score", `${score}/${total}`, "var(--gold)", "var(--gold-t)"], ["Accuracy", `${pct}%`, "var(--ok)", "var(--ok)"], ["XP earned", `+${xp}`, "var(--sky)", "var(--sky)"]].map(([l, v, b, c]) => (
            <div key={l} className="card text-center pop" style={{ padding: "10px 4px", borderColor: b }}>
              <p className="xs b9" style={{ color: c }}>{l}</p>
              <p className="f" style={{ fontSize: 26, fontWeight: 700 }}>{v}</p>
            </div>
          ))}
        </div>
      )}
      {!theory && xpNote && <p className="xs mu b7 text-center" style={{ marginTop: -6, position: "relative" }}>{xpNote}</p>}
      <div className="card flex items-center gap-3" style={{ padding: "12px 14px", position: "relative", borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 16%, var(--card))" }}>
        <Flame size={34} />
        <div>
          <p className="h3">{streak} day streak</p>
          <p className="xs b8 mu">Your best is {Math.max(profile.streak_best ?? 0, streak)}. Come back tomorrow!</p>
        </div>
      </div>
      {revisit.length > 0 && (
        <div style={{ position: "relative" }}>
          <p className="h3" style={{ marginBottom: 8 }}>Revisit these</p>
          <div className="flex flex-col gap-2">
            {revisit.map(([tag, v]) => (
              <div key={tag} className="card" style={{ padding: "10px 14px", borderBottomWidth: 3 }}>
                <div className="flex items-center justify-between"><p className="sm b8">{tag}</p><span className="tag y">{v.wrong} of {v.n} missed</span></div>
                <div className="bar thin gd" style={{ marginTop: 8 }}><i style={{ width: `${Math.round(((v.n - v.wrong) / v.n) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
      <Review rows={rows.map((r) => ({ ...r.cbt_questions!, selected: r.selected_answer, ok: r.is_correct }))} theory={theory} />
      <div className="flex flex-col gap-1" style={{ position: "relative", marginTop: 4 }}>
        <Link href={`/practice/take/${a.cbt_set_id}`} className="btn sec">Try this quiz again</Link>
        <Link href="/home" className="btn" style={{ marginTop: 8 }}>Continue</Link>
      </div>
    </main>
  );
}
