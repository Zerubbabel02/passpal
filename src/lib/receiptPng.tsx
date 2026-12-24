import "server-only";
/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */
import { readFile } from "fs/promises";
import { join } from "path";
import { ImageResponse } from "next/og";
import { LOOK, receiptNo, type Receipt } from "@/lib/receiptImage";

// The plain receipt (with the price) as a PNG, drawn on the server for the email. The same design as
// lib/receiptImage.ts, which draws it on the student's phone: change both together.
const W = 1080, H = 1350, X = 90, Y = 440, TW = W - 180, B = 1232, CUT = 756;
const INK = "#1B2733", SOFT = "#5E6D7C";
const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

function backdrop([from, to]: [string, string]) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let confetti = "";
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W, y = rnd() * H, turn = rnd() * 180, alpha = 0.16 + rnd() * 0.3;
    confetti += `<rect x="-13" y="-5" width="26" height="10" rx="5" fill="${i % 3 ? "#fff" : "#FFD25A"}" opacity="${alpha.toFixed(2)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})"/>`;
  }
  let torn = "";
  for (let i = 0; i < 18; i++) torn += `L${X + TW - (TW / 18) * (i + 0.5)} ${B - 22}L${X + TW - (TW / 18) * (i + 1)} ${B}`;
  const ticket = `M${X + 44} ${Y}H${X + TW - 44}A44 44 0 0 1 ${X + TW} ${Y + 44}V${CUT - 26}A26 26 0 0 0 ${X + TW} ${CUT + 26}V${B}${torn}V${CUT + 26}A26 26 0 0 0 ${X} ${CUT - 26}V${Y + 44}A44 44 0 0 1 ${X + 44} ${Y}Z`;
  return dataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>${confetti}<path d="${ticket}" fill="#000" opacity=".12" transform="translate(0 16)"/><path d="${ticket}" fill="#fff"/>
<path d="M${X + 48} ${CUT}H${X + TW - 48}" stroke="#D3DBE3" stroke-width="4" stroke-dasharray="14 12"/></svg>`);
}

const file = (...p: string[]) => readFile(join(process.cwd(), ...p));

export async function receiptPng(r: Receipt): Promise<Buffer> {
  const [f6, f7, n7, n8, bird, logo] = await Promise.all([file("src/lib/fonts/fredoka-600.ttf"), file("src/lib/fonts/fredoka-700.ttf"),
    file("src/lib/fonts/nunito-700.ttf"), file("src/lib/fonts/nunito-800.ttf"), file("public/kiki/celebrate-cap.svg"), file("public/icon-192.png")]);
  const look = LOOK[r.pass] ?? LOOK.month;
  const kiki = dataUri(bird.toString().replace("<svg ", '<svg width="840" height="720" '));
  const at = (top: number, more: React.CSSProperties = {}): React.CSSProperties => ({ position: "absolute", left: 0, top, width: W, display: "flex", justifyContent: "center", ...more });
  const rows = [["Student", r.name], ["Paid on", r.paid], ["Paid with", r.how], ["Premium until", r.until], ["Receipt no.", receiptNo(r.reference)]];
  const img = new ImageResponse(
    <div style={{ width: W, height: H, display: "flex", position: "relative", fontFamily: "Nunito", color: INK }}>
      <img src={backdrop(look)} width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }} />
      <div style={at(110, { alignItems: "center", gap: 28, color: "#fff", fontFamily: "Fredoka", fontWeight: 700, fontSize: 92 })}>
        <img src={`data:image/png;base64,${logo.toString("base64")}`} width={115} height={115} style={{ borderRadius: 30 }} />PassPal
      </div>
      <img src={kiki} width={266} height={228} style={{ position: "absolute", left: W / 2 - 133, top: 286 }} />
      <div style={at(526, { color: SOFT, fontWeight: 800, fontSize: 27 })}>PREMIUM RECEIPT</div>
      {/* Fredoka has no ₦, and one missing letter would move the whole price to Nunito. */}
      <div style={at(553, { fontFamily: "Fredoka", fontWeight: 700, fontSize: 112, lineHeight: 1.2 })}>
        <span style={{ fontFamily: "Nunito", fontWeight: 800 }}>₦</span><span>{r.amount.replace("₦", "")}</span>
      </div>
      <div style={at(676, { fontFamily: "Fredoka", fontWeight: 600, fontSize: 42, lineHeight: 1.2, color: look[1] })}>{r.passName}</div>
      <div style={{ position: "absolute", left: X + TW - 204, top: 480, width: 164, height: 72, display: "flex", alignItems: "center", justifyContent: "center", transform: "rotate(11.5deg)", borderRadius: 16,
        border: `6px solid ${r.test ? "#C63F2B" : "#0F9E54"}`, color: r.test ? "#C63F2B" : "#0F9E54", fontFamily: "Fredoka", fontWeight: 700, fontSize: 44 }}>{r.test ? "TEST" : "PAID"}</div>
      {rows.map(([a, b], i) => (
        <div key={a} style={{ position: "absolute", left: X + 60, top: 800 + i * 80, width: TW - 120, height: 52, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", color: SOFT, fontWeight: 700, fontSize: 33 }}>{a}</div>
          <div style={{ display: "flex", fontWeight: 800, fontSize: b.length > 26 ? 27 : 36 }}>{b}</div>
        </div>
      ))}
      <div style={at(1262, { color: "#fff", fontFamily: "Fredoka", fontWeight: 600, fontSize: 36 })}>passpal.ng</div>
    </div>,
    { width: W, height: H, fonts: [{ name: "Fredoka", data: f6, weight: 600 }, { name: "Fredoka", data: f7, weight: 700 }, { name: "Nunito", data: n7, weight: 700 }, { name: "Nunito", data: n8, weight: 800 }] },
  );
  return Buffer.from(await img.arrayBuffer());
}
