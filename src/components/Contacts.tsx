"use client";
import { Icon } from "./Icon";
import {
  hostOf, igLink, normPhone, prettyPhone, telLink, tgLink, waLink,
  type ContactForm, type Contacts,
} from "@/lib/contacts";

// The contact boxes (Edit profile, Become a tutor). WhatsApp is just the number: PassPal makes the link.
export function ContactFields({ value: f, onChange, title = "Contact details", note }: { value: ContactForm; onChange: (f: ContactForm) => void; title?: string; note?: string }) {
  const set = (k: keyof ContactForm) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...f, [k]: e.target.value });
  const wa = normPhone(f.whatsapp);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="h3">{title}</p>
        <p className="xs mu b7 flex gap-1" style={{ marginTop: 4, lineHeight: 1.45 }}>
          <Icon name="lock" size={13} sw={2.6} style={{ marginTop: 1 }} />
          <span>{note ?? "Private. Only shared with a tutor and the student in a session request, after the tutor accepts it."}</span>
        </p>
      </div>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>WhatsApp number</p>
        <Boxed icon="wa" color="#1DA851"><input className="inp" style={{ paddingLeft: 44 }} inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={f.whatsapp} onChange={set("whatsapp")} /></Boxed>
        {f.whatsapp.trim() && (wa
          ? <p className="xs b8" style={{ marginTop: 6, color: "var(--p)" }}><Icon name="check" size={12} sw={3.2} style={{ display: "inline-block", verticalAlign: -2 }} /> Opens a WhatsApp chat with {prettyPhone(wa)}</p>
          : <p className="xs b8" style={{ marginTop: 6, color: "var(--tail)" }}>Type it like 0803 123 4567 (or with + and the country code).</p>)}
      </label>
      <button type="button" className={`chip${f.sameAsWa ? " on" : ""}`} style={{ alignSelf: "flex-start" }} aria-pressed={f.sameAsWa} onClick={() => onChange({ ...f, sameAsWa: !f.sameAsWa })}>
        <Icon name={f.sameAsWa ? "check" : "plus"} size={14} sw={3} />Calls on the same number
      </button>
      {!f.sameAsWa && (
        <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Phone number for calls</p>
          <Boxed icon="call"><input className="inp" style={{ paddingLeft: 44 }} inputMode="tel" placeholder="0803 123 4567" value={f.phone} onChange={set("phone")} /></Boxed></label>
      )}
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Telegram (optional)</p>
        <Boxed icon="tg" color="#229ED9"><input className="inp" style={{ paddingLeft: 44 }} autoCapitalize="none" autoCorrect="off" placeholder="@username" value={f.telegram} onChange={set("telegram")} /></Boxed></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Instagram (optional)</p>
        <Boxed icon="ig" color="#D62976"><input className="inp" style={{ paddingLeft: 44 }} autoCapitalize="none" autoCorrect="off" placeholder="@username" value={f.instagram} onChange={set("instagram")} /></Boxed></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>One other link (optional)</p>
        <Boxed icon="link"><input className="inp" style={{ paddingLeft: 44 }} inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="TikTok, X, LinkedIn or a website" value={f.other} onChange={set("other")} /></Boxed></label>
    </div>
  );
}

function Boxed({ icon, color, children }: { icon: string; color?: string; children: React.ReactNode }) {
  return (
    <div style={{ position: "relative" }}>
      <Icon name={icon} size={20} style={{ position: "absolute", left: 14, top: 16, color: color ?? "var(--muted)", pointerEvents: "none" }} />
      {children}
    </div>
  );
}

// Tap-to-contact buttons, shown once a session is accepted. The numbers are written out too, in case the
// phone has no WhatsApp.
export function ContactButtons({ c, waText }: { c: Contacts; waText?: string }) {
  const out = { target: "_blank", rel: "noopener noreferrer" } as const;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2 flex-wrap">
        {c.whatsapp && <a className="cbtn" href={waLink(c.whatsapp, waText)} {...out} style={{ background: "#25D366", color: "#fff", borderColor: "#1DA851" }}><Icon name="wa" size={18} />WhatsApp</a>}
        {c.phone && <a className="cbtn" href={telLink(c.phone)}><Icon name="call" size={17} />Call</a>}
        {c.telegram && <a className="cbtn" href={tgLink(c.telegram)} {...out} style={{ background: "#229ED9", color: "#fff", borderColor: "#1A86BA" }}><Icon name="tg" size={17} />Telegram</a>}
        {c.instagram && <a className="cbtn" href={igLink(c.instagram)} {...out} style={{ background: "linear-gradient(45deg,#F9A13A,#D62976 55%,#962FBF)", color: "#fff", borderColor: "#A3236A" }}><Icon name="ig" size={17} />Instagram</a>}
        {c.other_url && <a className="cbtn" href={c.other_url} {...out}><Icon name="link" size={17} />{hostOf(c.other_url)}</a>}
      </div>
      {(c.whatsapp || c.phone) && (
        <p className="xs mu b7" style={{ userSelect: "text" }}>
          {c.whatsapp && <span style={{ whiteSpace: "nowrap" }}>WhatsApp {prettyPhone(c.whatsapp)}</span>}
          {c.phone && c.phone !== c.whatsapp && <>{c.whatsapp ? " · " : ""}<span style={{ whiteSpace: "nowrap" }}>Calls {prettyPhone(c.phone)}</span></>}
          {c.telegram && <> · <span style={{ whiteSpace: "nowrap" }}>Telegram @{c.telegram}</span></>}
        </p>
      )}
    </div>
  );
}
