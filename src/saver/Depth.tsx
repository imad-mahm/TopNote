import { useMemo, useState } from "react";
import { useFrame } from "../lib/hooks";
import { rng, wordAt, type TimedWord } from "./words";

/** Words this many back are fully faded and no longer rendered. */
const DEPTH = 7;
/** A word left alone this long (instrumental break) lets the whole stream fade out. */
const REST_MS = 6000;

/**
 * The whole song as one stream: the word being sung arrives big near the centre and every earlier
 * word, from this line or the ones before, is pushed further back into the dark (smaller, blurred,
 * fainter), spiralling outward. Random per showing: each line rolls a new centre (the stream glides
 * there), spin direction and spread; each word its own jitter and tilt. Seeded per mount, so a
 * repeated chorus or a replay looks different.
 */
export function Depth({ lines, width, height, scale }: { lines: TimedWord[][]; width: number; height: number; scale: number }) {
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  const stream = useMemo(() => {
    const flat: (TimedWord & { line: number; angle: number; tilt: number })[] = [];
    const looks: { cx: number; cy: number; aspect: number; spread: number }[] = [];
    let angle = 0;
    lines.forEach((ws, li) => {
      const rand = rng(`${nonce}:${li}`);
      const span = (a: number, b: number) => a + rand() * (b - a);
      looks.push({ cx: span(0.4, 0.6), cy: span(0.52, 0.64), aspect: span(1.2, 1.9), spread: span(0.06, 0.095) });
      const scatter = rand() < 0.25;
      const step = (rand() < 0.5 ? 1 : -1) * span(2.2, 2.6); // near the golden angle: neighbours land apart
      ws.forEach((w) => {
        angle = scatter ? rand() * Math.PI * 2 : angle + step + span(-0.3, 0.3);
        flat.push({ ...w, line: li, angle, tilt: span(-7, 7) });
      });
    });
    return { flat, looks };
  }, [lines, nonce]);

  const [st, setSt] = useState({ g: -1, rest: false });
  useFrame((pos) => {
    const g = wordAt(stream.flat, pos);
    const rest = g >= 0 && pos - stream.flat[g].start > REST_MS;
    if (g !== st.g || rest !== st.rest) setSt({ g, rest });
  }, [st, stream]);

  const { g, rest } = st;
  if (g < 0) return <div className="depth" />;
  const look = stream.looks[stream.flat[g].line];
  const cx = width * look.cx, cy = height * look.cy;
  const unit = Math.min(width, height);
  const shown = [];
  for (let k = Math.max(0, g - DEPTH); k <= g; k++) {
    const w = stream.flat[k];
    const age = g - k;
    const d = age === 0 ? 0 : unit * (0.1 + look.spread * age);
    const x = cx + Math.cos(w.angle) * d * look.aspect;
    const y = cy + Math.sin(w.angle) * d * 0.75;
    shown.push(
      <span
        key={k}
        className={`d-word ${age === 0 ? "on" : ""}`}
        style={{
          transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${age ? w.tilt : 0}deg) scale(${0.62 ** age})`,
          filter: age ? `blur(${Math.min(6, age * 1.3)}px)` : "none",
          opacity: Math.max(0, 1 - age * 0.16),
        }}
      >
        <span className="d-in">{w.text}</span>
      </span>,
    );
  }
  return (
    <div className={`depth ${rest ? "leaving" : ""}`} style={{ fontSize: 78 * scale }}>
      {shown}
    </div>
  );
}
