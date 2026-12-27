"use client";
import { useEffect, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { usePlan } from "@/components/Plan";
import { Icon } from "@/components/Icon";
import { FILES } from "@/lib/premium";
import { READ, handoutParts, type Part } from "@/lib/parts";
import type { Source } from "@/components/SourcePicker";

export const isLong = (src: Source) => !src.parts && (src.whole ?? src.text).trim().length > READ;
const join = (parts: Part[], pick: number[]) => pick.map((i) => parts[i].text.trim()).join("\n\n");
// "Week 1, Week 3" for the quiz's name and the waiting screen; "" when it's the whole handout.
export const pickedNames = (src: Source) => (src.names && src.pick && src.pick.length < src.names.length ? src.pick.map((i) => src.names![i]).join(", ") : "");

// "Which part?" for a handout too long to read in one go: its weeks or chapters (lib/parts.ts), with the ones already
// quizzed marked, so a student can work through all of it. The new ones start picked. On Free, up to about 30 pages at a time.
export default function PartPicker({ src, setSrc, accent = "var(--p)" }: { src: Source; setSrc: React.Dispatch<React.SetStateAction<Source>>; accent?: string }) {
  const sb = createClient();
  const most = usePlan() === "free" ? FILES.free.chars! : Infinity;
  const whole = src.whole ?? src.text;
  const parts = useMemo(() => handoutParts(whole), [whole]);

  useEffect(() => {
    if (src.whole || !parts.length) return;
    let gone = false;
    (async () => {
      const done = new Set<number>();
      if (src.handoutId) {
        const { data } = await sb.from("cbt_sets").select("parts").eq("handout_id", src.handoutId).not("parts", "is", null);
        for (const s of (data ?? []) as { parts: number[] }[]) s.parts.forEach((i) => done.add(i));
      }
      if (gone) return;
      const fresh = parts.map((_, i) => i).filter((i) => !done.has(i));
      const pick: number[] = [];
      let size = 0;
      for (const i of fresh.length ? fresh : parts.map((_, i) => i)) { if (size + parts[i].text.length <= most) { pick.push(i); size += parts[i].text.length; } }
      if (!pick.length) pick.push(fresh[0] ?? 0);
      setSrc((s) => (s.text === whole && !s.whole ? { ...s, whole, names: parts.map((p) => p.title), done: [...done], pick, text: join(parts, pick) } : s));
    })();
    return () => { gone = true; };
  }, [src.whole, src.handoutId, parts]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!parts.length) return null;
  const pick = src.pick ?? [], all = pick.length === parts.length;
  const set = (next: number[]) => setSrc({ ...src, pick: next, text: join(parts, next) });
  const size = pick.reduce((n, i) => n + parts[i].text.length, 0), total = parts.reduce((n, p) => n + p.text.length, 0);
  return (
    <div className="flex flex-col gap-2" role="group" aria-label="Which part?">
      <div>
        <p className="h3">Which part?</p>
        <p className="xs mu b7">This one is long, so choose what to practise. Kiki reads every part you pick.</p>
      </div>
      {parts.map((p, i) => {
        const on = pick.includes(i);
        return (
          <button key={i} type="button" className="card flat ptk" aria-pressed={on} style={{ ["--c" as string]: accent }}
            onClick={() => set(on ? pick.filter((x) => x !== i) : [...pick, i].sort((a, b) => a - b))}>
            <span className="ptk-c">{on && <Icon name="check" size={15} sw={3.6} />}</span>
            <span style={{ flex: 1, minWidth: 0 }}><span className="sm b9 ptk-t">{p.title}</span>{p.sub && <span className="xs mu b7 ptk-t">{p.sub}</span>}</span>
            {src.handoutId && (src.done?.includes(i) ? <span className="tag g">Quizzed</span> : <span className="tag y">New</span>)}
          </button>
        );
      })}
      {total <= most
        ? <button type="button" className="btn sec sm2" onClick={() => set(all ? [] : parts.map((_, i) => i))}>{all ? "Clear all" : "Use the whole handout"}</button>
        : <p className="xs mu b7">Free reads about {FILES.free.pages} pages at a time. Premium can use the whole handout in one quiz.</p>}
      {!pick.length && <p className="xs b8 text-center" style={{ color: "var(--tail)" }}>Pick at least one part.</p>}
      {size > most && <p className="xs b8" style={{ color: "var(--tail)" }}>That&apos;s more than Free reads at once. Take one part off.</p>}
    </div>
  );
}
