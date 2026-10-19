import ThemeSync from "@/components/ThemeSync";
import { getMe } from "@/lib/me";

// Full-screen pages (quiz, essay, details, settings): no tab bar, so nothing distracts.
export default async function FullLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getMe();
  return (
    <>
      <ThemeSync theme={profile.theme || "auto"} accent={profile.accent || "green"} />
      {children}
    </>
  );
}
