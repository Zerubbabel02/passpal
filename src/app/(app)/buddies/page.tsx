"use client";
import { tellBuddy } from "@/lib/buddies";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient, localUser } from "@/lib/supabase/client";
import { Avatar } from "@/components/Kiki";
import { Flame, Icon } from "@/components/Icon";
import { ymd } from "@/lib/greetings";
import { timeAgo } from "@/lib/library";
import { watchOnline } from "@/lib/live";
import { BottomSheet } from "@/components/Sheet";
import { levelLabel } from "@/lib/levels";

type Pf = { id: string; display_name: string | null; full_name: string | null; username: string | null; avatar_url: string | null; streak_count: number | null; last_practiced_date: string | null;
  bio: string | null; school_short: string | null; level: string | null };
// A person found by name or username (search_people, 017): only what helps you pick the right one.
type Person = { id: string; name: string; username: string; avatar_url: string | null; school: string | null; level: string | null };
const first = (name: string) => (name.startsWith("@") ? name : name.split(" ")[0]);
const ELLIPSIS: React.CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
type F = { id: string; requester: string; addressee: string; status: string };
type Ev = { id: string; user_id: string; kind: string | null; text: string | null; created_at: string; with_user: string | null };
const FIRST = 3; // each list shows this many until "See all"
const FIRST_BUDDIES = 5; // about one phone screen; online buddies are always in the strip above it
type Ch = { id: string; i_am: string; other_id: string; other_name: string; other_avatar: string | null; status: string; title: string | null; n: number;
  my_done: boolean; their_done: boolean; my_score: number | null; their_score: number | null; winner: string | null; created_at: string; expires_at: string };
const COLS = ["var(--sky)", "var(--grape)", "var(--tail)", "var(--p)", "var(--gold-d)"];
const left = (iso: string) => { const h = (new Date(iso).getTime() - Date.now()) / 3600000; return h < 1 ? `${Math.max(1, Math.round(h * 60))}m left` : `${Math.floor(h)}h left`; };

