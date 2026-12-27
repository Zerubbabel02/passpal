"use client";
import { tellBuddy } from "@/lib/buddies";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient, localUser } from "@/lib/supabase/client";
import { Avatar, Kiki } from "@/components/Kiki";
import { Bolt, Icon } from "@/components/Icon";
import { levelLabel } from "@/lib/levels";

type Row = { user_id: string; name: string; username: string | null; avatar_url: string | null; xp: number; rank: number; is_me: boolean };
type Course = { id: string; code: string };
type Scope = "class" | "course" | "buddies" | "all";
const TABS: [Scope, string][] = [["class", "Class"], ["course", "Course"], ["buddies", "Buddies"], ["all", "All"]];
const MEDAL = ["#FFC83D", "#B7C2CD", "#E39A5B"];
const COLS = ["var(--sky)", "var(--grape)", "var(--tail)", "var(--p)", "var(--gold-d)"];

// Days and hours until Monday 00:00 in Nigeria (UTC+1), when the weekly leaderboards reset.
function resetIn() {
  const now = new Date();
  const lagos = new Date(now.getTime() + (now.getTimezoneOffset() + 60) * 60000);
  const daysToMon = (8 - lagos.getDay()) % 7 || 7;
  const next = new Date(lagos);
  next.setDate(lagos.getDate() + daysToMon);
  next.setHours(0, 0, 0, 0);
  const h = Math.max(0, Math.round((next.getTime() - lagos.getTime()) / 3600000));
  return h >= 48 ? `${Math.floor(h / 24)} days` : h >= 24 ? `1 day ${h - 24}h` : `${h}h`;
}

