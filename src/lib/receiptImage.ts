// lib/receiptPng.tsx draws the same design on the server for the email: change both together.
// Draws a Premium receipt as a picture (1080 x 1350, the shape WhatsApp and Instagram show whole). It's made on the
// student's own phone. With a fun line on top it leaves the price out, so it can go on a Status;
// the plain receipt shows the price. Never their email or card.
export type Receipt = { reference: string; pass: string; passName: string; days: number; amount: string; name: string; paid: string; how: string; until: string; test: boolean };

export const receiptNo = (reference: string) => reference.split("-").pop()!.toUpperCase();

// Lines a student can put on top. "" = a plain receipt.
export const RECEIPT_LINES = ["I take my education seriously.", "Here we go again. Another one on PassPal.", "First class loading...", ""];

const W = 1080, H = 1350;
export const LOOK: Record<string, [string, string]> = { exam: ["#FF8A3D", "#D93F2B"], month: ["#1CBF6C", "#075E49"], semester: ["#8F70F7", "#3F22A3"] };
const INK = "#1B2733", SOFT = "#5E6D7C";

function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function picture(src: string) {
  return new Promise<HTMLImageElement | null>((ok) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}
// The Kiki drawings have no size of their own, so give this one a size; otherwise some browsers draw nothing.
async function kiki() {
  const svg = await fetch("/kiki/celebrate-cap.svg").then((r) => (r.ok ? r.text() : "")).catch(() => "");
  return svg ? picture(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace("<svg ", '<svg width="840" height="720" '))}`) : null;
}

// The biggest size (up to `size`) at which the text fits the width.
function fit(g: CanvasRenderingContext2D, text: string, weight: number, font: string, size: number, max: number) {
  let s = size;
  do { g.font = `${weight} ${s}px ${font}, Nunito, sans-serif`; s -= 2; } while (g.measureText(text).width > max && s > 20);
}
// One line, or two of about the same length.
function lines(g: CanvasRenderingContext2D, text: string, max: number) {
  if (g.measureText(text).width <= max) return [text];
  const w = text.split(" ");
  let best = [text], low = Infinity;
  for (let i = 1; i < w.length; i++) {
    const two = [w.slice(0, i).join(" "), w.slice(i).join(" ")], longest = Math.max(...two.map((t) => g.measureText(t).width));
    if (longest < low) { low = longest; best = two; }
  }
  return best;
}

export async function drawReceipt(r: Receipt, line: string): Promise<Blob | null> {
  const [bird, logo] = await Promise.all([kiki(), picture("/icon-192.png"),
    ...["700 40px Fredoka", "600 40px Fredoka", "700 40px Nunito", "800 40px Nunito"].map((f) => document.fonts.load(f, `₦7,000 ${r.name}`).catch(() => null))] as const);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  if (!g) return null;
  const [from, to] = LOOK[r.pass] ?? LOOK.month;

  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, from); bg.addColorStop(1, to);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // Confetti, always in the same places.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    g.save();
    g.translate(rnd() * W, rnd() * H); g.rotate(rnd() * Math.PI);
    g.globalAlpha = 0.16 + rnd() * 0.3; g.fillStyle = i % 3 ? "#fff" : "#FFD25A";
    box(g, -13, -5, 26, 10, 5); g.fill();
    g.restore();
  }

  g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = "#fff";
  const brand = (y: number, size: number) => {
    g.font = `700 ${size}px Fredoka, Nunito, sans-serif`;
    const tw = g.measureText("PassPal").width, icon = size * 1.25, x = (W - tw - icon - size * 0.3) / 2;
    if (logo) { g.save(); box(g, x, y - icon * 0.8, icon, icon, icon * 0.26); g.clip(); g.drawImage(logo, x, y - icon * 0.8, icon, icon); g.restore(); }
    g.textAlign = "left"; g.fillText("PassPal", x + icon + size * 0.3, y); g.textAlign = "center";
  };
  if (line) {
    brand(96, 44);
    g.font = "700 68px Fredoka, Nunito, sans-serif";
    const l = lines(g, line, 900);
    l.forEach((t, i) => g.fillText(t, W / 2, (l.length > 1 ? 190 : 222) + i * 76));
  } else brand(200, 92);

  // The ticket: rounded top, torn-off bottom edge, a notch on each side of the dashed line.
  const X = 90, Y = 440, TW = W - 180, B = 1232, CUT = 756;
  g.save();
  g.shadowColor = "rgba(0,0,0,.28)"; g.shadowBlur = 50; g.shadowOffsetY = 18; g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(X + 44, Y); g.arcTo(X + TW, Y, X + TW, B, 44);
  g.lineTo(X + TW, CUT - 26); g.arc(X + TW, CUT, 26, -Math.PI / 2, Math.PI / 2, true);
  g.lineTo(X + TW, B);
  const teeth = 18, tw = TW / teeth;
  for (let i = 0; i < teeth; i++) { g.lineTo(X + TW - tw * (i + 0.5), B - 22); g.lineTo(X + TW - tw * (i + 1), B); }
  g.lineTo(X, CUT + 26); g.arc(X, CUT, 26, Math.PI / 2, -Math.PI / 2, true);
  g.lineTo(X, Y + 44); g.arcTo(X, Y, X + 44, Y, 44);
  g.closePath(); g.fill();
  g.restore();
  g.strokeStyle = "#D3DBE3"; g.lineWidth = 4; g.setLineDash([14, 12]);
  g.beginPath(); g.moveTo(X + 48, CUT); g.lineTo(X + TW - 48, CUT); g.stroke(); g.setLineDash([]);

  if (bird) g.drawImage(bird, W / 2 - 133, 286, 266, 228);

  g.fillStyle = SOFT; g.font = "800 27px Nunito, sans-serif";
  g.fillText(line ? "PASSPAL PREMIUM" : "PREMIUM RECEIPT", W / 2, 556);
  g.fillStyle = INK; fit(g, line ? r.passName : r.amount, 700, "Fredoka", 112, 680); g.fillText(line ? r.passName : r.amount, W / 2, 656);
  g.fillStyle = to; g.font = "600 42px Fredoka, Nunito, sans-serif"; g.fillText(line ? (r.days ? `${r.days} days` : "") : r.passName, W / 2, 716);

  // The stamp.
  g.save();
  g.translate(X + TW - 122, 516); g.rotate(0.2); g.globalAlpha = 0.92;
  g.strokeStyle = g.fillStyle = r.test ? "#C63F2B" : "#0F9E54"; g.lineWidth = 6;
  box(g, -82, -36, 164, 72, 16); g.stroke();
  g.font = "700 44px Fredoka, Nunito, sans-serif"; g.fillText(r.test ? "TEST" : "PAID", 0, 16);
  g.restore();

  const rows: [string, string][] = [["Student", r.name], ["Paid on", r.paid], ["Paid with", r.how], ["Premium until", r.until], ["Receipt no.", receiptNo(r.reference)]];
  rows.forEach(([a, b], i) => {
    const y = 838 + i * 80;
    g.textAlign = "left"; g.fillStyle = SOFT; g.font = "700 33px Nunito, sans-serif"; g.fillText(a, X + 60, y);
    g.textAlign = "right"; g.fillStyle = INK; fit(g, b, 800, "Nunito", 36, 500); g.fillText(b, X + TW - 60, y);
  });

  g.textAlign = "center"; g.fillStyle = "#fff"; g.font = "600 36px Fredoka, Nunito, sans-serif";
  g.fillText("passpal.ng", W / 2, 1302);
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}
