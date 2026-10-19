// Soft "pop" sounds made in the browser (no audio files to download). Only plays if sound is switched on.
let ctx: AudioContext | null = null;

export function pop(kind: "right" | "wrong" | "done") {
  try {
    ctx ||= new AudioContext();
    const notes = kind === "right" ? [660, 880] : kind === "done" ? [523, 659, 784] : [300, 220];
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      const t = ctx!.currentTime + i * 0.09;
      o.frequency.value = f;
      o.type = "sine";
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx!.destination);
      o.start(t);
      o.stop(t + 0.18);
    });
  } catch {}
}

export function buzz(ms = 20) {
  try { navigator.vibrate?.(ms); } catch {}
}
