"use client";
import { useEffect } from "react";
import { clearLocalData } from "@/lib/signout";

// Shared phones: if a different student is now signed in than the one whose data is saved on this device
// (offline handouts, an unfinished quiz, essay drafts), wipe it first. This covers sessions that simply
// expired ("Keep me signed in" off) rather than ending with Sign out.
export default function OwnerGuard({ userId }: { userId: string }) {
  useEffect(() => {
    try {
      const prev = localStorage.getItem("pp-uid");
      if (prev && prev !== userId) clearLocalData();
      localStorage.setItem("pp-uid", userId);
    } catch {}
  }, [userId]);
  return null;
}
