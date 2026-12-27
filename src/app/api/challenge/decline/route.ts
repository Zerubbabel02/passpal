import { NextResponse } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { broadcast } from "@/lib/push";

// "Not now" on a challenge (from the app or straight from the notification). Tells the challenger's open
// page at once, so they aren't left waiting in the lobby.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const { id } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return fail("Challenge not found.", 404);
  const { error } = await supabase.rpc("challenge_decline", { p_id: id });
  if (error) return fail("Couldn't decline that challenge.", 500);
  const { data } = await supabase.rpc("challenge_get", { p_id: id });
  if ((data as { status?: string } | null)?.status === "declined") await broadcast(`challenge:${id}`, "declined");
  return NextResponse.json({ ok: true });
}
