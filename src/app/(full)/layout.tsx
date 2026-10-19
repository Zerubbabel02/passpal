import ThemeSync from "@/components/ThemeSync";
import OwnerGuard from "@/components/OwnerGuard";
import { getMe } from "@/lib/me";

// Full-screen pages (quiz, essay, details, settings): no tab bar, so nothing distracts.
export default async function FullLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await getMe();
  return (
    <>
      <ThemeSync theme={profile.theme || "auto"} accent={profile.accent || "green"} />
      <OwnerGuard userId={user.id} />
      {children}
    </>
  );
}
