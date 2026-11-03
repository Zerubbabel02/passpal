"use client";
import { BottomSheet } from "./Sheet";

// Notifications are blocked: only the phone or browser can unblock them, so this says where.
export default function PushBlocked({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose}>
      <p className="h2" style={{ marginBottom: 8 }}>Notifications are blocked</p>
      <p className="sm mu b7" style={{ lineHeight: 1.5 }}>Only your phone or browser can unblock them:</p>
      <ul className="sm b7" style={{ margin: "10px 0 0", paddingLeft: 18, lineHeight: 1.6 }}>
        <li><b>Installed app (Android):</b> press and hold the PassPal icon, tap App info, then Notifications, and allow them.</li>
        <li><b>Chrome:</b> tap the icon left of the address, then Permissions (or Site settings), then Notifications: Allow.</li>
        <li><b>iPhone:</b> Settings, then Notifications, then PassPal: Allow.</li>
      </ul>
      <p className="xs mu" style={{ marginTop: 10 }}>Then come back and turn notifications on again.</p>
      <button className="btn" style={{ marginTop: 16 }} onClick={onClose}>Got it</button>
    </BottomSheet>
  );
}
