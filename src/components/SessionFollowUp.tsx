"use client";
import { useState } from "react";
import { BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { Kiki } from "@/components/Kiki";
import { FOLLOW, lengthText, priceText, whenText, type Booking } from "@/lib/sessions";

export type FollowSheet = "" | "moved" | "problem";

// "Did your session happen?" Both people are asked once the agreed time is over. "We moved it" and "There was a
// problem" each have their own list, and "Other" opens a box to type in.
export function FollowCard({ b, name, code, busy, onYes, onSheet }: { b: Booking; name: string; code: string; busy: boolean; onYes: () => void; onSheet: (s: FollowSheet) => void }) {
  return (
    <div className="card flex flex-col gap-2" style={{ marginTop: 12, padding: 14, borderColor: "var(--gold)" }}>
      <div className="flex items-center gap-3"><Kiki mood="wave" size={74} /><p className="h2" style={{ flex: 1 }}>Did your session happen?</p></div>
      <div className="card flat" style={{ padding: "10px 12px", borderColor: "color-mix(in srgb, var(--p) 45%, var(--cb))", background: "color-mix(in srgb, var(--p) 9%, var(--card))" }}>
        <p className="h3" style={{ fontSize: 15.5 }}>With {name} · {code}</p>
        <p className="xs mu b8" style={{ marginTop: 3 }}>{whenText(b.starts_at!)} · {lengthText(b.minutes ?? 60)} · {priceText(b.amount)}</p>
      </div>
      <button className="btn" disabled={busy} onClick={onYes}>Yes, it happened</button>
      <button className="btn sec" disabled={busy} onClick={() => onSheet("moved")}>Not yet, we moved it</button>
      <button className="btn sec" disabled={busy} onClick={() => onSheet("problem")}>There was a problem</button>
    </div>
  );
}

export function FollowSheets({ sheet, asTutor, name, busy, err, onClose, onSend, onOffer }: {
  sheet: FollowSheet; asTutor: boolean; name: string; busy: boolean; err: string; onClose: () => void;
  onSend: (body: { answer: string; why: string; text?: string; when?: string }) => void; onOffer: () => void;
}) {
  const [why, setWhy] = useState("");
  const [text, setText] = useState("");
  const [when, setWhen] = useState("");
  const [was, setWas] = useState(sheet);
  if (sheet !== was) { setWas(sheet); setWhy(""); setText(""); setWhen(""); } // a fresh list each time one opens
  if (!sheet) return null;
  const list = FOLLOW[sheet][asTutor ? "tutor" : "student"];
  const time = sheet === "moved" && why === "agreed" && !asTutor, offer = sheet === "moved" && why === "agreed" && asTutor;
  const ready = !!why && (why !== "other" || text.trim().length >= 3) && (!time || !!when);
  return (
    <BottomSheet open onClose={onClose}>
      <p className="h2">{sheet === "moved" ? "What did you agree?" : "What went wrong?"}</p>
      <p className="sm mu b7" style={{ margin: "4px 0 12px", lineHeight: 1.45 }}>{sheet === "moved" ? "Your session stays open." : "Only PassPal's team sees this. They reply within 2 days."}</p>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label={sheet === "moved" ? "What did you agree?" : "What went wrong?"}>
        {list.map(([id, label, sub]) => (
          <button key={id} role="radio" aria-checked={why === id} className="card flat ptk" data-on={why === id || undefined} style={{ ["--c" as string]: "var(--p)" }} onClick={() => setWhy(id)}>
            <span className="ptk-c rd">{why === id && <Icon name="check" size={14} sw={3.8} />}</span>
            <span style={{ flex: 1, minWidth: 0 }}><span className="sm b9" style={{ display: "block" }}>{label.replace("{name}", name)}</span>{sub && <span className="xs mu b7">{sub.replace("{name}", name)}</span>}</span>
          </button>
        ))}
      </div>
      {why === "other" && (
        <textarea className="inp" autoFocus style={{ minHeight: 100, marginTop: 10 }} maxLength={500} aria-label="What happened?" placeholder={sheet === "moved" ? "Type what you agreed" : "Type what happened"} value={text} onChange={(e) => setText(e.target.value)} />
      )}
      {time && <label style={{ display: "block", marginTop: 10 }}><p className="xs mu b8" style={{ marginBottom: 6 }}>The new date and time</p>
        <input className="inp" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>}
      {err && <p className="xs b8" style={{ color: "var(--tail)", marginTop: 8 }}>{err}</p>}
      <button className="btn" style={{ marginTop: 14 }} disabled={busy || !ready} onClick={() => (offer ? onOffer() : onSend({ answer: sheet, why, ...(why === "other" ? { text: text.trim() } : {}), ...(time ? { when: new Date(when).toISOString() } : {}) }))}>
        {busy ? "Sending..." : offer ? "Next: set the new time" : "Send"}</button>
    </BottomSheet>
  );
}
