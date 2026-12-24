"use client";
import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import type { Plan } from "@/lib/premium";

// The student's plan, given by the two layouts, so screens can show the right limits. null = payments aren't open to
// them, so nothing changes. This is only for display: the server checks every limit itself (lib/plan.ts).
const PlanContext = createContext<Plan | null>(null);
export const usePlan = () => useContext(PlanContext);
export function PlanProvider({ plan, children }: { plan: Plan | null; children: ReactNode }) {
  return <PlanContext.Provider value={plan}>{children}</PlanContext.Provider>;
}

// The friendly message when a Free limit runs out.
export function GoPremium({ text }: { text: string }) {
  return (
    <div className="card flex items-center gap-3" role="status" style={{ padding: 12, textAlign: "left", borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 14%, var(--card))" }}>
      <Icon name="star" size={22} sw={2.6} style={{ color: "var(--gold-d)", flex: "none" }} />
      <p className="sm b8" style={{ flex: 1, minWidth: 0 }}>{text}</p>
      <Link href="/me/premium" className="btn gold sm2" style={{ width: "auto", padding: "0 14px", flex: "none", boxShadow: "0 4px 0 var(--gold-d)" }}>Go Premium</Link>
    </div>
  );
}
