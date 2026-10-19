import BottomNav from "@/components/BottomNav";
import ThemeSync from "@/components/ThemeSync";
import { getMe } from "@/lib/me";

// Pages with the five-tab bar at the bottom.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getMe();
  return (
    <>
      <ThemeSync theme={profile.theme || "auto"} accent={profile.accent || "green"} />
      {children}
      <BottomNav />
    </>
  );
}
