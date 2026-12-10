import type { Line } from "../lib/ipc";

export type TimedWord = { text: string; start: number; end: number };

/** Line-synced words: at most this long each, so a line before a long gap isn't stretched over it. */
const MS_PER_WORD_CAP = 700;

/**
 * The words of a line with start/end times. Word-synced tokens (which may be syllables) are merged
 * into whitespace-separated words; line-synced lines spread their words over the line, weighted by
 * syllables (vowel groups) or, without Latin vowels, characters.
 */
export function lineWords(ln: Line, nextStart: number | null): TimedWord[] {
  const end = ln.endMs ?? nextStart ?? ln.startMs + 4000;
  const out: TimedWord[] = [];
  if (ln.words?.length) {
    let boundary = true;
    for (const w of ln.words) {
      const t = w.text;
      if (t.trim()) {
        if (boundary || /^\s/.test(t) || !out.length) out.push({ text: t.trim(), start: w.startMs, end });
        else out[out.length - 1].text += t.trim();
      }
      boundary = !t.trim() || /\s$/.test(t);
    }
  } else {
    const parts = ln.text.split(/\s+/).filter(Boolean);
    const weights = parts.map((p) => Math.max(1, p.match(/[aeiouyàâäéèêëîïôöûüáíóú]+/gi)?.length ?? Math.ceil(p.length / 2)));
    const total = weights.reduce((a, b) => a + b, 0);
    const span = Math.min(end - ln.startMs, parts.length * MS_PER_WORD_CAP);
    let t = ln.startMs;
    parts.forEach((p, i) => {
      out.push({ text: p, start: Math.round(t), end });
      t += (span * weights[i]) / total;
    });
  }
  for (let i = 0; i < out.length - 1; i++) out[i].end = out[i + 1].start;
  return out;
}

/** Index of the word being sung (the last one started), -1 before the first. */
export function wordAt(words: TimedWord[], pos: number): number {
  let i = -1;
  while (i + 1 < words.length && words[i + 1].start <= pos) i++;
  return i;
}

export type Pt = { x: number; y: number };

export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  return () => {
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gap between two label boxes (0 when they overlap). Each box starts at its node and runs right. */
function gap(a: Pt, aw: number, b: Pt, bw: number, h: number) {
  const dx = Math.max(0, a.x - (b.x + bw), b.x - (a.x + aw));
  const dy = Math.max(0, Math.abs(a.y - b.y) - h);
  return Math.hypot(dx, dy);
}

/**
 * Node positions (px) for a line's words inside a `w`×`h` band: loose, slightly random but balanced
 * (best of many seeded candidates, far from earlier labels, not too far from the previous node,
 * drawn towards the middle so a line doesn't bunch up on one side), the same every time for the same line.
 */
export function layout(labels: number[], seed: string, w: number, h: number, labelH: number): Pt[] {
  const rand = rng(seed);
  const pts: Pt[] = [];
  const reach = Math.max(w, h) * 0.22;
  labels.forEach((lw, i) => {
    let best: Pt = { x: 0, y: 0 };
    let bestScore = -Infinity;
    for (let k = 0; k < 40; k++) {
      // mean of two randoms: candidates cluster around the middle but still reach the edges
      const mid = () => (rand() + rand()) / 2;
      const c = { x: mid() * Math.max(1, w - lw), y: labelH + mid() * Math.max(1, h - 2 * labelH) };
      let near = Math.min(w, h);
      for (let j = 0; j < pts.length; j++) near = Math.min(near, gap(c, lw, pts[j], labels[j], labelH));
      const prev = pts[i - 1];
      const far = prev ? Math.max(0, Math.hypot(c.x - prev.x, c.y - prev.y) - reach) : 0;
      // label centre's distance from the band's centre, width-normalised so wide screens don't over-squeeze
      const off = Math.hypot((c.x + lw / 2 - w / 2) / Math.max(1, w / h), c.y - h / 2);
      const score = (near === 0 ? -1e6 : Math.min(near, h * 0.3)) - far * 1.5 - off * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    pts.push(best);
  });
  return pts;
}
