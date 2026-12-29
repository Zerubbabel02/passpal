import { getMe } from "@/lib/me";
import { homeData } from "@/lib/homeData";
import HomeView from "./HomeView";

// Home: everything loads in parallel so the page is ready in one round trip.
export default async function Home() {
  const { supabase, user, profile } = await getMe();
  return <HomeView first={await homeData(supabase, user.id, profile)} />;
}
