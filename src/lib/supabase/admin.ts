import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Server-only connection with the service role key. Used for one job: granting XP (grant_xp), which students
// can't call from the browser. Never import this from a "use client" file; the key must stay on the server.
let admin: SupabaseClient | null = null;
export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || typeof window !== "undefined") return null;
  admin ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
