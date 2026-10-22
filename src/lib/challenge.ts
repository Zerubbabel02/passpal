import type { SupabaseClient } from "@supabase/supabase-js";
import { allowing, pushTo } from "@/lib/push";
import type { ChallengeQ } from "@/lib/quizgen";

// Creates a buddy challenge (server only) and rings the buddy's phone. Used by the Challenge screen
// (/api/challenge/create) and by Kiki in chat. Returns the challenge id, or a message a student can act on.
export async function sendChallenge(sb: SupabaseClient, userId: string, o: {
  opponentId: string; qtype: "objective" | "fill"; courseId: string | null; title: string; questions: ChallengeQ[]; live?: boolean;
}): Promise<{ id: string } | { error: string }> {
  const { data: id, error } = await sb.rpc("create_challenge", {
    p_opponent: o.opponentId, p_qtype: o.qtype, p_course: o.courseId, p_title: o.title, p_questions: o.questions,
  });
  if (error || !id) return { error: error?.message?.includes("buddies") ? "You can only challenge your study buddies." : "Couldn't create the challenge. Try again." };

  // A live invite is urgent and stays on screen like an incoming call (and is useless after 2 minutes); a
  // take-turns challenge is a normal notification that keeps for the 12 hours.
  if (await allowing([o.opponentId], "notify_challenges").then((x) => x.length)) {
    const { data: me } = await sb.from("profiles").select("display_name,full_name,username").eq("id", userId).maybeSingle();
    const name = me?.display_name || (me?.full_name || "").split(" ")[0] || me?.username || "A buddy";
    const n = o.questions.length, t = o.title ? ` · ${o.title}` : "";
    await pushTo([o.opponentId], o.live ? {
      kind: "invite", title: `⚡ ${name} is challenging you!`, body: `Live quiz race: ${n} questions${t}. Tap to play now.`,
      url: `/challenge/${id}?live=1`, acceptUrl: `/challenge/${id}?live=1`, challengeId: String(id), tag: `challenge-${id}`,
      actions: [{ action: "accept", title: "Accept" }, { action: "decline", title: "Decline" }],
      requireInteraction: true, vibrate: [600, 300, 600, 300, 600, 300, 600],
    } : {
      kind: "challenge", title: `${name} challenged you 🎯`, body: `${n} questions${t}. You have 12 hours to play your turn.`,
      url: `/challenge/${id}`, acceptUrl: `/challenge/${id}`, challengeId: String(id), tag: `challenge-${id}`,
      actions: [{ action: "accept", title: "Play" }, { action: "decline", title: "Decline" }],
    }, o.live ? { ttl: 120, urgency: "high" } : { ttl: 12 * 3600, urgency: "normal" });
  }
  return { id: String(id) };
}
