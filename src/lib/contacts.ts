import type { SupabaseClient } from "@supabase/supabase-js";

// Contact details (WhatsApp, phone, Telegram, Instagram, one other link). A student fills them once in Edit
// profile; tutors fill the same ones when they apply. Nobody else sees them until a tutor accepts a session
// request: then the tutor and the student can see each other's (the database enforces this).
export type Contacts = { whatsapp: string | null; phone: string | null; telegram: string | null; instagram: string | null; other_url: string | null };
export type ContactForm = { whatsapp: string; phone: string; sameAsWa: boolean; telegram: string; instagram: string; other: string };
export const NO_CONTACTS: Contacts = { whatsapp: null, phone: null, telegram: null, instagram: null, other_url: null };
export const EMPTY_FORM: ContactForm = { whatsapp: "", phone: "", sameAsWa: true, telegram: "", instagram: "", other: "" };

// Numbers are kept in international form. Nigerian numbers can be typed the usual way:
// 0803 123 4567, 803 123 4567, 234 803..., +234 0803... all become +2348031234567. Foreign numbers need their +.
// Returns null for an empty box and undefined for something that isn't a phone number.
export function normPhone(raw: string): string | null | undefined {
  let d = raw.trim().replace(/[\s\-().]/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (/^\+2340\d{10}$/.test(d)) d = "+234" + d.slice(5);
  if (d.startsWith("+")) return /^\+[1-9]\d{7,14}$/.test(d) ? d : undefined;
  if (!/^\d+$/.test(d)) return undefined;
  if (/^234\d{10}$/.test(d)) return "+" + d;
  if (/^0[789]\d{9}$/.test(d)) return "+234" + d.slice(1);
  if (/^[789]\d{9}$/.test(d)) return "+234" + d;
  return undefined;
}

// "+2348031234567" -> "+234 803 123 4567" (other countries stay as they are).
export function prettyPhone(n: string) {
  const m = n.match(/^\+234(\d{3})(\d{3})(\d{4})$/);
  return m ? `+234 ${m[1]} ${m[2]} ${m[3]}` : n;
}
// Shown in the box when editing: Nigerian numbers the way people write them (0803 123 4567).
export function localPhone(n: string | null) {
  if (!n) return "";
  const m = n.match(/^\+234(\d{3})(\d{3})(\d{4})$/);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : n;
}

// Usernames can be pasted as @name or as a whole link (t.me/name, instagram.com/name/).
function normHandle(raw: string, hosts: string[], re: RegExp): string | null | undefined {
  let s = raw.trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  for (const h of hosts) if (s.toLowerCase().startsWith(h + "/")) s = s.slice(h.length + 1);
  s = s.replace(/^@/, "").replace(/[/?#].*$/, "");
  return re.test(s) ? s : undefined;
}
export const normTelegram = (s: string) => normHandle(s, ["t.me", "telegram.me"], /^[A-Za-z0-9_]{3,32}$/);
export const normInstagram = (s: string) => normHandle(s, ["instagram.com", "instagr.am"], /^[A-Za-z0-9_.]{1,30}$/);
// Any other link (TikTok, X, LinkedIn, a website). Only https links, so nothing odd can hide in it.
export function normUrl(raw: string): string | null | undefined {
  let s = raw.trim();
  if (!s) return null;
  if (/^http:\/\//i.test(s)) s = "https://" + s.slice(7);
  else if (!/^https:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || !u.hostname.includes(".") || /\s/.test(s) || s.length > 300) return undefined;
    return u.href;
  } catch { return undefined; }
}

export const waLink = (n: string, text?: string) => `https://wa.me/${n.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const telLink = (n: string) => `tel:${n}`;
export const tgLink = (u: string) => `https://t.me/${u}`;
export const igLink = (u: string) => `https://instagram.com/${u}`;
export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
export const hasContact = (c: Contacts | null | undefined) => !!c && !!(c.whatsapp || c.phone || c.telegram || c.instagram || c.other_url);

export function toForm(c: Contacts | null): ContactForm {
  if (!c) return EMPTY_FORM;
  return { whatsapp: localPhone(c.whatsapp), phone: c.phone && c.phone !== c.whatsapp ? localPhone(c.phone) : "",
    sameAsWa: !c.phone || c.phone === c.whatsapp, telegram: c.telegram ? "@" + c.telegram : "", instagram: c.instagram ? "@" + c.instagram : "", other: c.other_url ?? "" };
}

// Checks the boxes and turns them into what's stored, or says what to fix.
export function fromForm(f: ContactForm): { ok: Contacts } | { error: string } {
  const whatsapp = normPhone(f.whatsapp);
  if (whatsapp === undefined) return { error: "That WhatsApp number doesn't look right. Type it like 0803 123 4567." };
  const phone = f.sameAsWa ? whatsapp : normPhone(f.phone);
  if (phone === undefined) return { error: "That phone number doesn't look right. Type it like 0803 123 4567." };
  const telegram = normTelegram(f.telegram);
  if (telegram === undefined) return { error: "That Telegram username doesn't look right. Usernames are letters, numbers and _." };
  const instagram = normInstagram(f.instagram);
  if (instagram === undefined) return { error: "That Instagram username doesn't look right." };
  const other_url = normUrl(f.other);
  if (other_url === undefined) return { error: "That other link doesn't look right. Paste the full link, like tiktok.com/@you." };
  return { ok: { whatsapp, phone, telegram, instagram, other_url } };
}

// null = none saved (or, for someone else, not shared with you). Throws if they couldn't be loaded, so a
// page never mistakes a failed load for "no details" and saves empty boxes over real ones.
export async function loadContacts(sb: SupabaseClient, userId: string): Promise<Contacts | null> {
  const { data, error } = await sb.from("profile_contacts").select("whatsapp,phone,telegram,instagram,other_url").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return (data as Contacts | null) ?? null;
}
// Saves just your WhatsApp number (from the request sheet), leaving your other details as they are. The call
// number is set to the same one only when you have none. Returns an error message, or "" when saved.
export async function saveWhatsApp(sb: SupabaseClient, userId: string, whatsapp: string, alsoPhone: boolean): Promise<string> {
  const { error } = await sb.from("profile_contacts").upsert({ user_id: userId, whatsapp, ...(alsoPhone ? { phone: whatsapp } : {}), updated_at: new Date().toISOString() });
  return error ? "Couldn't save your WhatsApp number. Check your connection and try again." : "";
}
// Saves your own details (an all-empty form removes them). Returns an error message, or "" when saved.
export async function saveContacts(sb: SupabaseClient, userId: string, c: Contacts): Promise<string> {
  const { error } = hasContact(c)
    ? await sb.from("profile_contacts").upsert({ user_id: userId, ...c, updated_at: new Date().toISOString() })
    : await sb.from("profile_contacts").delete().eq("user_id", userId);
  return error ? "Couldn't save your contact details. Check your connection and try again." : "";
}
