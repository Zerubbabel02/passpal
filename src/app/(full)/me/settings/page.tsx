import { redirect } from "next/navigation";

// Settings moved onto the Profile tab on 3 Nov 2026 (one screen per group), so old links and bookmarks land there.
export default async function Settings({ searchParams }: { searchParams: Promise<{ goal?: string }> }) {
  const { goal } = await searchParams;
  redirect(goal ? "/me/settings/study?goal=1" : "/me#settings");
}
