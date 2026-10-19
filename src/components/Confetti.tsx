"use client";
const cols = ["#FFC83D", "#13AE5C", "#2F9BFF", "#F2553D", "#8B6CF5"];

// Falls once on quiz complete. Reduced motion turns it into a still burst.
export default function Confetti() {
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 0 }} aria-hidden>
      {Array.from({ length: 34 }).map((_, i) => (
        <i key={i} style={{
          position: "absolute", left: `${(i * 37) % 100}%`, top: `${(i * 53) % 30}%`, width: 9, height: 5, borderRadius: 2,
          background: cols[i % cols.length], transform: `rotate(${i * 29}deg)`,
          animation: `fall ${1.6 + (i % 5) * 0.25}s ${(i % 7) * 0.08}s ease-in forwards`,
        }} />
      ))}
    </div>
  );
}
