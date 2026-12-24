import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { canPay, paystackLive } from "@/lib/plan";
import PremiumView, { type Paid } from "./PremiumView";

// Go Premium (number 4, stage 1). Until PAYMENTS_ON=1 (stage 5) only admins can open it, in Paystack test mode;
// everyone else gets "not found", so students see nothing new.
export default async function PremiumPage() {
  const { supabase, user } = await getMe();
  if (!(await canPay(supabase))) notFound();
  const [{ data: prem }, { data: paid }] = await Promise.all([
    supabase.from("premium").select("until").eq("user_id", user.id).maybeSingle(),
    supabase.from("payments").select("reference,pass,amount,channel,paid_at,premium_until,live")
      .eq("user_id", user.id).eq("status", "paid").order("paid_at", { ascending: false }).limit(20),
  ]);
  const until = prem && new Date(prem.until).getTime() > Date.now() ? (prem.until as string) : null;
  return <PremiumView until={until} paid={(paid ?? []) as Paid[]} test={!paystackLive()} />;
}
