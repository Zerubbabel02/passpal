/* eslint-disable @next/next/no-img-element */
export type Mood = "happy" | "wave" | "cheer" | "celebrate" | "streak" | "remind" | "worry" | "sad" | "sleep";

// Kiki the parrot. One per screen, and the mood should match the moment.
export function Kiki({ mood = "happy", size = 160, cap = false, className = "" }: { mood?: Mood; size?: number; cap?: boolean; className?: string }) {
  const src = `/kiki/${mood}${cap && (mood === "happy" || mood === "celebrate") ? "-cap" : ""}.svg`;
  return <img src={src} alt="" width={size} height={Math.round((size * 240) / 280)} className={className} style={{ display: "block" }} />;
}

export function KikiFace({ size = 44, ring, bg }: { size?: number; ring?: string; bg?: string }) {
  return (
    <div className="av" style={{ width: size, height: size, background: bg || "var(--pt)", border: ring ? `2.5px solid ${ring}` : undefined }}>
      <img src="/kiki/face.svg" alt="" width={size} height={size} style={{ marginTop: size * 0.06 }} />
    </div>
  );
}

export function Avatar({ url, name, size = 44, bg = "var(--sky)" }: { url?: string | null; name?: string | null; size?: number; bg?: string }) {
  if (url === "kiki") return <KikiFace size={size} />;
  if (url) return <img src={url} alt="" width={size} height={size} decoding="async" className="av" style={{ objectFit: "cover", width: size, height: size }} />;
  const letter = (name || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="av f" style={{ width: size, height: size, background: bg, color: "#fff", fontSize: size * 0.44, fontWeight: 700 }}>
      {letter}
    </div>
  );
}
