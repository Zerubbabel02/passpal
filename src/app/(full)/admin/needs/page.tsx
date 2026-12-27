import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { adminClient } from "@/lib/supabase/admin";
import { needs } from "@/lib/needs";
import NeedsView from "./NeedsView";

// "Needs you": everything waiting for the admin, most urgent first. Admins only; everyone else gets "not found".
export default async function NeedsPage() {
  const { supabase } = await getMe();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  const db = isAdmin ? adminClient() : null;
  if (!db) notFound();
  return <NeedsView list={await needs(db)} now={Date.now()} />;
}
