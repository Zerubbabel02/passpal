"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { RECEIPT_LINES, drawReceipt, receiptNo, type Receipt } from "@/lib/receiptImage";

// A receipt, opened from the Premium page: the picture itself, a line to put on top, then Share or Download. The
// picture is ready before they tap, because phones only allow sharing straight after a tap.
export default function ReceiptSheet({ receipt, onClose }: { receipt: Receipt | null; onClose: () => void }) {
  const [line, setLine] = useState(RECEIPT_LINES[0]);
  const [pic, setPic] = useState<{ url: string; file: File } | null>(null);
  const [msg, setMsg] = useState("");
  const [canShare, setCanShare] = useState(false);
  const key = receipt?.reference;

  useEffect(() => {
    if (!receipt) return;
    let gone = false, url = "";
    setMsg("");
    drawReceipt(receipt, line).catch(() => null).then((b) => {
      if (gone) return;
      if (!b) { setMsg("Couldn't make the picture on this phone. Your receipt details are still on the page."); return; }
      const file = new File([b], `PassPal-receipt-${receiptNo(receipt.reference)}.png`, { type: "image/png" });
      url = URL.createObjectURL(b);
      setCanShare(!!navigator.canShare?.({ files: [file] }));
      setPic({ url, file });
    });
    return () => { gone = true; if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  }, [key, line]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!receipt) setPic(null); }, [receipt]);

  async function share() {
    if (!pic) return;
    try { await navigator.share({ files: [pic.file], ...(line ? { text: `${line} passpal.ng` } : {}) }); }
    catch (e) { if ((e as Error).name !== "AbortError") setMsg("Sharing didn't open. Download the picture instead."); }
  }

  return (
    <BottomSheet open={!!receipt} onClose={onClose}>
      <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
        <p className="h2">Your receipt</p>
        <button className="fa" onClick={onClose} aria-label="Close" style={{ padding: 6 }}><Icon name="close" size={24} sw={3} /></button>
      </div>
      <div className="rcpt-pic">
        {pic ? <img src={pic.url} alt={receipt ? `Receipt: ${receipt.passName}${line ? "" : `, ${receipt.amount}`}, paid ${receipt.paid}` : ""} /> : <span className="sm mu b8">{msg ? "" : "Making your receipt..."}</span>}
      </div>
      <p className="sm b8" style={{ margin: "14px 0 8px" }}>Put a line on it</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Line on the receipt">
        {RECEIPT_LINES.map((l) => (
          <button key={l} role="radio" aria-checked={l === line} className={`chip${l === line ? " on" : ""}`} style={{ height: "auto", minHeight: 36, padding: "6px 13px", whiteSpace: "normal", textAlign: "left" }} onClick={() => setLine(l)}>
            {l || "Plain receipt"}
          </button>
        ))}
      </div>
      <div className="flex gap-2" style={{ marginTop: 16 }}>
        {canShare && <button className="btn" onClick={share} disabled={!pic}><Icon name="share" size={19} sw={2.6} />Share</button>}
        <a className={`btn${canShare ? " sec" : ""}`} href={pic?.url} download={pic?.file.name} aria-disabled={!pic}><Icon name="download" size={19} sw={2.6} />Download</a>
      </div>
      {msg && <p className="sm b8" role="alert" style={{ color: "var(--tail)", marginTop: 8 }}>{msg}</p>}
      <p className="xs mu b8" style={{ marginTop: 10, lineHeight: 1.5 }}>Only the plain receipt shows the price. None of them show your email or card.</p>
      {receipt && <p className="xs fa" style={{ marginTop: 4, overflowWrap: "anywhere" }}>Full reference: {receipt.reference}</p>}
    </BottomSheet>
  );
}
