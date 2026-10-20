import ThemeSync from "@/components/ThemeSync";
import OwnerGuard from "@/components/OwnerGuard";
import LiveInvites from "@/components/LiveInvites";
import { getMe } from "@/lib/me";

// Full-screen pages (quiz, essay, details, settings): no tab bar, so nothing distracts.
export default async function FullLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await getMe();
  return (
    <>
      <ThemeSync theme={profile.theme || "auto"} accent={profile.accent || "green"} />
      <OwnerGuard userId={user.id} />
      <LiveInvites userId={user.id} />
      {children}
    </>
  );
}
