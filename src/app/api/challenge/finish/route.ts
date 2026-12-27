import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { recordPractice } from "@/lib/practice";
import { allowing, pushTo } from "@/lib/push";

type State = {
  me: { done: boolean; score: number | null }; them: { id: string; name: string; score: number | null }; n: number; status: string;
  winner: string | null; course_id?: string | null;
};

// Ends this student's turn in a challenge. Playing counts as practice (streak + XP: 4 per right answer + 10,
// once per challenge, on that course's board); the database adds +20 for the winner once both have played.
// Also used when the other player declined or time ran out mid-game: the turn played so far still counts.
// If this turn decided the winner, the other player gets the result on their phone.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { id, day, seconds } = await request.json().catch(() => ({}));
  if (typeof id !== "string") return fail("Challenge not found.", 404);
  const before = await supabase.rpc("challenge_get", { p_id: id });
  if (before.error) return fail("Challenge not found.", 404);
  if ((before.data as State).me.done) return NextResponse.json(before.data);

  const after = await supabase.rpc("challenge_finish", { p_id: id });
  if (after.error) return fail("Couldn't finish the challenge. Try again.", 500);
  const s = after.data as State;
  if (!s.me.done) return NextResponse.json(s);
  await recordPractice(user.id, {
    key: `challenge:${id}`, xp: (s.me.score ?? 0) * 4 + 10, seconds: Number(seconds) || 0, day, kind: "challenge",
    text: `played a challenge with ${s.them.name} (${s.me.score}/${s.n})`, courseId: s.course_id ?? null, withUser: s.them.id,
  });
  // Read it again so the reply includes the XP that was actually paid ("earned").
  const final = ((await supabase.rpc("challenge_get", { p_id: id })).data ?? s) as State;

  if ((before.data as State).status === "open" && final.status === "done" && (await allowing([final.them.id], "notify_challenges")).length) {
    const { data: me } = await supabase.from("profiles").select("display_name,full_name,username").eq("id", user.id).maybeSingle();
    const name = me?.display_name || (me?.full_name || "").split(" ")[0] || me?.username || "Your buddy";
    const mine = final.me.score ?? 0, theirs = final.them.score ?? 0;
    const body = final.winner === final.them.id ? `You won ${theirs}–${mine}! 🏆 Tap to see the answers.`
      : final.winner === user.id ? `${name} won ${mine}–${theirs}. Fancy a rematch?`
      : `It's a draw, ${theirs}–${mine}. Fancy a rematch?`;
    await pushTo([final.them.id], {
      kind: "result", title: `${name} finished your challenge`, body, url: `/challenge/${id}`, tag: `challenge-${id}`, challengeId: id,
    }, { ttl: 24 * 3600 });
  }
  return NextResponse.json(final);
}
