import "server-only";

// Server only: Premium receipts and the email fallback for unread tutor chats, sent through ZeptoMail (the service that already sends
// PassPal's sign-in emails). With no ZEPTOMAIL_TOKEN set, nothing is sent and phone notifications carry on alone.
// scripts/test-paystack.mjs points ZEPTOMAIL_API_URL at a pretend ZeptoMail; a real build ignores it.
const API = (process.env.NODE_ENV !== "production" && process.env.ZEPTOMAIL_API_URL) || "https://api.zeptomail.com";
// ZeptoMail shows the key with "Zoho-enczapikey" in front, and it often gets copied too.
const token = () => (process.env.ZEPTOMAIL_TOKEN ?? "").trim().replace(/^zoho-enczapikey\s+/i, "");
export const emailOn = () => !!token();

// `html` is the designed version; mail apps that can't show it use `text`. Pictures are used in it as <img src="cid:...">.
type Extra = { html?: string; pictures?: { cid: string; name: string; png: Buffer }[] };
export async function sendEmail(to: string, subject: string, text: string, { html, pictures }: Extra = {}) {
  if (!emailOn()) return false;
  const res = await fetch(`${API}/v1.1/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Zoho-enczapikey ${token()}` },
    body: JSON.stringify({ from: { address: "noreply@passpal.ng", name: "PassPal" }, to: [{ email_address: { address: to } }], subject, textbody: text,
      ...(html ? { htmlbody: html } : {}),
      ...(pictures?.length ? { inline_images: pictures.map((p) => ({ cid: p.cid, name: p.name, mime_type: "image/png", content: p.png.toString("base64") })) } : {}) }),
  }).catch(() => null);
  // Only ZeptoMail's own error code goes in the log: never the address, the key or the email.
  if (!res?.ok) console.error("email not sent:", res?.status ?? "no answer", await res?.json().then((b) => [b?.error?.code, b?.error?.details?.[0]?.code].filter(Boolean).join(" ")).catch(() => "") ?? "");
  return !!res?.ok;
}
