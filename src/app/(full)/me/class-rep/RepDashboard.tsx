"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Kiki";
import { TYPE, timeAgo } from "@/lib/library";
import { WHAT, type Asked } from "@/components/AskFiles";
import { classLabel, roleName, untilLabel, type Role, type TeamMember } from "@/lib/classRep";
import { levelLabel } from "@/lib/levels";

type Item = { id: string; title: string; item_type: string; status: string; created_at: string; hidden_reason: string | null; hidden_by: string | null; uploaded_by: string | null };

// What an approved class rep (or assistant) sees: their role and class, what they can do, quick buttons, the
// class's rep team, what they've added, and anything hidden in their class.
export default function RepDashboard({ role, me }: { role: Role; me: string }) {
  const sb = createClient();
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [asked, setAsked] = useState<Asked[]>([]);
  const [allAsked, setAllAsked] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(`pp-rep-seen-${role.id}`, "1"); } catch {}
    sb.rpc("class_team", { p_school: role.school_id, p_department: role.department_id, p_level: role.level })
      .then(({ data }) => setTeam((data ?? []) as TeamMember[]), () => setTeam([]));
    sb.from("library_items").select("id,title,item_type,status,created_at,hidden_reason,hidden_by,uploaded_by")
      .eq("school_id", role.school_id).eq("department_id", role.department_id).eq("level", role.level).neq("status", "removed")
      .order("created_at", { ascending: false }).limit(100)
      .then(({ data }) => setItems((data ?? []) as Item[]));
    fetch(`/api/school-library/request?dept=${role.department_id}&level=${role.level}`).then((r) => r.json()).then((j) => setAsked(j.on ? j.courses : [])).catch(() => {});
  }, [role.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = (items ?? []).filter((i) => i.uploaded_by === me);
  const hidden = (items ?? []).filter((i) => i.status === "hidden");
  const active = (items ?? []).filter((i) => i.status === "active").length;
  const who = (id: string | null) => (id === me ? "you" : (team ?? []).find((t) => t.user_id === id)?.name ?? "an admin");
  const classQs = `dept=${role.department_id}&level=${role.level}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-col gap-3" style={{ padding: 18, borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))",
        background: "linear-gradient(135deg, color-mix(in srgb, var(--p) 18%, var(--card)), var(--card) 75%)" }}>
        <div className="flex items-center gap-3">
          <span className="ico-t" style={{ width: 52, height: 52, borderRadius: 16, background: "var(--p)", color: "var(--onp)" }}><Icon name="shield" size={26} /></span>
          <div style={{ minWidth: 0 }}>
            <p className="xs b9" style={{ color: "var(--p)", letterSpacing: ".06em", textTransform: "uppercase" }}>{roleName(role)}</p>
            <p className="h2" style={{ fontSize: 20 }}>{classLabel(role)}</p>
          </div>
        </div>
        <p className="xs mu b8">Session {role.session} · your powers last until {untilLabel(role.ends_at)}</p>
        <div className="flex gap-3" style={{ marginTop: 2 }}>
          <div className="card flat flex-1" style={{ padding: "8px 12px" }}><p className="f" style={{ fontSize: 22, fontWeight: 700 }}>{items ? active : "…"}</p><p className="xs mu b8">in your class library</p></div>
          <div className="card flat flex-1" style={{ padding: "8px 12px" }}><p className="f" style={{ fontSize: 22, fontWeight: 700 }}>{items ? mine.length : "…"}</p><p className="xs mu b8">added by you</p></div>
          <div className="card flat flex-1" style={{ padding: "8px 12px" }}><p className="f" style={{ fontSize: 22, fontWeight: 700 }}>{items ? hidden.length : "…"}</p><p className="xs mu b8">hidden</p></div>
        </div>
      </div>

      {asked.length > 0 && (
        <div>
          <p className="h3">Your class needs files</p>
          <p className="xs mu b7" style={{ margin: "4px 0 8px" }}>When you add one, everyone who asked for it gets a message.</p>
          <div className="flex flex-col gap-2">
            {(allAsked ? asked : asked.slice(0, 5)).map((c, i) => {
              const kinds = WHAT.filter(([k]) => c.kinds[k]).sort((a, b) => c.kinds[b[0]] - c.kinds[a[0]]);
              return (
                <div key={c.id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderColor: i ? undefined : "var(--gold)" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="h3" style={{ fontSize: 15.5 }}>{c.code}</p>
                    <p className="xs mu b8">{c.people} {c.people === 1 ? "student" : "students"} asked</p>
                    <p className="xs mu b7">{kinds.map(([k, l]) => `${l} (${c.kinds[k]})`).join(" · ")}</p>
                  </div>
                  <Link href={`/library/school/new?${classQs}&course=${c.id}&kind=${kinds[0]?.[0] ?? "handout"}`} className="btn sm2" style={{ width: "auto", flex: "none" }}>Add file</Link>
                </div>
              );
            })}
          </div>
          {asked.length > 5 && !allAsked && <button className="btn sec sm2" style={{ marginTop: 8 }} onClick={() => setAllAsked(true)}>Show {asked.length - 5} more</button>}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Link href={`/library/school/new?${classQs}`} className="btn"><Icon name="plus" size={20} sw={3} />Add a handout or past question</Link>
        <Link href={`/library?tab=school&${classQs}`} className="btn sec"><Icon name="book" size={19} />Open your class library</Link>
      </div>

      <div className="card" style={{ padding: 16 }}>
        <p className="h3">What you can do</p>
        <ul className="sm b7" style={{ margin: "8px 0 0", paddingLeft: 18, lineHeight: 1.6, listStyle: "disc" }}>
          <li>Add official handouts and past questions for {role.department} {levelLabel(role.level)}. Students see them marked &ldquo;Verified by class rep&rdquo;.</li>
          <li>Hide anything in your class library at once: open it and tap <b>Hide from the class</b>. Say why, for example a lecturer asked.</li>
          <li>Only the admin can bring a hidden item back or remove it for good.</li>
          <li>Students of {role.school} can see your first name as their class rep.</li>
        </ul>
      </div>

      <div>
        <p className="h3" style={{ marginBottom: 8 }}>Your class team</p>
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          {(team ?? []).map((t, i) => (
            <div key={t.user_id}>
              {i > 0 && <div className="sep" />}
              <div className="lrow" style={{ minHeight: 56 }}>
                <Avatar url={t.avatar_url} name={t.name} size={36} />
                <span className="b8" style={{ flex: 1 }}>{t.name}{t.user_id === me ? " (you)" : ""}</span>
                <span className={`tag${t.role === "rep" ? " g" : ""}`}>{t.role === "rep" ? "Class rep" : "Assistant"}</span>
              </div>
            </div>
          ))}
          {team === null && <div className="shim" style={{ height: 56 }} />}
          {team?.length === 0 && <p className="sm mu b7" style={{ padding: 14 }}>Couldn&apos;t load your class team just now. Try again later.</p>}
        </div>
        <p className="xs mu b7" style={{ marginTop: 6 }}>Each class has one class rep and up to two assistants.</p>
      </div>

      <div>
        <p className="h3" style={{ marginBottom: 8 }}>Added by you</p>
        {items === null ? <div className="shim" style={{ height: 70, borderRadius: 18 }} /> : mine.length === 0 ? (
          <p className="sm mu b7">Nothing yet. Your first handout or past question will show here.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {mine.map((i) => (
              <Link key={i.id} href={`/library/item/${i.id}?k=p`} className="card flex items-center gap-3" style={{ padding: "10px 12px", minWidth: 0 }}>
                <span className={`tag ${(TYPE[i.item_type] ?? TYPE.handout)[1]}`}>{(TYPE[i.item_type] ?? TYPE.handout)[0]}</span>
                <span className="sm b8" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.title}</span>
                {i.status === "hidden" ? <span className="tag r">Hidden</span> : <span className="xs mu b7">{timeAgo(i.created_at)}</span>}
              </Link>
            ))}
          </div>
        )}
      </div>

      {hidden.length > 0 && (
        <div>
          <p className="h3" style={{ marginBottom: 8 }}>Hidden in your class</p>
          <div className="flex flex-col gap-2">
            {hidden.map((i) => (
              <Link key={i.id} href={`/library/item/${i.id}?k=p`} className="card flex flex-col gap-1" style={{ padding: "10px 12px", minWidth: 0 }}>
                <span className="sm b8" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.title}</span>
                <span className="xs mu b7">Hidden by {who(i.hidden_by)}{i.hidden_reason ? `: "${i.hidden_reason}"` : ""}</span>
              </Link>
            ))}
          </div>
          <p className="xs mu b7" style={{ marginTop: 6 }}>Students can&apos;t see these. If one was hidden by mistake, ask the admin to restore it.</p>
        </div>
      )}
    </div>
  );
}