// Study buddies: find a friend by name or username (a drop-down from the 3rd letter), see each other's streaks,
// keep a shared streak, cheer achievements. Tap a buddy for their profile card (picture, bio, streaks) with
// Challenge and Unfriend (asks first; they aren't told). "This week" shows buddies' activity; a challenge result
// only shows to the two people who played it (016).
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
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [challenges, setChallenges] = useState<Ch[] | null>(null);
  const [allCh, setAllCh] = useState(false);
  const [allFeed, setAllFeed] = useState(false);
  const [allBuddies, setAllBuddies] = useState(false);
  const [sug, setSug] = useState<Person[]>([]);
  const [pick, setPick] = useState<Person | null>(null);
  const [card, setCard] = useState<string | null>(null); // the buddy whose profile card is open
  const [ask, setAsk] = useState(false); // "Unfriend ...?" showing
  const [removing, setRemoving] = useState(false);

  async function load() {
    const user = await localUser(sb);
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
      ids.length ? sb.from("public_profiles").select("id,display_name,full_name,username,avatar_url,streak_count,last_practiced_date,bio,school_short,level").in("id", ids) : Promise.resolve({ data: [] }),
      sb.from("practice_days").select("user_id,day").in("user_id", [user.id, ...friends]).gte("day", since),
      friends.length ? sb.from("buddy_events").select("id,user_id,kind,text,created_at,with_user").in("user_id", friends).gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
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
  useEffect(() => {
    load();
    sb.rpc("my_challenges").then(({ data }) => setChallenges((data as Ch[] | null) ?? []));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Green dot for buddies who are online right now (so you can challenge them live).
  const friendIds = (fs ?? []).filter((f) => f.status === "accepted").map((f) => (f.requester === me ? f.addressee : f.requester)).join(",");
  useEffect(() => {
    if (!friendIds) return;
    return watchOnline(sb, friendIds.split(","), setOnline);
  }, [friendIds]); // eslint-disable-line react-hooks/exhaustive-deps

  // As you type (from the 3rd letter): up to 5 people by username or name, from any school.
  useEffect(() => {
    const s = q.trim().replace(/^@/, "");
    if (pick || s.length < 3) { setSug([]); return; }
    let live = true;
    const t = setTimeout(async () => {
      const { data } = await sb.rpc("search_people", { q: s });
      if (live) setSug((data as Person[] | null) ?? []);
    }, 220);
    return () => { live = false; clearTimeout(t); };
  }, [q, pick]); // eslint-disable-line react-hooks/exhaustive-deps

  const linkWith = (id: string) => (fs ?? []).find((f) => f.requester === id || f.addressee === id);
  async function request(id: string, label: string) {
    if (id === me) return setMsg({ ok: false, text: "That's you! Share your username with a friend instead." });
    if (linkWith(id)) return setMsg({ ok: false, text: "You're already connected, or a request is waiting." });
    const { error } = await sb.from("friendships").insert({ requester: me, addressee: id });
    if (error) return setMsg({ ok: false, text: error.message });
    tellBuddy(id);
    setQ(""); setPick(null); setSug([]);
    setMsg({ ok: true, text: `Request sent to ${label}. They'll see it in Study buddies.` });
    load();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pick) return request(pick.id, first(pick.name));
    // Typed a whole username without picking from the list: look it up exactly.
    const u = q.trim().replace(/^@/, "").toLowerCase();
    if (!u) return;
    const { data } = await sb.rpc("find_profile", { u });
    const found = (Array.isArray(data) ? data[0] : data) as { id: string; display_name: string | null; full_name: string | null } | undefined;
    if (!found) return setMsg({ ok: false, text: sug.length ? "Tap the right person in the list." : `No one has the username @${u}. Check the spelling with your friend.` });
    request(found.id, found.display_name || (found.full_name || "").split(" ")[0] || "@" + u);
  }
  async function unfriend() {
    const f = card ? (fs ?? []).find((x) => x.status === "accepted" && (x.requester === card || x.addressee === card)) : null;
    if (!f || !card) return;
    setRemoving(true);
    const { error } = await sb.from("friendships").delete().eq("id", f.id);
    setRemoving(false);
    if (error) return setMsg({ ok: false, text: "Couldn't unfriend just now. Check your connection and try again." });
    setMsg({ ok: true, text: `You and ${nm(card)} are no longer study buddies.` });
    setCard(null); setAsk(false);
    load();
  }
  async function respond(f: F, accept: boolean) {
    if (accept) { const { error } = await sb.from("friendships").update({ status: "accepted" }).eq("id", f.id); if (!error) tellBuddy(f.requester, true); }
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
  // Active buddies rise to the top: online now, then practised today, then everyone else in their usual order.
  const rank = (f: F) => (online.has(other(f)) ? 0 : today.has(other(f)) ? 1 : 2);
  const ranked = friends.slice().sort((a, b) => rank(a) - rank(b));
  const onlineNow = ranked.filter((f) => online.has(other(f)));
  const colOf = (f: F) => COLS[friends.indexOf(f) % COLS.length]; // keeps a buddy's colour when they move up
  const t = ymd(new Date()), y = ymd(new Date(Date.now() - 86400000));
  const streakOf = (id: string) => { const p = pf[id]; return p?.streak_count && (p.last_practiced_date === t || p.last_practiced_date === y) ? p.streak_count : 0; };
  // Challenges waiting for your turn come first.
  const chSorted = (challenges ?? []).slice().sort((a, b) => Number(b.status === "open" && !b.my_done) - Number(a.status === "open" && !a.my_done));
  const evText = (ev: Ev) => (ev.kind === "challenge" && ev.with_user === me ? (ev.text ?? "").replace(/^played a challenge with .+? \(/, "played a challenge with you (") : ev.text);

  return (
    <main className="pg flex flex-col gap-4" style={{ ["--pgw" as string]: "820px" }}>
      <div className="flex items-center gap-2">
        <Link href="/home" className="ib" style={{ width: 40, height: 40 }} aria-label="Back"><Icon name="chevl" size={20} sw={3} /></Link>
        <h1 className="h1" style={{ fontSize: 26 }}>Study buddies</h1>
      </div>

      <div className="card flat flex items-center gap-2" style={{ padding: "7px 8px 7px 14px", borderRadius: 16 }}>
        <p className="xs mu b8" style={{ flex: "none" }}>Your username</p>
        <p className="sm b9" style={{ flex: 1, minWidth: 0, color: "var(--grape)", ...ELLIPSIS }}>{myUser ? `@${myUser}` : "..."}</p>
        {received > 0 && <span className="xs b8 flex items-center" title={`You got ${received} cheer${received === 1 ? "" : "s"} this month`} style={{ color: "var(--grape)", gap: 3, flex: "none" }}><Icon name="heart" size={13} sw={2.6} />{received}</span>}
        <button className="chip" style={{ height: 30, fontSize: 12.5, flex: "none" }} onClick={copyName}>{copied ? "Copied" : "Copy"}</button>
      </div>

      <div style={{ position: "relative" }}>
        <form onSubmit={add} className="flex gap-2">
          <div className="relative" style={{ flex: 1 }}>
            <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
            <input className="inp" style={{ paddingLeft: 40 }} placeholder="Find a buddy by name or username" autoCapitalize="none" autoComplete="off"
              aria-autocomplete="list" aria-expanded={sug.length > 0} value={q}
              onChange={(e) => { setQ(e.target.value); setPick(null); setMsg(null); }} onKeyDown={(e) => { if (e.key === "Escape") setSug([]); }} />
          </div>
          {!pick && <button className="btn" style={{ width: 84, height: 52 }} disabled={!q.trim()}>Add</button>}
        </form>
        {sug.length > 0 && !pick && (
          <div className="card ppl-drop" role="listbox" aria-label="People">
            {sug.map((p, i) => {
              const l = linkWith(p.id);
              return (
                <button key={p.id} type="button" role="option" aria-selected={false} className="pick-row ppl-row" disabled={!!l} onClick={() => { setPick(p); setSug([]); }}>
                  <Avatar url={p.avatar_url} name={p.name} size={38} bg={COLS[i % COLS.length]} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="b8" style={{ display: "block", fontSize: 14.5, ...ELLIPSIS }}>{p.name}</span>
                    <span className="xs mu b7" style={{ display: "block", ...ELLIPSIS }}>@{p.username}{p.school ? ` · ${p.school}` : ""}{p.level ? ` · ${levelLabel(p.level)}` : ""}</span>
                  </span>
                  {l && <span className="tag" style={{ flex: "none" }}>{l.status === "accepted" ? "Buddy" : "Requested"}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {pick && (
        <div className="card flex items-center gap-3 pop" style={{ padding: 12, borderColor: "var(--p)", marginTop: -6 }}>
          <Avatar url={pick.avatar_url} name={pick.name} size={46} bg="var(--sky)" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="h3" style={{ fontSize: 16, ...ELLIPSIS }}>{pick.name}</p>
            <p className="xs mu b8" style={ELLIPSIS}>@{pick.username}{pick.school ? ` · ${pick.school}` : ""}{pick.level ? ` · ${levelLabel(pick.level)}` : ""}</p>
          </div>
          <button type="button" className="ib" style={{ width: 34, height: 34, flex: "none" }} aria-label="Not this person" onClick={() => { setPick(null); setQ(""); }}><Icon name="close" size={15} sw={3} /></button>
          <button type="button" className="btn sm2" style={{ width: "auto", padding: "0 16px", flex: "none" }} onClick={() => request(pick.id, first(pick.name))}><Icon name="plus" size={16} sw={3} />Add</button>
        </div>
      )}
      {msg && <p className="xs b8" style={{ color: msg.ok ? "var(--p)" : "var(--tail)", marginTop: -8 }}>{msg.text}</p>}

      <Link href="/leaderboard?tab=buddies" className="card flex items-center gap-3" style={{ padding: "11px 14px", background: "linear-gradient(135deg, color-mix(in srgb, var(--gold) 20%, var(--card)), var(--card) 70%)" }}>
        <div className="ico-t" style={{ background: "var(--gold)", color: "var(--ink-on-gold)" }}><Icon name="trophy" size={21} /></div>
        <div style={{ flex: 1 }}><p className="h3" style={{ fontSize: 16 }}>Leaderboard</p><p className="xs mu">See who earned the most XP this week</p></div>
        <Icon name="chev" size={18} sw={3} className="fa" />
      </Link>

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
        {onlineNow.length > 0 && (
          // Swipe sideways to see who's online. Tap someone for their profile card.
          <div style={{ marginBottom: 12 }}>
            <p className="xs b8" style={{ color: "var(--ok)", marginBottom: 8 }}>Online now · {onlineNow.length}</p>
            <div className="flex noscroll bleed" style={{ gap: 12, overflowX: "auto", paddingBottom: 2 }}>
              {onlineNow.map((f) => {
                const id = other(f);
                return (
                  <button key={f.id} className="flex flex-col items-center" style={{ width: 62, flex: "none", gap: 5 }} aria-label={`${nm(id)}, online. Open profile`} onClick={() => { setCard(id); setAsk(false); }}>
                    <span style={{ position: "relative", display: "block" }}>
                      <Avatar url={pf[id]?.avatar_url} name={nm(id)} size={54} bg={colOf(f)} />
                      <span style={{ position: "absolute", right: 0, bottom: 0, width: 15, height: 15, borderRadius: 8, border: "2.5px solid var(--bg)", background: "var(--ok)" }} />
                    </span>
                    <span className="xs b8" style={{ width: "100%", textAlign: "center", ...ELLIPSIS }}>{nm(id)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-2">
          {ranked.slice(0, allBuddies ? ranked.length : FIRST_BUDDIES).map((f) => {
            const id = other(f);
            return (
              // Tap the row for their profile card; the Challenge button goes straight to a challenge.
              <div key={f.id} className="card flex items-center gap-3" role="button" tabIndex={0} aria-label={`${nm(id)}: open profile`} style={{ padding: 10, cursor: "pointer" }}
                onClick={() => { setCard(id); setAsk(false); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCard(id); setAsk(false); } }}>
                <div style={{ position: "relative", flex: "none" }}>
                  <Avatar url={pf[id]?.avatar_url} name={nm(id)} size={40} bg={colOf(f)} />
                  {online.has(id) && <span title="Online now" style={{ position: "absolute", right: -1, bottom: -1, width: 13, height: 13, borderRadius: 7, border: "2.5px solid var(--card)", background: "var(--ok)" }} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="h3" style={{ fontSize: 15.5, ...ELLIPSIS }}>{nm(id)}{online.has(id) && <span className="xs b8" style={{ color: "var(--ok)" }}> · online</span>}</p>
                  <div className="flex gap-1 flex-wrap items-center" style={{ marginTop: 3 }}>
                    {today.has(id) ? <span className="tag g">Practised today</span> : <span className="tag">Not yet today</span>}
                    {(shared[id] ?? 0) > 0 && <span className="tag v">{shared[id]} day buddy streak</span>}
                    <span className="xs b8 flex items-center" style={{ gap: 2, marginLeft: 2 }} title={`${streakOf(id)} day streak`}><Flame size={15} muted={!streakOf(id)} />{streakOf(id)}</span>
                  </div>
                </div>
                <Link href={`/challenge/new?buddy=${id}`} className="btn grape sm2" onClick={(e) => e.stopPropagation()}
                  style={{ width: "auto", height: 34, padding: "0 12px", fontSize: 13.5, borderRadius: 12, gap: 5, flex: "none" }}>
                  <Icon name="bolt" size={15} />Challenge
                </Link>
              </div>
            );
          })}
          {ranked.length > FIRST_BUDDIES && (
            <button className="chip" style={{ margin: "2px auto", display: "flex" }} onClick={() => setAllBuddies((v) => !v)}>
              {allBuddies ? "Show less" : `See all ${ranked.length} buddies`}<Icon name={allBuddies ? "chevu" : "chevd"} size={14} sw={3} />
            </button>
          )}
          {outgoing.map((f) => (
            <div key={f.id} className="card flat flex items-center gap-3" style={{ padding: 12, opacity: 0.8 }}>
              <Icon name="clock" size={20} className="mu" />
              <p className="sm b8" style={{ flex: 1 }}>Waiting for {nm(other(f))} to accept</p>
              <button className="xs b8 mu" onClick={() => respond(f, false)}>Cancel</button>
            </div>
          ))}
        </div>
      </div>

      {challenges && challenges.length > 0 && (
        <div>
          <h2 className="h2" style={{ marginBottom: 10 }}>Challenges</h2>
          <div className="flex flex-col gap-2">
            {chSorted.slice(0, allCh ? 50 : FIRST).map((c) => {
              const yourTurn = c.status === "open" && !c.my_done;
              const won = c.status === "done" && c.winner === me, lost = c.status === "done" && c.winner && c.winner !== me;
              const label = yourTurn ? (c.i_am === "opponent" ? `${c.other_name} challenged you · ${left(c.expires_at)}` : `Finish your turn · ${left(c.expires_at)}`)
                : c.status === "open" ? `Waiting for ${c.other_name} · ${left(c.expires_at)}`
                : c.status === "done" ? `${won ? "You won" : lost ? `${c.other_name} won` : "Draw"} · ${c.my_score ?? 0}-${c.their_score ?? 0}`
                : c.status === "declined" ? `${c.i_am === "challenger" ? `${c.other_name} declined` : "You declined"}` : "Ran out of time";
              return (
                <Link key={c.id} href={`/challenge/${c.id}`} className="card flex items-center gap-3"
                  style={{ padding: "10px 12px", borderBottomWidth: 3, borderColor: yourTurn ? "var(--grape)" : undefined, background: yourTurn ? "color-mix(in srgb, var(--grape) 10%, var(--card))" : undefined }}>
                  <Avatar url={c.other_avatar} name={c.other_name} size={36} bg="var(--grape)" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="sm b8" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || "Challenge"}</p>
                    <p className="xs mu b7">{label}</p>
                  </div>
                  {yourTurn ? <span className="chip on" style={{ height: 30, fontSize: 12, borderColor: "var(--grape)", color: "var(--grape)", background: "color-mix(in srgb, var(--grape) 12%, var(--card))" }}>Play</span>
                    : <Icon name={won ? "trophy" : "chev"} size={18} sw={won ? 2.4 : 3} style={{ color: won ? "var(--gold-d)" : "var(--faint)" }} />}
                </Link>
              );
            })}
          </div>
          {challenges.length > FIRST && (
            <button className="chip" style={{ margin: "10px auto 0", display: "flex" }} onClick={() => setAllCh((v) => !v)}>
              {allCh ? "Show less" : `See all ${challenges.length} challenges`}<Icon name={allCh ? "chevu" : "chevd"} size={14} sw={3} />
            </button>
          )}
        </div>
      )}

      {friends.length > 0 && (
        <div>
          <h2 className="h2" style={{ marginBottom: 10 }}>This week</h2>
          {feed.length === 0 && <p className="mu sm">No buddy activity yet this week.</p>}
          <div className="flex flex-col gap-2">
            {feed.slice(0, allFeed ? feed.length : FIRST).map((ev) => (
              <div key={ev.id} className="card flex items-center gap-3" style={{ padding: "10px 12px", borderBottomWidth: 3 }}>
                <span className="ico-t" style={{ width: 36, height: 36, borderRadius: 12, background: ev.kind === "streak" ? "var(--gold)" : ev.kind === "essay" || ev.kind === "challenge" ? "var(--grape)" : ev.kind === "chat" ? "var(--sky)" : "var(--p)", color: "#fff" }}>
                  <Icon name={ev.kind === "streak" ? "flame" : ev.kind === "essay" ? "pencil" : ev.kind === "challenge" ? "bolt" : ev.kind === "chat" ? "spark" : "target"} size={17} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}><p className="sm"><b>{nm(ev.user_id)}</b> {evText(ev)}</p><p className="xs fa b8">{timeAgo(ev.created_at)}</p></div>
                <button className={`chip${cheered.has(ev.id) ? " on" : ""}`} style={{ height: 32 }} disabled={cheered.has(ev.id)} onClick={() => cheer(ev)}>
                  <Icon name="heart" size={14} sw={2.6} />{cheered.has(ev.id) ? "Cheered" : "Cheer"}
                </button>
              </div>
            ))}
          </div>
          {feed.length > FIRST && (
            <button className="chip" style={{ margin: "10px auto 0", display: "flex" }} onClick={() => setAllFeed((v) => !v)}>
              {allFeed ? "Show less" : `See more (${feed.length - FIRST})`}<Icon name={allFeed ? "chevu" : "chevd"} size={14} sw={3} />
            </button>
          )}
        </div>
      )}

      <BottomSheet open={!!card} onClose={() => { setCard(null); setAsk(false); }}>
        {card && (() => {
          const p = pf[card], name = nm(card), full = p?.full_name || name;
          return (
            <div className="flex flex-col items-center text-center" style={{ gap: 8 }}>
              <div style={{ position: "relative" }}>
                <Avatar url={p?.avatar_url} name={full} size={92} bg="linear-gradient(135deg, var(--grape), var(--sky))" />
                {online.has(card) && <span title="Online now" style={{ position: "absolute", right: 3, bottom: 3, width: 20, height: 20, borderRadius: 10, border: "3px solid var(--card)", background: "var(--ok)" }} />}
              </div>
              <div>
                <p className="h2">{full}</p>
                <p className="xs mu b8" style={{ marginTop: 2 }}>@{p?.username}{p?.school_short ? ` · ${p.school_short}` : ""}{p?.level ? ` · ${levelLabel(p.level)}` : ""}{online.has(card) ? " · online" : ""}</p>
              </div>
              {p?.bio ? <p className="sm" style={{ maxWidth: 360, lineHeight: 1.45 }}>{p.bio}</p> : <p className="xs fa b7">No bio yet</p>}
              <div className="flex gap-2 flex-wrap justify-center">
                <span className="tag y flex items-center" style={{ gap: 3 }}><Flame size={13} muted={!streakOf(card)} />{streakOf(card)} day streak</span>
                {(shared[card] ?? 0) > 0 && <span className="tag v">{shared[card]} day buddy streak</span>}
                {today.has(card) && <span className="tag g">Practised today</span>}
              </div>
              {!ask ? (
                <div className="flex flex-col gap-2" style={{ width: "100%", marginTop: 6 }}>
                  <Link href={`/challenge/new?buddy=${card}`} className="btn grape"><Icon name="bolt" size={18} />Challenge {name}</Link>
                  <button className="chip" style={{ alignSelf: "center", height: 36, color: "var(--tail)", borderColor: "color-mix(in srgb, var(--tail) 45%, var(--cb))" }} onClick={() => setAsk(true)}>
                    <Icon name="close" size={14} sw={3} />Unfriend
                  </button>
                </div>
              ) : (
                <div className="card flat" style={{ width: "100%", padding: 14, marginTop: 6, textAlign: "left" }}>
                  <p className="b9">Unfriend {name}?</p>
                  <p className="xs mu b7" style={{ marginTop: 4 }}>Your shared streak ends and you&apos;ll stop seeing each other&apos;s activity. {name} won&apos;t be told.</p>
                  <div className="flex gap-2" style={{ marginTop: 12 }}>
                    <button className="chip" style={{ flex: 1, height: 40 }} disabled={removing} onClick={() => setAsk(false)}>Keep</button>
                    <button className="chip" style={{ flex: 1, height: 40, color: "#fff", background: "var(--tail)", borderColor: "var(--tail)" }} disabled={removing} onClick={unfriend}>
                      {removing ? "Removing..." : "Yes, unfriend"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </BottomSheet>
    </main>
  );
}
