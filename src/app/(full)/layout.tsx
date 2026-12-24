import SideNav from "@/components/SideNav";
import ThemeSync from "@/components/ThemeSync";
import OwnerGuard from "@/components/OwnerGuard";
import LiveInvites from "@/components/LiveInvites";
import BookedPopup from "@/components/BookedPopup";
import PremiumPopup from "@/components/PremiumPopup";
import { PlanProvider } from "@/components/Plan";
import { firstName, getMe } from "@/lib/me";
import { planOf } from "@/lib/plan";

// Full-screen pages (quiz, essay, details, settings): no tab bar on phones, so nothing distracts. On tablets and
// computers the sidebar stays, so moving around works like any desktop site.
export default async function FullLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await getMe();
  const plan = await planOf(user.id); // null while payments are off for this student (no database call then)
  return (
    <>
      <ThemeSync theme={profile.theme || "auto"} accent={profile.accent || "green"} />
      <OwnerGuard userId={user.id} name={firstName(profile)} avatar={profile.avatar_url} email={profile.email || user.email} />
      <LiveInvites userId={user.id} />
      <BookedPopup userId={user.id} />
      {plan && <PremiumPopup />}
      <SideNav name={profile.full_name || firstName(profile)} avatar={profile.avatar_url} />
      <div className="withnav"><PlanProvider plan={plan}>{children}</PlanProvider></div>
    </>
  );
}
