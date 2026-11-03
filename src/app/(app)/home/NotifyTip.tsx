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
    if (s === "on") { setMsg("Done! Notifications are on."); setTimeout(hide, 2500); }
    else if (s === "blocked") { setMsg("Blocked. Allow them in Settings."); setTimeout(hide, 3500); }
    else setMsg("Not on. Try again in Settings.");
  }
  return (
    <div className="card hm-nt" style={{ ["--c" as string]: "var(--tail)" }}>
      <span className="ico-t" style={{ background: "var(--tail)", color: "#fff" }}><Icon name="bell" size={19} /></span>
      <button onClick={turnOn} className="hm-nt-t">
        <span className="h3">Never miss a challenge</span>
        <span className="xs mu b7">{msg || "Turn on notifications"}</span>
      </button>
      <button className="hm-x fa" onClick={hide} aria-label="Not now"><Icon name="close" size={15} sw={3} /></button>
    </div>
  );
}
