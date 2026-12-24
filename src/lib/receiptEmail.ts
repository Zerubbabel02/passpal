import type { Receipt } from "@/lib/receiptImage";

// The receipt email. Tables and inline styles, because Gmail and Outlook ignore most modern CSS. The details are
// written as text too, so it still works as a receipt when the student's email app hides pictures.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const FONT = "font-family:Nunito,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const LINK = "https://passpal.ng/me/premium";

export function receiptEmail(r: Receipt, picture: boolean) {
  const rows = [["Pass", `${r.passName}${r.days ? ` (${r.days} days)` : ""}`], ["Amount paid", r.amount], ["Paid on", r.paid], ["Paid with", r.how], ["Premium until", r.until], ["Reference", r.reference]];
  const test = r.test ? "This was a test payment. No real money moved." : "";
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>Your PassPal receipt</title></head>
<body style="margin:0;padding:0;background:#EEF2F6;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(r.passName)}, ${esc(r.amount)}. Premium until ${esc(r.until)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#EEF2F6"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden;">
<tr><td align="center" bgcolor="#241A5C" style="background:#241A5C;background-image:linear-gradient(140deg,#14283F,#35207A);padding:34px 24px 30px;">
<p style="margin:0 0 10px;${FONT}font-size:14px;font-weight:800;color:#FFD25A;">PassPal Premium</p>
<h1 style="margin:0;${FONT}font-size:30px;line-height:1.2;font-weight:800;color:#ffffff;">You're Premium now, ${esc(r.name)}</h1>
<p style="margin:12px 0 0;${FONT}font-size:16px;line-height:1.5;color:#DAD6F2;">Your payment arrived. Premium is on until <b style="color:#ffffff;">${esc(r.until)}</b>.</p>
</td></tr>${test ? `
<tr><td align="center" bgcolor="#FDE7E3" style="background:#FDE7E3;padding:10px 24px;${FONT}font-size:14px;font-weight:700;color:#A8321F;">${test}</td></tr>` : ""}${picture ? `
<tr><td align="center" style="padding:28px 24px 0;"><img src="cid:receipt" width="380" alt="PassPal receipt: ${esc(r.passName)}, ${esc(r.amount)}" style="display:block;width:100%;max-width:380px;height:auto;border:0;border-radius:18px;"></td></tr>` : ""}
<tr><td style="padding:26px 28px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.map(([a, b], i) => `
<tr><td style="padding:12px 12px 12px 0;${i ? "border-top:1px solid #E3E9EF;" : ""}${FONT}font-size:15px;color:#5E6D7C;white-space:nowrap;vertical-align:top;">${a}</td><td align="right" style="padding:12px 0;${i ? "border-top:1px solid #E3E9EF;" : ""}${FONT}font-size:${a === "Reference" ? "12px" : "15px"};font-weight:700;color:#1B2733;word-break:break-word;">${esc(b)}</td></tr>`).join("")}
</table></td></tr>
<tr><td align="center" style="padding:20px 28px 30px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#0F9E54" style="border-radius:16px;"><a href="${LINK}" style="display:inline-block;padding:16px 30px;${FONT}font-size:17px;font-weight:800;color:#ffffff;text-decoration:none;">See it in PassPal</a></td></tr></table>
<p style="margin:16px 0 0;${FONT}font-size:14px;line-height:1.55;color:#5E6D7C;">You pay once and nothing renews by itself. You can share your receipt from the app, with or without the price.</p></td></tr>
</table>
<p style="margin:18px 0 0;${FONT}font-size:13px;line-height:1.6;color:#5E6D7C;">Something wrong? Email <a href="mailto:hello@passpal.ng" style="color:#0A7A40;">hello@passpal.ng</a> with your reference.<br>PassPal by PASSPAL HUB, Nigeria</p>
</td></tr></table></body></html>`;
  const text = `You're Premium now, ${r.name}.\n${test ? `${test}\n` : ""}\n${rows.map(([a, b]) => `${a}: ${b}`).join("\n")}\n\nYour receipts are in PassPal under Profile > PassPal Premium: ${LINK}\nYou pay once and nothing renews by itself.\nSomething wrong? Email hello@passpal.ng with your reference.`;
  return { subject: `${r.test ? "[Test] " : ""}Your PassPal receipt: ${r.passName}`, html, text };
}
