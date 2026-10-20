"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { enablePush, pushState } from "@/lib/pushClient";

// A one-time nudge on Home: "Turn on notifications". Only while the browser hasn't been asked yet,
// and never again once dismissed. (Settings > Notifications always has the switch.)
export default function NotifyTip() {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    try { if (localStorage.getItem("pp-notify-tip")) return; } catch {}
    pushState().then((s) => setShow(s === "off" && typeof Notification !== "undefined" && Notification.permission === "default"));
  }, []);
  if (!show) return null;
  const hide = () => { try { localStorage.setItem("pp-notify-tip", "1"); } catch {} setShow(false); };
  async function turnOn() {
    const s = await enablePush();
    if (s === "on") { setMsg("Done! You'll hear about challenges, buddies and your streak."); setTimeout(hide, 2500); }
    else if (s === "blocked") { setMsg("Notifications are blocked. You can allow them later in Settings."); setTimeout(hide, 3500); }
    else setMsg("Not turned on. You can do it any time in Settings.");
  }
  return (
    <div className="card flex items-center gap-3 pop" style={{ marginTop: 14, padding: "12px 14px", borderColor: "color-mix(in srgb, var(--tail) 45%, var(--cb))" }}>
      <div className="ico-t" style={{ background: "var(--tail)", color: "#fff" }}><Icon name="bell" size={22} /></div>
      <button onClick={turnOn} style={{ flex: 1, textAlign: "left" }}>
        <p className="h3" style={{ fontSize: 15.5 }}>Never miss a challenge</p>
        <p className="xs mu">{msg || "Turn on notifications for buddy challenges and streak reminders."}</p>
      </button>
      <button className="fa" onClick={hide} aria-label="Not now"><Icon name="close" size={20} sw={2.8} /></button>
    </div>
  );
}
