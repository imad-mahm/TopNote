import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "../lib/hooks";
import { wordAt, type TimedWord } from "./words";

/**
 * Plain line-by-line lyrics: the song as a column that scrolls so the current line sits at the reading
 * spot, its words lighting up as they're sung; other lines smaller and dimmer with distance. Centred,
 * and deliberately the same every time.
 */
export function Classic({ lines, height, scale }: { lines: TimedWord[][]; width: number; height: number; scale: number }) {
  const starts = useMemo(() => lines.map((ws) => ws[0]?.start ?? Infinity), [lines]);

  const [cur, setCur] = useState({ line: -1, word: -1 });
  useFrame((pos) => {
    let li = -1;
    while (li + 1 < starts.length && starts[li + 1] <= pos) li++;
    const wi = li >= 0 ? wordAt(lines[li], pos) : -1;
    if (li !== cur.line || wi !== cur.word) setCur({ line: li, word: wi });
  }, [cur, lines, starts]);

  // scroll so the current line's middle sits at the reading spot (transforms don't affect layout, so
  // the measurement is the same whatever is scaled)
  const col = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = col.current?.children[Math.max(0, cur.line)] as HTMLElement | undefined;
    if (el) setShift(height * 0.58 - (el.offsetTop + el.offsetHeight / 2));
  }, [cur.line, height, lines]);

  return (
    <div className="classic" style={{ fontSize: 44 * scale }}>
      <div
        ref={col}
        className="cl-col"
        style={{ transform: `translateY(${shift}px)`, textAlign: "center", padding: "0 10vw" }}
      >
        {lines.map((ws, i) => {
          const dist = Math.abs(i - cur.line);
          const on = i === cur.line;
          return (
            <div
              key={i}
              className={`cl-line ${on ? "on" : ""}`}
              style={{
                transform: `scale(${on ? 1 : 0.72})`,
                opacity: on ? 1 : Math.max(0, 0.5 - dist * 0.09),
              }}
            >
              {ws.map((w, k) => (
                <span key={k} className={on && k <= cur.word ? "sung" : ""}>
                  {w.text}{" "}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
