// Tutor sessions and their chat: shared by the pages and the server (no secrets here).

export type Booking = {
  id: string; student_id: string; tutor_id: string; course_id: string | null; status: string; amount: number | null; created_at: string;
  mode: string | null; preferred_at: string | null; expires_at: string | null; agreed_at: string | null; starts_at: string | null; minutes: number | null; place: string | null;
  done_at: string | null; confirmed_at: string | null; chat_locked_at: string | null; meet_url: string | null;
  courses?: { code: string } | { code: string }[] | null;
};
export const BOOKING_COLS = "id,student_id,tutor_id,course_id,status,amount,created_at,mode,preferred_at,expires_at,agreed_at,starts_at,minutes,place,done_at,confirmed_at,chat_locked_at,meet_url";

export type Offer = { id: string; booking_id: string; starts_at: string; minutes: number; mode: string; place: string | null; amount: number; status: string; created_at: string };
export type ChatMessage = { id: string; booking_id: string; sender_id: string | null; kind: string; body: string | null; masked: boolean; offer_id: string | null; handout_id: string | null; set_id: string | null; created_at: string };

export const STATUS: Record<string, [string, string]> = {
  requested: ["Request open", "y"], accepted: ["Agreed", "g"], declined: ["Declined", "r"], completed: ["Done", "s"], cancelled: ["Cancelled", ""], expired: ["Expired", ""],
};

const HOUR = 3600000;
export const CHAT_AFTER_DONE_MS = 48 * HOUR;
export const RATE_WINDOW_MS = 7 * 24 * HOUR;
export const JOIN_BEFORE_MS = 10 * 60000;   // the Join button appears 10 minutes before the start
export const ROOM_AFTER_MS = 30 * 60000;    // the room closes 30 minutes after the agreed end
export const MAX_OPEN_REQUESTS = 5;
export const MAX_MESSAGES_PER_MINUTE = 15;

// May people still write in this chat?
export function chatOpen(b: Pick<Booking, "status" | "chat_locked_at" | "expires_at" | "done_at">, now = Date.now()) {
  if (b.chat_locked_at) return false;
  if (b.status === "requested") return !b.expires_at || Date.parse(b.expires_at) > now;
  if (b.status === "accepted") return true;
  if (b.status === "completed") return !!b.done_at && now - Date.parse(b.done_at) < CHAT_AFTER_DONE_MS;
  return false;
}

export function sessionEnd(b: Pick<Booking, "starts_at" | "minutes">) {
  return b.starts_at ? Date.parse(b.starts_at) + (b.minutes ?? 60) * 60000 : 0;
}
export const sessionOver = (b: Pick<Booking, "status" | "starts_at" | "minutes">, now = Date.now()) => b.status === "accepted" && !!b.starts_at && sessionEnd(b) <= now;

// "Did your session happen?" (components/SessionFollowUp.tsx): what each person can say. [id, words, small line]
// self = the person answering couldn't make it. The student's and the tutor's lists are different on purpose.
type Choice = [id: string, label: string, sub?: string];
export const FOLLOW: Record<"moved" | "problem", Record<"student" | "tutor", Choice[]>> = {
  moved: {
    student: [["agreed", "We agreed a new time", "{name} gets your time in the chat"], ["later", "We haven't picked a time yet", "We'll ask you both again in 3 days"], ["off", "We don't need it any more", "This cancels the session"], ["other", "Other", "Type what you agreed"]],
    tutor: [["agreed", "We agreed a new time", "Send {name} an offer with it"], ["later", "We haven't picked a time yet", "We'll ask you both again in 3 days"], ["other", "Other", "Type what you agreed"]],
  },
  problem: {
    student: [["no_show", "{name} didn't come"], ["self", "I couldn't make it", "We'll tell {name} in the chat, so you can pick a new time"], ["tech", "The call or network didn't work"], ["short", "It ended too early"], ["other", "Other", "Type what happened"]],
    tutor: [["no_show", "{name} didn't come"], ["self", "I couldn't make it", "We'll tell {name} in the chat, so you can pick a new time"], ["tech", "The call or network didn't work"], ["other", "Other", "Type what happened"]],
  },
};
export const ASK_AFTER_MS = 2 * HOUR;       // both people are asked 2 hours after the agreed end
export const ASK_AGAIN_MS = 3 * 24 * HOUR;  // "we moved it": asked again after this
export const NO_ANSWER_MS = 48 * HOUR;      // nobody answered: the admin decides

