import SideNav from "@/components/SideNav";
import ThemeSync from "@/components/ThemeSync";
import OwnerGuard from "@/components/OwnerGuard";
import LiveInvites from "@/components/LiveInvites";
import BookedPopup from "@/components/BookedPopup";
import { firstName, getMe } from "@/lib/me";

// Full-screen pages (quiz, essay, details, settings): no tab bar on phones, so nothing distracts. On tablets and
// computers the sidebar stays, so moving around works like any desktop site.
export default async function FullLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await getMe();
  return (
    <>
      <ThemeSync theme={profile.theme || "auto"} accent={profile.accent || "green"} />
      <OwnerGuard userId={user.id} name={firstName(profile)} avatar={profile.avatar_url} email={profile.email || user.email} />
      <LiveInvites userId={user.id} />
      <BookedPopup userId={user.id} />
      <SideNav name={profile.full_name || firstName(profile)} avatar={profile.avatar_url} />
      <div className="withnav">{children}</div>
    </>
  );
}
