"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Kiki } from "@/components/Kiki";
import { Flame, Icon } from "@/components/Icon";
import { ymd } from "@/lib/greetings";
import { timeAgo } from "@/lib/library";

type Pf = { id: string; display_name: string | null; full_name: string | null; username: string | null; avatar_url: string | null; streak_count: number | null; last_practiced_date: string | null };
type F = { id: string; requester: string; addressee: string; status: string };
type Ev = { id: string; user_id: string; kind: string | null; text: string | null; created_at: string };
const COLS = ["var(--sky)", "var(--grape)", "var(--tail)", "var(--p)", "var(--gold-d)"];

// Study buddies: add by username, see each other's streaks, keep a shared streak, cheer achievements.
export default function Buddies() {
  const sb = createClient();
  const [me, setMe] = useState("");
  const [myUser, setMyUser] = useState("");
  const [fs, setFs] = useState<F[] | null>(null);
  const [pf, setPf] = useState<Record<string, Pf>>({});
  const [today, setToday] = useState<Set<string>>(new Set());
  const [shared, setShared] = useState<Record<string, number>>({});
  const [feed, setFeed] = useState<Ev[]>([]);
  const [cheered, setCheered] = useState<Set<string>>(new Set());
  const [received, setReceived] = useState(0);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    setMe(user.id);
    const [{ data: mp }, { data: fr }] = await Promise.all([
      sb.from("profiles").select("username").eq("id", user.id).maybeSingle(),
      sb.from("friendships").select("id,requester,addressee,status").or(`requester.eq.${user.id},addressee.eq.${user.id}`),
    ]);
    setMyUser(mp?.username || "");
    const list = (fr ?? []) as F[];
    setFs(list);
    const other = (f: F) => (f.requester === user.id ? f.addressee : f.requester);
    const ids = list.map(other);
    const friends = list.filter((f) => f.status === "accepted").map(other);
    const t = ymd(new Date());
    const since = ymd(new Date(Date.now() - 60 * 86400000));
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();

    const [{ data: ps }, { data: days }, { data: evs }, { data: mine }] = await Promise.all([
      ids.length ? sb.from("public_profiles").select("id,display_name,full_name,username,avatar_url,streak_count,last_practiced_date").in("id", ids) : Promise.resolve({ data: [] }),
      sb.from("practice_days").select("user_id,day").in("user_id", [user.id, ...friends]).gte("day", since),
      friends.length ? sb.from("buddy_events").select("id,user_id,kind,text,created_at").in("user_id", friends).gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
      sb.from("buddy_events").select("id").eq("user_id", user.id).gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()),
    ]);
    setPf(Object.fromEntries(((ps ?? []) as Pf[]).map((p) => [p.id, p])));

    // Shared buddy streak: consecutive days (ending today or yesterday) where both of you practised.
    const byUser: Record<string, Set<string>> = {};
    for (const d of (days ?? []) as { user_id: string; day: string }[]) (byUser[d.user_id] ||= new Set()).add(d.day);
    setToday(new Set(Object.entries(byUser).filter(([, s]) => s.has(t)).map(([u]) => u)));
    const mineDays = byUser[user.id] ?? new Set<string>();
    const sh: Record<string, number> = {};
    for (const f of friends) {
      const theirs = byUser[f] ?? new Set<string>();
      const both = (d: string) => mineDays.has(d) && theirs.has(d);
      let cursor = new Date();
      if (!both(ymd(cursor))) cursor = new Date(Date.now() - 86400000);
      let n = 0;
      while (both(ymd(cursor)) && n < 60) { n++; cursor = new Date(cursor.getTime() - 86400000); }
      sh[f] = n;
    }
    setShared(sh);

    const evList = (evs ?? []) as Ev[];
    setFeed(evList);
    const myEventIds = ((mine ?? []) as { id: string }[]).map((e) => e.id);
    const [{ data: gave }, { count }] = await Promise.all([
      evList.length ? sb.from("cheers").select("event_id").eq("from_user", user.id).in("event_id", evList.map((e) => e.id)) : Promise.resolve({ data: [] }),
      myEventIds.length ? sb.from("cheers").select("event_id", { count: "exact", head: true }).in("event_id", myEventIds) : Promise.resolve({ count: 0 }),
    ]);
    setCheered(new Set(((gave ?? []) as { event_id: string }[]).map((c) => c.event_id)));
    setReceived(count ?? 0);
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const u = q.trim().replace(/^@/, "").toLowerCase();
    if (!u) return;
    setMsg(null);
    const { data } = await sb.rpc("find_profile", { u });
    const found = (Array.isArray(data) ? data[0] : data) as { id: string; display_name: string | null; full_name: string | null } | undefined;
    if (!found) return setMsg({ ok: false, text: `No one has the username @${u}. Check the spelling with your friend.` });
    if (found.id === me) return setMsg({ ok: false, text: "That's you! Share your username with a friend instead." });
    if (fs?.some((f) => f.requester === found.id || f.addressee === found.id)) return setMsg({ ok: false, text: "You're already connected, or a request is waiting." });
    const { error } = await sb.from("friendships").insert({ requester: me, addressee: found.id });
    if (error) return setMsg({ ok: false, text: error.message });
    setQ("");
    setMsg({ ok: true, text: `Request sent to ${found.display_name || (found.full_name || "").split(" ")[0] || "@" + u}.` });
    load();
  }
  async function respond(f: F, accept: boolean) {
    if (accept) await sb.from("friendships").update({ status: "accepted" }).eq("id", f.id);
    else await sb.from("friendships").delete().eq("id", f.id);
    load();
  }
  async function cheer(ev: Ev) {
    setCheered((s) => new Set(s).add(ev.id));
    await sb.from("cheers").insert({ event_id: ev.id, from_user: me });
  }
  async function copyName() {
    try { await navigator.clipboard.writeText(`@${myUser}`); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
  }

  const nm = (id: string) => pf[id]?.display_name || (pf[id]?.full_name || "").split(" ")[0] || (pf[id]?.username ? "@" + pf[id]?.username : "A buddy");
  const other = (f: F) => (f.requester === me ? f.addressee : f.requester);
  const incoming = (fs ?? []).filter((f) => f.status === "pending" && f.addressee === me);
  const outgoing = (fs ?? []).filter((f) => f.status === "pending" && f.requester === me);
  const friends = (fs ?? []).filter((f) => f.status === "accepted");
  const t = ymd(new Date()), y = ymd(new Date(Date.now() - 86400000));
  const streakOf = (id: string) => { const p = pf[id]; return p?.streak_count && (p.last_practiced_date === t || p.last_practiced_date === y) ? p.streak_count : 0; };

  return (
    <main className="pg flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link href="/home" className="ib" style={{ width: 40, height: 40 }} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></Link>
        <h1 className="h1" style={{ fontSize: 26 }}>Study buddies</h1>
      </div>

      <div className="card flex items-center gap-3" style={{ padding: 14, background: "color-mix(in srgb, var(--grape) 10%, var(--card))", borderColor: "color-mix(in srgb, var(--grape) 40%, var(--cb))" }}>
        <Kiki mood="cheer" size={64} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="xs mu b8">Friends add you with</p>
          <p className="f" style={{ fontSize: 20, fontWeight: 700, overflowWrap: "anywhere" }}>{myUser ? `@${myUser}` : "..."}</p>
          {received > 0 && <p className="xs b8" style={{ color: "var(--grape)" }}>You got {received} cheer{received === 1 ? "" : "s"} this month</p>}
        </div>
        <button className="chip" onClick={copyName}>{copied ? "Copied" : "Copy"}</button>
      </div>

      <form onSubmit={add} className="flex gap-2">
        <input className="inp" placeholder="Add a buddy by username" autoCapitalize="none" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" style={{ width: 90, height: 52 }} disabled={!q.trim()}>Add</button>
      </form>
      {msg && <p className="xs b8" style={{ color: msg.ok ? "var(--p)" : "var(--tail)", marginTop: -8 }}>{msg.text}</p>}

      {incoming.length > 0 && (
        <div>
          <h2 className="h2" style={{ marginBottom: 10 }}>Requests</h2>
          <div className="flex flex-col gap-2">
            {incoming.map((f, i) => (
              <div key={f.id} className="card flex items-center gap-3" style={{ padding: 12 }}>
                <Avatar url={pf[other(f)]?.avatar_url} name={nm(other(f))} size={42} bg={COLS[i % COLS.length]} />
                <div style={{ flex: 1 }}><p className="h3" style={{ fontSize: 16 }}>{nm(other(f))}</p><p className="xs mu b8">wants to study with you</p></div>
                <button className="chip" onClick={() => respond(f, false)}>Decline</button>
                <button className="chip on" onClick={() => respond(f, true)}>Accept</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="h2" style={{ marginBottom: 10 }}>Your buddies</h2>
        {fs === null && <div className="shim" style={{ height: 76, borderRadius: 22 }} />}
        {fs && friends.length === 0 && (
          <div className="card flat text-center" style={{ padding: 18 }}>
            <p className="b8">No buddies yet</p>
            <p className="xs mu" style={{ marginTop: 4 }}>Studying with a friend makes it much easier to keep a streak. Ask a classmate for their username.</p>
          </div>
        )}
        <div className="flex flex-col gap-2">
          {friends.map((f, i) => {
            const id = other(f);
            return (
              <div key={f.id} className="card flex items-center gap-3" style={{ padding: 12 }}>
                <Avatar url={pf[id]?.avatar_url} name={nm(id)} size={44} bg={COLS[i % COLS.length]} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="h3" style={{ fontSize: 16 }}>{nm(id)}</p>
                  <div className="flex gap-2 flex-wrap" style={{ marginTop: 4 }}>
                    {today.has(id) ? <span className="tag g">Practised today</span> : <span className="tag">Not yet today</span>}
                    {(shared[id] ?? 0) > 0 && <span className="tag v">{shared[id]} day buddy streak</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 f" style={{ fontSize: 18, fontWeight: 700 }}><Flame size={20} muted={!streakOf(id)} />{streakOf(id)}</div>
              </div>
            );
          })}
          {outgoing.map((f) => (
            <div key={f.id} className="card flat flex items-center gap-3" style={{ padding: 12, opacity: 0.8 }}>
              <Icon name="clock" size={20} className="mu" />
              <p className="sm b8" style={{ flex: 1 }}>Waiting for {nm(other(f))} to accept</p>
              <button className="xs b8 mu" onClick={() => respond(f, false)}>Cancel</button>
            </div>
          ))}
        </div>
      </div>

      {friends.length > 0 && (
        <div>
          <h2 className="h2" style={{ marginBottom: 10 }}>This week</h2>
          {feed.length === 0 && <p className="mu sm">No buddy activity yet this week.</p>}
          <div className="flex flex-col gap-2">
            {feed.map((ev) => (
              <div key={ev.id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderBottomWidth: 3 }}>
                <span className="ico-t" style={{ width: 36, height: 36, borderRadius: 12, background: ev.kind === "streak" ? "var(--gold)" : ev.kind === "essay" ? "var(--grape)" : "var(--p)", color: "#fff" }}>
                  <Icon name={ev.kind === "streak" ? "flame" : ev.kind === "essay" ? "pencil" : "target"} size={17} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}><p className="sm"><b>{nm(ev.user_id)}</b> {ev.text}</p><p className="xs fa b8">{timeAgo(ev.created_at)}</p></div>
                <button className={`chip${cheered.has(ev.id) ? " on" : ""}`} style={{ height: 32 }} disabled={cheered.has(ev.id)} onClick={() => cheer(ev)}>
                  <Icon name="heart" size={14} sw={2.6} />{cheered.has(ev.id) ? "Cheered" : "Cheer"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
