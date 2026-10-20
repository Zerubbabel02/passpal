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

export function buzz(ms: number | number[] = 20) {
  try { navigator.vibrate?.(ms); } catch {}
}

// One "brring" of the incoming-challenge ring: a quick two-tone trill. Phones may stay silent until the
// student has tapped the page once (browser autoplay rules); the vibration still works.
export function ring() {
  try {
    ctx ||= new AudioContext();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const t = ctx.currentTime + i * 0.11;
      o.frequency.value = i % 2 ? 660 : 880;
      o.type = "triangle";
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.11);
    }
  } catch {}
}
