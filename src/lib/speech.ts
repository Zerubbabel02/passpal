// Voice typing for the Kiki tab. Phones send what they hear in pieces, and Android (and sometimes iPhone) sends
// earlier words again: the whole sentence so far, or just part of it ("What are these?" then "what are"),
// with or without punctuation and capitals. mergeSpeech keeps each word once; punctuate finishes a sentence.

// "These?" and "these" are the same word for comparing.
const key = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
const words = (s: string) => s.trim().split(/\s+/).filter((w) => key(w) || /[.?!,]/.test(w));
// How "finished" a copy looks: capitals and punctuation the phone added.
const polish = (ws: string[]) => ws.join(" ").replace(/[^A-Z.?!,]/g, "").length;

// True if b appears as a run of words somewhere in a.
function inside(a: string[], b: string[]) {
  if (!b.length || b.length > a.length) return false;
  outer: for (let i = 0; i + b.length <= a.length; i++) {
    for (let j = 0; j < b.length; j++) if (a[i + j] !== b[j]) continue outer;
    return true;
  }
  return false;
}
// How many of b's first words repeat a's last words ("what is a" + "a stack" -> 1).
function overlap(a: string[], b: string[]) {
  for (let k = Math.min(a.length, b.length); k > 0; k--) {
    let same = true;
    for (let j = 0; j < k; j++) if (a[a.length - k + j] !== b[j]) { same = false; break; }
    if (same) return k;
  }
  return 0;
}

// Joins the pieces (in the order the phone sent them) into one text without repeated words. A piece that's
// already there is skipped; a piece that carries on from the end continues it; a later, better-written copy
// (with capitals or punctuation) replaces the words it repeats.
export function mergeSpeech(pieces: string[]): string {
  let out: string[] = [];
  for (const p of pieces) {
    const toks = words(p);
    if (!toks.length) continue;
    const a = out.map(key), b = toks.map(key);
    if (inside(a, b)) {
      // Same words again; if they end the text, keep the better-written copy ("these" -> "these?").
      if (overlap(a, b) === b.length && polish(toks) > polish(out.slice(out.length - b.length))) out = [...out.slice(0, out.length - b.length), ...toks];
      continue;
    }
    const k = overlap(a, b);
    out = [...out.slice(0, out.length - k), ...toks];
  }
  return out.join(" ");
}

const ASK = /^(what|what's|whats|why|how|how's|who|who's|whom|whose|where|where's|when|which|is|are|am|was|were|can|could|do|does|did|will|would|should|shall|may|might|have|has|had|isn't|aren't|don't|doesn't|didn't|won't|wouldn't|can't|couldn't|shouldn't)\b/i;
// Capital letter at the start, "I" on its own, and a full stop or question mark at the end when the phone
// didn't add one (a question if it starts like one).
export function punctuate(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  if (!t) return t;
  t = t.replace(/\bi\b/g, "I").replace(/([.?!]\s+)([a-z])/g, (_, p, c) => p + c.toUpperCase());
  t = t[0].toUpperCase() + t.slice(1);
  const last = t.split(/[.?!]\s+/).pop() ?? t; // the sentence being finished
  if (!/[.?!]$/.test(t)) t += ASK.test(last) ? "?" : ".";
  return t;
}
