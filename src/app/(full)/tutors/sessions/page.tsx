"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHead } from "@/components/Sheet";
import { Avatar, Kiki } from "@/components/Kiki";
import { timeAgo } from "@/lib/library";

type B = { id: string; student_id: string; tutor_id: string; message: string | null; amount: number | null; status: string; created_at: string; courses: { code: string } | { code: string }[] | null };
type Pf = { id: string; display_name: string | null; full_name: string | null; avatar_url: string | null };
const ST: Record<string, [string, string]> = {
  requested: ["Requested", "y"], accepted: ["Accepted", "g"], declined: ["Declined", "r"], completed: ["Completed", "s"], cancelled: ["Cancelled", ""],
};

// My sessions: tutors accept or decline; students can cancel. Status only, no money moves yet.
export default function Sessions() {
  const sb = createClient();
  const [me, setMe] = useState("");
  const [bs, setBs] = useState<B[] | null>(null);
  const [pf, setPf] = useState<Record<string, Pf>>({});

  async function load() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    setMe(user.id);
    const { data } = await sb.from("bookings").select("id,student_id,tutor_id,message,amount,status,created_at,courses(code)").order("created_at", { ascending: false });
    const list = (data ?? []) as B[];
    setBs(list);
    const ids = Array.from(new Set(list.flatMap((b) => [b.student_id, b.tutor_id])));
    if (ids.length) {
      const { data: ps } = await sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids);
      setPf(Object.fromEntries(((ps ?? []) as Pf[]).map((p) => [p.id, p])));
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function upd(id: string, status: string) {
    setBs((l) => l?.map((b) => (b.id === id ? { ...b, status } : b)) ?? null);
    await sb.from("bookings").update({ status }).eq("id", id);
  }
  const nm = (id: string) => pf[id]?.display_name || (pf[id]?.full_name || "").split(" ")[0] || "A student";

  return (
    <main className="pgf flex flex-col gap-3">
      <PageHead title="My sessions" back="/tutors" />
      {bs === null && <div className="shim" style={{ height: 120, borderRadius: 22 }} />}
      {bs?.length === 0 && (
        <div className="flex flex-col items-center text-center" style={{ marginTop: 40 }}>
          <Kiki mood="sleep" size={130} />
          <p className="mu" style={{ marginTop: 8 }}>No sessions yet. Request one from the Tutors tab.</p>
        </div>
      )}
      {bs?.map((b) => {
        const asTutor = b.tutor_id === me;
        const other = asTutor ? b.student_id : b.tutor_id;
        const code = (Array.isArray(b.courses) ? b.courses[0] : b.courses)?.code;
        const [label, tc] = ST[b.status] ?? [b.status, ""];
        return (
          <div key={b.id} className="card" style={{ padding: 14 }}>
            <div className="flex items-center gap-3">
              <Avatar url={pf[other]?.avatar_url} name={nm(other)} size={40} bg={asTutor ? "var(--sky)" : "var(--grape)"} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="h3" style={{ fontSize: 16 }}>{asTutor ? `${nm(other)} wants a session` : `Session with ${nm(other)}`}</p>
                <p className="xs mu b8">{code ?? "General"}{b.amount ? ` · ₦${b.amount.toLocaleString()}/hr` : ""} · {timeAgo(b.created_at)}</p>
              </div>
              <span className={`tag ${tc}`}>{label}</span>
            </div>
            {b.message && <p className="sm" style={{ margin: "10px 0 0", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>{b.message}</p>}
            <div className="flex gap-2" style={{ marginTop: 12 }}>
              {asTutor && b.status === "requested" && <><button className="btn sec sm2" onClick={() => upd(b.id, "declined")}>Decline</button><button className="btn sm2" onClick={() => upd(b.id, "accepted")}>Accept</button></>}
              {!asTutor && b.status === "requested" && <button className="btn sec sm2" onClick={() => upd(b.id, "cancelled")}>Cancel request</button>}
              {b.status === "accepted" && <button className="btn sec sm2" onClick={() => upd(b.id, "completed")}>Mark as done</button>}
            </div>
            {b.status === "accepted" && <p className="xs mu" style={{ marginTop: 8 }}>Arrange the time and payment directly with each other.</p>}
          </div>
        );
      })}
    </main>
  );
}
