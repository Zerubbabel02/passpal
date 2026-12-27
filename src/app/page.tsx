import { redirect } from "next/navigation";
import { createClient, currentUser } from "@/lib/supabase/server";
import Landing from "@/components/Landing";

// The front page. Signed-in students go straight to Home; everyone else sees the landing page (what PassPal is,
// the film, the features, and Get started / I already have an account in the first screen). The installed app
// opens /home, so it never shows this page.
export default async function Welcome() {
  const supabase = await createClient();
  if (await currentUser(supabase).catch(() => null)) redirect("/home");
  return <Landing />;
}
