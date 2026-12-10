import { useMemo, useState } from "react";
import { useFrame } from "../lib/hooks";
import { wordAt, type TimedWord } from "./words";

/** Between two lines. */
const MARK = "·";
/** The word being sung is drawn this much larger than the rest of the ring. */
const BIG = 2.3;
/** A word left alone this long (instrumental break) dims the current word back to grey. */
const REST_MS = 6000;

/**
 * The song's words on the upper half of an imaginary circle (radius about the screen's width, centre
 * below the screen, so only its top shows). The words walk round it one at a time: the word being sung
 * sits at the top, large and glowing, the rest are grey. Words past the left end of the half circle
 * are dropped and upcoming ones appear at the right end. Deliberately the same every time.
 */
export function Ring({ lines, width, height, scale }: { lines: TimedWord[][]; width: number; height: number; scale: number }) {
  const font = 30 * scale;

  const ring = useMemo(() => {
    const flat: (TimedWord & { s: number; w: number; mark: boolean })[] = [];
    let s = 0;
    lines.forEach((ws, li) => {
      if (li > 0 && ws.length && flat.length) {
        const w = font * 1.4;
        flat.push({ text: MARK, start: Infinity, end: Infinity, s: s + w / 2, w, mark: true });
        s += w;
      }
      ws.forEach((wd) => {
        const w = wd.text.length * font * 0.56 + font * 0.7;
        flat.push({ ...wd, s: s + w / 2, w, mark: false });
        s += w;
      });
    });
    return {
      flat,
      words: flat.filter((f) => !f.mark),
    };
  }, [lines, font]);

  const [st, setSt] = useState({ g: -1, rest: false });
  useFrame((pos) => {
    const g = wordAt(ring.words, pos);
    const rest = g >= 0 && pos - ring.words[g].start > REST_MS;
    if (g !== st.g || rest !== st.rest) setSt({ g, rest });
  }, [st, ring]);

  const cur = st.g >= 0 ? ring.words[st.g] : null;
  const origin = cur ? cur.s : 0;
  // neighbours make room for the enlarged current word
  // (the big word is extra-bold, so wider per letter than the grey ones' estimate)
  const room = cur && !st.rest ? Math.max(0, cur.text.length * font * 0.74 * BIG + font * 1.8 - cur.w) / 2 : 0;
  const r = width;
  const cx = width / 2;
  const cy = height * 0.54 + r;
  // the upper half circle: a quarter turn each way from the top
  const reach = (Math.PI / 2) * r;
  const items = [];
  for (let k = 0; k < ring.flat.length; k++) {
    const f = ring.flat[k];
    let d = f.s - origin;
    if (Math.abs(d) > reach) continue;
    const on = f === cur && !st.rest;
    if (!on) d += Math.sign(d) * room;
    const deg = (d / r) * (180 / Math.PI);
    const radius = -r;
    // full strength near the top, dimming towards the screen's sides
    const fade = Math.max(0, 1 - Math.abs(d) / (width * 0.6));
    items.push(
      <span
        key={k}
        className={`r-word ${on ? "on" : ""} ${f.mark ? "mark" : ""}`}
        style={{
          transform: `rotate(${deg}deg) translateY(${radius}px) scale(${on ? BIG : 1}) translate(-50%, -50%)`,
          opacity: on ? 1 : 0.3 + 0.55 * fade,
        }}
      >
        {f.text}
      </span>,
    );
  }
  return (
    <div className="ring" style={{ fontSize: font }}>
      <div className="ring-c" style={{ left: cx, top: cy }}>
        {items}
      </div>
    </div>
  );
}
