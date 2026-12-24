import { notFound } from "next/navigation";
import { firstName, getMe } from "@/lib/me";
import { payMode, paymentsOpen } from "@/lib/plan";
import { graceEnds } from "@/lib/premium";
import PremiumView, { type Paid } from "./PremiumView";

// Go Premium. While PAYMENTS_ON is off, only PAYMENTS_TESTERS can open it; everyone else gets "not found".
export default async function PremiumPage() {
  const { supabase, user, profile } = await getMe();
  if (!paymentsOpen(user.id)) notFound();
  const mode = payMode();
  const [{ data: prem }, { data: paid }] = await Promise.all([
    supabase.from("premium").select("until").eq("user_id", user.id).eq("mode", mode).maybeSingle(),
    supabase.from("payments").select("reference,pass,amount,channel,paid_at,premium_until")
      .eq("user_id", user.id).eq("mode", mode).eq("status", "paid").order("paid_at", { ascending: false }).limit(50),
  ]);
  const until = prem && Date.parse(graceEnds(prem.until)) > Date.now() ? (prem.until as string) : null;
  return <PremiumView now={Date.now()} name={firstName(profile)} until={until} paid={(paid ?? []) as Paid[]} test={mode === "test"} />;
}