// Online rooms open from 10 minutes before the start until 30 minutes after the agreed end.
export function roomWindowOpen(b: Pick<Booking, "starts_at" | "minutes">, now = Date.now()) {
  return !!b.starts_at && now >= Date.parse(b.starts_at) - JOIN_BEFORE_MS && now <= sessionEnd(b) + ROOM_AFTER_MS;
}
// When the call can be joined and when it closes, for telling people in advance.
export const roomTimes = (b: Pick<Booking, "starts_at" | "minutes">) => ({ joinFrom: Date.parse(b.starts_at ?? "") - JOIN_BEFORE_MS, closesAt: sessionEnd(b) + ROOM_AFTER_MS });

// A request now carries the day, time and length, priced from the tutor's rate, so the tutor can accept it as it is.
// Older requests have no length and still go through an offer.
export const REQUEST_LENGTHS = [60, 90, 120];
export const requestPrice = (rate: number | null | undefined, minutes: number) => Math.round(((rate ?? 0) * minutes) / 60);
// An offer can't cost more than the rate the student saw when they asked (or agreed since) × its length; only discounts.
// A raise has to go on the tutor's listing, where students see it before they ask. A null rate shows as Free.
export const bookingRate = (b: Pick<Booking, "amount" | "minutes">) => (b.minutes ? ((b.amount ?? 0) * 60) / b.minutes : b.amount ?? 0);
export const maxPrice = (b: Pick<Booking, "amount" | "minutes">, minutes: number) => requestPrice(bookingRate(b), minutes);
export const hasRequestedTime = (b: Pick<Booking, "status" | "preferred_at" | "minutes">) => b.status === "requested" && !!b.preferred_at && !!b.minutes;

const DATE_LIKE = /^\d{1,2}[-.]\d{1,2}[-.]\d{2,4}$/;
// Conversations stay in the app: numbers, links, emails and @usernames are hidden before a message is saved, so the
// original is never stored. It won't catch everything, and it isn't meant to catch course codes, times or dates.
export function maskContacts(text: string) {
  const dots = "•••";
  const before = text;
  const out = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, dots)
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, dots)
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|ng|org|net|me|io|co|ly|app|gg|link|to|be|edu|info|xyz)\b(?:\/\S*)?/gi, dots)
    .replace(/(^|[\s(:])@[a-z0-9_.]{3,}/gi, `$1${dots}`)
    .replace(/\+?\d(?:[\s().\-_]{0,3}\d){6,}/g, (m) => (DATE_LIKE.test(m) ? m : dots))
    .replace(/\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b[\s,.-]*){6,}/gi, `${dots} `);
  return { text: out, masked: out !== before };
}
export const hasContactInfo = (text: string) => maskContacts(text).masked;

// A Google Meet link, and nothing else. Returns the clean link, or null.
export function meetLink(raw: string) {
  const m = raw.trim().match(/^(?:https:\/\/)?meet\.google\.com\/([a-z0-9-]{3,40})(?:\?\S*)?$/i);
  return m ? `https://meet.google.com/${m[1].toLowerCase()}` : null;
}

// Always Nigerian time (WAT): the server runs on UTC, and it writes the "Session agreed" notes, notifications and reminders.
export const whenText = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
export const clockText = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
export const lengthText =(mins: number) => (mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60}` : ""}`);
export const modeText = (m: string | null) => (m === "online" ? "Online" : m === "in_person" ? "In person" : "");
export const priceText = (n: number | null | undefined) => (n ? `₦${n.toLocaleString()}` : "Free");
export function replyText(mins: number) {
  if (mins < 60) return "Usually replies within an hour";
  if (mins < 60 * 24) { const h = Math.round(mins / 60); return `Usually replies in about ${h} hour${h === 1 ? "" : "s"}`; }
  const d = Math.round(mins / (60 * 24));
  return `Usually replies in about ${d} day${d === 1 ? "" : "s"}`;
}

export type TutorStats = { tutor_id: string; ratings: number; average: number | null; stars: number[] | null; sessions: number; completed_pct: number | null; satisfied_pct: number | null; reply_minutes: number | null; score: number };
