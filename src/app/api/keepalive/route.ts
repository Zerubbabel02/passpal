import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Free Supabase projects pause after about a week with no use. Vercel Cron calls this every 3 days
// (see vercel.json) to make one tiny database request and keep the project awake.
export async function GET() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { error } = await sb.from("courses").select("id", { head: true, count: "exact" }).limit(1);
  return NextResponse.json({ ok: !error, at: new Date().toISOString() });
}
