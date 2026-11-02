import "server-only";

// Server only: the email fallback for unread tutor chats, sent through ZeptoMail (the service that already sends
// PassPal's sign-in emails). With no ZEPTOMAIL_TOKEN set, nothing is sent and phone notifications carry on alone.
export const emailOn = () => !!process.env.ZEPTOMAIL_TOKEN;

export async function sendEmail(to: string, subject: string, text: string) {
  if (!emailOn()) return false;
  const res = await fetch("https://api.zeptomail.com/v1.1/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Zoho-enczapikey ${process.env.ZEPTOMAIL_TOKEN}` },
    body: JSON.stringify({ from: { address: "noreply@passpal.ng", name: "PassPal" }, to: [{ email_address: { address: to } }], subject, textbody: text }),
  }).catch(() => null);
  return !!res?.ok;
}
