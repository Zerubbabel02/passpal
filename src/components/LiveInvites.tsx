"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { channel, liveAuth } from "@/lib/live";
import { syncPush } from "@/lib/pushClient";
import { buzz, ring } from "@/lib/sound";
import { Avatar } from "./Kiki";
import { Icon } from "./Icon";

type Call = { challengeId: string; name: string; avatar: string | null; title: string; n: number };
type Banner = { key: number; title: string; body: string; url: string };
type Push = { kind?: string; title?: string; body?: string; url?: string; challengeId?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const RING_SECONDS = 45;

// Runs while a student is signed in. It:
// - shows them as "online now" to their buddies, and tells the server (which may ping buddies' phones);
// - rings with a full-screen "incoming challenge" (Accept / Decline) when a buddy starts a live challenge,
//   whether the invite comes over the live connection or as a phone notification while PassPal is open;
// - drops down a banner for other notifications that arrive while PassPal is open (results, buddy online...).
export default function LiveInvites({ userId }: { userId: string }) {
  const router = useRouter();
  const path = usePathname();
  const pathRef = useRef(path);
  const [call, setCall] = useState<Call | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const seen = useRef(new Set<string>());

  useEffect(() => { pathRef.current = path; }, [path]);

  // An invite is only a hint: look the challenge up, and ring only for a real, open challenge for this student.
  const ringFor = useCallback(async (cid: unknown) => {
    if (typeof cid !== "string" || !UUID.test(cid) || seen.current.has(cid)) return;
    seen.current.add(cid);
    const { data } = await createClient().rpc("challenge_get", { p_id: cid });
    const g = data as { i_am?: string; status?: string; title?: string | null; n?: number; me?: { done?: boolean; started?: boolean }; them?: { name?: string; avatar_url?: string | null } } | null;
    if (!g || g.i_am !== "opponent" || g.status !== "open" || g.me?.done || g.me?.started) return;
    if (pathRef.current.startsWith(`/challenge/${cid}`)) return;
    setCall({ challengeId: cid, name: g.them?.name || "A buddy", avatar: g.them?.avatar_url ?? null, title: g.title || "", n: g.n ?? 0 });
  }, []);

  const show = useCallback((d: Push) => {
    if (d.kind === "invite") { ringFor(d.challengeId); return; }
    // Don't announce a challenge on the very page that's showing it.
    if (d.challengeId && pathRef.current.startsWith(`/challenge/${d.challengeId}`)) return;
    setBanner({ key: Date.now(), title: String(d.title ?? "PassPal"), body: String(d.body ?? ""), url: String(d.url ?? "/home") });
  }, [ringFor]);

  // Live connection: presence on our own channel (the green dot buddies see) and live invites.
  useEffect(() => {
    const sb = createClient();
    let ch: ReturnType<typeof channel> | null = null;
    let stopped = false;
    liveAuth(sb).then(async () => {
      if (stopped) return;
      const old = sb.getChannels().find((c) => c.topic === `realtime:user:${userId}`);
      if (old) await sb.removeChannel(old);
      if (stopped) return;
      ch = channel(sb, `user:${userId}`, userId);
      ch.on("broadcast", { event: "invite" }, ({ payload }) => ringFor((payload as { challengeId?: unknown } | null)?.challengeId));
      // "Tell buddies when I'm online" off hides the green dot too. Live invites still arrive either way.
      ch.subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        const { data } = await sb.from("profiles").select("share_online").eq("id", userId).maybeSingle();
        if (data?.share_online !== false) ch?.track({ at: Date.now() });
      });
    });
    return () => { stopped = true; if (ch) sb.removeChannel(ch); };
  }, [userId, ringFor]);

  // Phone notifications that arrive while PassPal is open, and taps on notifications (open this page).
  useEffect(() => {
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMsg = (e: MessageEvent) => {
      const m = e.data as { type?: string; data?: Push; url?: string } | null;
      if (m?.type === "pp-push" && m.data) show(m.data);
      if (m?.type === "pp-open" && m.url) { const u = new URL(m.url, location.origin); router.push(u.pathname + u.search); }
    };
    sw.addEventListener("message", onMsg);
    return () => sw.removeEventListener("message", onMsg);
  }, [show, router]);

  // "I'm here" to the server, when PassPal opens and every 10 minutes while it's on screen: it remembers when
  // the student was last active, and tells buddies' phones when they come back after an hour or more away.
  // Also keeps this device's notifications pointed at whoever is signed in.
  useEffect(() => {
    syncPush();
    const ping = () => {
      if (document.visibilityState !== "visible") return;
      try {
        const k = `pp-online-${userId}`, last = Number(localStorage.getItem(k) || 0);
        if (Date.now() - last < 9 * 60000) return;
        localStorage.setItem(k, String(Date.now()));
      } catch {}
      fetch("/api/presence", { method: "POST" }).catch(() => {});
    };
    ping();
    const t = setInterval(ping, 10 * 60000);
    document.addEventListener("visibilitychange", ping);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", ping); };
  }, [userId]);

  // Ringing: vibrate and trill every few seconds; give up after RING_SECONDS (the challenge stays in Buddies).
  useEffect(() => {
    if (!call) return;
    const tick = () => { buzz([600, 250, 600]); ring(); };
    tick();
    const t = setInterval(tick, 2600);
    const stop = setTimeout(() => {
      setCall(null);
      setBanner({ key: Date.now(), title: `Missed challenge from ${call.name}`, body: "You can still play your turn from Study buddies.", url: `/challenge/${call.challengeId}` });
    }, RING_SECONDS * 1000);
    return () => { clearInterval(t); clearTimeout(stop); buzz(0); };
  }, [call]);

  // Banners slide away by themselves.
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 7000);
    return () => clearTimeout(t);
  }, [banner]);

  function accept() {
    if (!call) return;
    const id = call.challengeId;
    setCall(null);
    router.push(`/challenge/${id}?live=1`);
  }
  function decline() {
    if (!call) return;
    const id = call.challengeId;
    setCall(null);
    fetch("/api/challenge/decline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
  }

  return (
    <>
      {call && (
        <>
          <div className="callbg" />
          <div className="callscr" role="alertdialog" aria-label={`${call.name} is challenging you`}>
            <div className="flex flex-col items-center text-center">
              <span className="xs b9" style={{ letterSpacing: 1, opacity: 0.8 }}>⚡ LIVE CHALLENGE</span>
              <div className="ringwrap" style={{ marginTop: 34 }}>
                <Avatar url={call.avatar} name={call.name} size={120} bg="linear-gradient(135deg, var(--grape), var(--sky))" />
              </div>
              <p className="f" style={{ fontSize: 30, fontWeight: 700, marginTop: 26, lineHeight: 1.1 }}>{call.name}</p>
              <p className="b8" style={{ marginTop: 6, opacity: 0.85 }}>is challenging you to a quiz race</p>
              <p className="sm b7" style={{ marginTop: 10, opacity: 0.7 }}>{call.n ? `${call.n} questions` : ""}{call.title ? `${call.n ? " · " : ""}${call.title}` : ""}</p>
            </div>
            <div className="flex w-full justify-around" style={{ maxWidth: 320 }}>
              <div className="flex flex-col items-center gap-2">
                <button className="callbtn no" onClick={decline} aria-label="Decline"><Icon name="close" size={34} sw={3.2} /></button>
                <span className="sm b8">Decline</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <button className="callbtn yes" onClick={accept} aria-label="Accept"><Icon name="bolt" size={34} sw={2.6} /></button>
                <span className="sm b8">Accept</span>
              </div>
            </div>
          </div>
        </>
      )}
      {banner && (
        <div key={banner.key} className="toast" role="status">
          <button className="card flex items-center gap-3" style={{ padding: "10px 12px", width: "100%", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))" }}
            onClick={() => { setBanner(null); router.push(banner.url); }}>
            <span className="ico-t" style={{ width: 38, height: 38, borderRadius: 12, background: "var(--p)", color: "var(--onp)" }}><Icon name="bell" size={19} /></span>
            <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <span className="h3" style={{ fontSize: 15, display: "block" }}>{banner.title}</span>
              {banner.body && <span className="xs mu b7" style={{ display: "block", marginTop: 2 }}>{banner.body}</span>}
            </span>
            <span className="fa" role="button" aria-label="Dismiss" onClick={(e) => { e.stopPropagation(); setBanner(null); }}><Icon name="close" size={18} sw={2.8} /></span>
          </button>
        </div>
      )}
    </>
  );
}
