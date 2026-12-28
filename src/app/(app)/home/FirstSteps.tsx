import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";

export type Steps = { courses: boolean; quiz: boolean; buddy: boolean };
export const stepsDone = (s: Steps) => [s.courses, s.quiz, s.buddy].filter(Boolean).length;

// The dark panel's part: how far along they are.
export function StepsPanel({ steps }: { steps: Steps }) {
  const n = stepsDone(steps);
  return (
    <div className="hm-fs-p">
      <p className="b8">{n} of 3 first steps done</p>
      <div className="bar" style={{ height: 12, marginTop: 8, background: "rgba(255,255,255,.18)" }}><i style={{ width: `${(n / 3) * 100}%`, background: "#FFC83D" }} /></div>
    </div>
  );
}

// Three small steps for a new student, so their first quiz is about two minutes away. The next one to do has the button.
// "Skip" is on purpose easy to miss: plain, faint words at the bottom.
export default function FirstSteps({ steps, school, course, streak, onSkip, onDone }: { steps: Steps; school: boolean; course: string | null; streak: number; onSkip: () => void; onDone: () => void }) {
  if (stepsDone(steps) === 3) return (
    <div className="card hm-fs-end">
      <button className="fa hm-fs-x" aria-label="Close" onClick={onDone}><Icon name="close" size={20} sw={3} /></button>
      <Kiki mood="cheer" size={150} />
      <h2 className="h1" style={{ fontSize: 26 }}>You&apos;re all set!</h2>
      <p className="mu b7">{streak > 1 ? `You're on a ${streak} day streak. Come back tomorrow to make it ${streak + 1}.` : streak ? "Your first flame is lit. Come back tomorrow to make it two." : "Do a quiz today to light your flame."}</p>
      <button className="btn" onClick={onDone}>Go to Home</button>
    </div>
  );
  const list = [
    { t: "Pick your courses", s: "So quizzes match your class", go: "Pick", href: school ? "/me/courses" : "/me/edit?pick=school", done: steps.courses },
    { t: "Do your first quiz", s: "5 questions, about 2 minutes", go: "Start", href: course ? `/practice/generate?n=5&topic=${encodeURIComponent(course)}` : "/practice/generate?n=5&topic=", done: steps.quiz },
    { t: "Add one study buddy", s: "You keep each other's streak alive", go: "Add", href: "/buddies", done: steps.buddy },
  ];
  const next = list.findIndex((x) => !x.done);
  return (
    <section className="hm-fs" aria-label="Your first steps">
      {list.map((x, i) => (
        <div key={x.t} className={`card hm-fs-i${x.done ? " ok" : i === next ? " go" : ""}`}>
          <span className="hm-fs-c" aria-hidden>{x.done && <Icon name="check" size={16} sw={3.6} />}</span>
          <span style={{ flex: 1, minWidth: 0 }}><span className="h3">{x.t}</span><span className="xs mu b7">{x.done ? "Done" : x.s}</span></span>
          {i === next && <Link href={x.href} className="btn sm2">{x.go}</Link>}
        </div>
      ))}
      <button className="hm-fs-skip" onClick={onSkip}>Skip</button>
    </section>
  );
}
