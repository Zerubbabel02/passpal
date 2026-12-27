"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageHead } from "@/components/Sheet";
import { Avatar, Kiki } from "@/components/Kiki";
import { timeAgo } from "@/lib/library";
import { BOOKING_COLS, STATUS, sessionOver, whenText, type Booking } from "@/lib/sessions";

type Pf = { id: string; display_name: string | null; full_name: string | null; avatar_url: string | null };
type Chat = { booking_id: string; last_body: string | null; last_kind: string | null; last_at: string | null; unread: number };

// My sessions: one row per session, each opening its chat. Conversations stay in the app.
export default function Sessions() {
  const sb = createClient();
  const [me, setMe] = useState("");
  const [bs, setBs] = useState<Booking[] | null>(null);
  const [pf, setPf] = useState<Record<string, Pf>>({});
  const [chats, setChats] = useState<Record<string, Chat>>({});

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      setMe(user.id);
      const [{ data }, { data: cs }] = await Promise.all([
        sb.from("bookings").select(`${BOOKING_COLS},courses(code)`).order("created_at", { ascending: false }),
        sb.rpc("my_chats"),
      ]);
      const map = Object.fromEntries(((cs ?? []) as Chat[]).map((c) => [c.booking_id, c]));
      setChats(map);
      const at = (b: Booking) => Date.parse(map[b.id]?.last_at ?? b.created_at);
      const list = ((data ?? []) as unknown as Booking[]).sort((x, y) => at(y) - at(x));
      setBs(list);
      const ids = Array.from(new Set(list.flatMap((b) => [b.student_id, b.tutor_id])));
      if (ids.length) {
        const { data: ps } = await sb.from("public_profiles").select("id,display_name,full_name,avatar_url").in("id", ids);
        setPf(Object.fromEntries(((ps ?? []) as Pf[]).map((p) => [p.id, p])));
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const nm = (id: string) => pf[id]?.display_name || (pf[id]?.full_name || "").split(" ")[0] || "A student";
  const lastLine = (c?: Chat) => (!c?.last_kind ? "" : c.last_kind === "offer" ? "Session offer" : c.last_body ?? "");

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
        const [label, tc] = sessionOver(b) ? ["Did it happen?", "y"] : STATUS[b.status] ?? [b.status, ""];
        const c = chats[b.id];
        return (
          <Link key={b.id} href={`/tutors/sessions/${b.id}`} className="card flex items-center gap-3" style={{ padding: 14 }}>
            <Avatar url={pf[other]?.avatar_url} name={nm(other)} size={44} bg={asTutor ? "var(--sky)" : "var(--grape)"} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
                <p className="h3" style={{ fontSize: 16, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nm(other)}</p>
                <span className={`tag ${tc}`}>{label}</span>
              </div>
              <p className="xs mu b8">{code ?? "General"}{b.status === "accepted" && b.starts_at ? ` · ${whenText(b.starts_at)}` : ` · ${timeAgo(c?.last_at ?? b.created_at)}`}</p>
              {lastLine(c) && <p className={`xs ${c?.unread ? "b9" : "mu b7"}`} style={{ marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lastLine(c)}</p>}
            </div>
            {!!c?.unread && <span className="av b9 xs" style={{ width: 24, height: 24, background: "var(--tail)", color: "#fff", flex: "none" }}>{c.unread}</span>}
          </Link>
        );
      })}
    </main>
  );
}
