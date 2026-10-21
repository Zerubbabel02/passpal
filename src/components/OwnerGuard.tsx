"use client";
import { useEffect } from "react";
import { clearLocalData, forgetLastStudent, LAST_KEY } from "@/lib/signout";
import { getRemember } from "@/lib/remember";

// Shared phones: if a different student is now signed in than the one whose data is saved on this device
// (offline handouts, an unfinished quiz, essay drafts), wipe it first. This covers sessions that simply
// expired ("Keep me signed in" off) rather than ending with Sign out.
// It also remembers who used PassPal here, so the sign-in page can say "Welcome back, Ada!". Only when the
// student chose "Keep me signed in": on a shared phone the next person shouldn't see their name or email.
export default function OwnerGuard({ userId, name, avatar, email }: { userId: string; name?: string; avatar?: string | null; email?: string | null }) {
  useEffect(() => {
    try {
      const prev = localStorage.getItem("pp-uid");
      if (prev && prev !== userId) clearLocalData();
      localStorage.setItem("pp-uid", userId);
      if (getRemember() && name) localStorage.setItem(LAST_KEY, JSON.stringify({ name, avatar: avatar || null, email: email || null }));
      else forgetLastStudent();
    } catch {}
  }, [userId, name, avatar, email]);
  return null;
}