// Weekly XP leaderboards (reset every Monday): your class, a course, your buddies, or everyone.
export default function Leaderboard() {
  const sb = createClient();
  const [scope, setScope] = useState<Scope>("class");
  const [courses, setCourses] = useState<Course[]>([]);
  const [cid, setCid] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [me, setMe] = useState<{ id: string; dep: string | null; level: string | null; hidden: boolean } | null>(null);
  const [friends, setFriends] = useState<Set<string>>(new Set());
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [left, setLeft] = useState("");

  useEffect(() => {
    setLeft(resetIn());
    const qs = new URLSearchParams(location.search).get("tab");
    if (qs && TABS.some(([k]) => k === qs)) setScope(qs as Scope);
    (async () => {
      const user = await localUser(sb);
      if (!user) return;
      const [{ data: p }, { data: pcs }, { data: fr }] = await Promise.all([
        sb.from("profiles").select("department,level,show_on_leaderboard").eq("id", user.id).maybeSingle(),
        sb.from("profile_courses").select("courses(id,code)").eq("profile_id", user.id),
        sb.from("friendships").select("requester,addressee").or(`requester.eq.${user.id},addressee.eq.${user.id}`),
      ]);
      setMe({ id: user.id, dep: p?.department ?? null, level: p?.level ?? null, hidden: p?.show_on_leaderboard === false });
      const cs = ((pcs ?? []) as { courses: Course | Course[] }[]).map((r) => (Array.isArray(r.courses) ? r.courses[0] : r.courses)).filter(Boolean).sort((a, b) => a.code.localeCompare(b.code));
      setCourses(cs);
      if (cs[0]) setCid((c) => c || cs[0].id);
      setFriends(new Set(((fr ?? []) as { requester: string; addressee: string }[]).flatMap((f) => [f.requester, f.addressee]).filter((x) => x !== user.id)));
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (scope === "course" && !cid) { setRows([]); return; }
    // Only the reply for the tab showing now counts; a slower reply for an earlier tab is thrown away.
    let stale = false;
    setRows(null);
    sb.rpc("leaderboard", { p_scope: scope, p_course: scope === "course" ? cid : null })
      .then(({ data }) => { if (!stale) setRows((data as Row[] | null) ?? []); });
    return () => { stale = true; };
  }, [scope, cid]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addBuddy(r: Row) {
    if (!me) return;
    setSent((s) => new Set(s).add(r.user_id));
    const { error } = await sb.from("friendships").insert({ requester: me.id, addressee: r.user_id });
    if (!error) tellBuddy(r.user_id);
  }

  const others = (rows ?? []).filter((r) => r.xp > 0 || r.is_me);
  const top = others.filter((r) => r.rank <= 3 && r.xp > 0).slice(0, 3);
  const mine = others.find((r) => r.is_me);
  const label = scope === "class" ? `${me?.dep || "Your department"}${me?.level ? ` · ${levelLabel(me.level)}` : ""}`
    : scope === "course" ? courses.find((c) => c.id === cid)?.code ?? "" : scope === "buddies" ? "You and your study buddies" : "Everyone on PassPal";

  return (
    <main className="pg" style={{ ["--pgw" as string]: "760px" }}>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="h1">Leaderboard</h1>
          <p className="xs mu b8" style={{ marginTop: 4 }}>XP earned this week · resets in {left}</p>
        </div>
        <Kiki mood="streak" size={78} />
      </div>

      <div className="seg" style={{ marginTop: 10 }}>
        {TABS.map(([k, l]) => <button key={k} className={scope === k ? "on" : ""} onClick={() => setScope(k)}>{l}</button>)}
      </div>
      {scope === "course" && (
        <div className="flex gap-2 noscroll bleed" style={{ overflowX: "auto", marginTop: 10, paddingBottom: 2 }}>
          {courses.map((c) => <button key={c.id} className={`chip${cid === c.id ? " on" : ""}`} onClick={() => setCid(c.id)}>{c.code}</button>)}
          {!courses.length && <Link href="/me/courses" className="chip">Add your courses</Link>}
        </div>
      )}
      <p className="sm b8 mu" style={{ marginTop: 12 }}>{label}</p>

      {scope === "class" && me && !me.dep ? (
        <div className="card flat text-center" style={{ padding: 18, marginTop: 10 }}>
          <p className="b8">Add your department and level to join your class board.</p>
          <Link href="/me/edit" className="btn sm2" style={{ marginTop: 10 }}>Edit profile</Link>
        </div>
      ) : rows === null ? (
        <div className="flex flex-col gap-2" style={{ marginTop: 10 }}>{[0, 1, 2, 3].map((i) => <div key={i} className="shim" style={{ height: 58, borderRadius: 18 }} />)}</div>
      ) : others.filter((r) => r.xp > 0).length === 0 ? (
        <div className="flex flex-col items-center text-center" style={{ marginTop: 20 }}>
          <Kiki mood="sleep" size={130} />
          <p className="h2" style={{ marginTop: 6 }}>No XP here yet this week</p>
          <p className="mu sm" style={{ margin: "6px 0 16px", maxWidth: 280 }}>Finish a quiz, an essay or a buddy challenge to be first on the board.</p>
          <Link href="/practice/generate" className="btn" style={{ width: "auto", padding: "0 22px" }}>Start practising</Link>
        </div>
      ) : (
        <>
          {/* Podium: 2nd, 1st, 3rd */}
          <div className="flex items-end justify-center gap-3" style={{ marginTop: 14 }}>
            {[top[1], top[0], top[2]].map((r, slot) => r && (
              <div key={r.user_id} className="flex flex-col items-center text-center" style={{ width: 98 }}>
                <div style={{ position: "relative" }}>
                  <div style={{ borderRadius: "50%", padding: 3, background: MEDAL[r.rank - 1] ?? "var(--cb)" }}>
                    <div style={{ borderRadius: "50%", border: "3px solid var(--bg)", display: "flex" }}>
                      <Avatar url={r.avatar_url} name={r.name} size={slot === 1 ? 70 : 56} bg={COLS[(r.rank - 1) % COLS.length]} />
                    </div>
                  </div>
                  <span className="av f" style={{ position: "absolute", bottom: -6, left: "50%", transform: "translateX(-50%)", width: 24, height: 24, fontSize: 13, fontWeight: 700,
                    background: MEDAL[r.rank - 1] ?? "var(--track)", color: "#3A2A00", border: "2px solid var(--bg)" }}>{r.rank}</span>
                </div>
                <p className="sm b8" style={{ marginTop: 10, maxWidth: 98, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: r.is_me ? "var(--p)" : undefined }}>{r.is_me ? "You" : r.name}</p>
                <p className="xs b9 flex items-center gap-1" style={{ color: "var(--sky)" }}><Bolt size={13} />{r.xp}</p>
                <div style={{ width: "100%", marginTop: 6, height: slot === 1 ? 46 : slot === 0 ? 32 : 22, borderRadius: "12px 12px 0 0",
                  background: `color-mix(in srgb, ${MEDAL[r.rank - 1] ?? "var(--cb)"} 35%, var(--card))` }} />
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2" style={{ marginTop: 12 }}>
            {others.filter((r) => !top.includes(r) && (r.xp > 0 || r.is_me)).map((r) => (
              <div key={r.user_id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderBottomWidth: 3,
                borderColor: r.is_me ? "var(--p)" : undefined, background: r.is_me ? "var(--pt)" : undefined }}>
                <span className="f mu" style={{ width: 26, textAlign: "center", fontWeight: 700 }}>{r.xp > 0 ? r.rank : "–"}</span>
                <Avatar url={r.avatar_url} name={r.name} size={38} bg={COLS[(r.rank - 1) % COLS.length]} />
                <p className="b8" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.is_me ? "You" : r.name}</p>
                {!r.is_me && scope !== "buddies" && !friends.has(r.user_id) && (
                  <button className="chip" style={{ height: 30, fontSize: 12 }} disabled={sent.has(r.user_id)} onClick={() => addBuddy(r)}>
                    {sent.has(r.user_id) ? "Sent" : <><Icon name="plus" size={13} sw={3} />Buddy</>}
                  </button>
                )}
                <span className="b9 flex items-center gap-1" style={{ color: "var(--sky)" }}><Bolt size={15} />{r.xp}</span>
              </div>
            ))}
          </div>
          {mine && mine.xp === 0 && <p className="xs mu text-center" style={{ marginTop: 10 }}>You haven&apos;t earned XP this week yet. One quiz puts you on the board.</p>}
        </>
      )}
      {me?.hidden && <p className="xs mu text-center" style={{ marginTop: 14 }}>You&apos;re hidden from other students&apos; boards. Change this in <Link href="/me/settings/privacy" style={{ color: "var(--p)" }}>Privacy settings</Link>.</p>}
    </main>
  );
}
