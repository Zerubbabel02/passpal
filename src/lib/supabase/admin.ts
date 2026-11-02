import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Server-only connection with the service role key, for the jobs students can't do from the browser: granting
// XP (grant_xp), notifications, checking uploads into private storage, sharing, and the admin screen.
// Never import this from a "use client" file; the key must stay on the server.
let admin: SupabaseClient | null = null;
export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || typeof window !== "undefined") return null;
  admin ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
