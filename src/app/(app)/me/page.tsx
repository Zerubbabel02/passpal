import { getMe } from "@/lib/me";
import { meData } from "@/lib/meData";
import MeView from "./MeView";

export default async function Me() {
  const { supabase, user, profile } = await getMe();
  return <MeView first={await meData(supabase, user.id, profile)} />;
}
