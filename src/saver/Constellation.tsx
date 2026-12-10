import { useMemo } from "react";
import { layout } from "./words";
import type { LyricStyleProps } from "./styles";

/** A 4-point sparkle (✦) of radius r around 0,0. */
const star = (r: number) => `M0,${-r} Q0,0 ${r},0 Q0,0 0,${r} Q0,0 ${-r},0 Q0,0 0,${-r}Z`;

/**
 * Each word of the line becomes a star with a small label, joined in sung order; the word being sung
 * is large and bold with a halo in the song's colour. Positions are seeded by the line text.
 */
export function Constellation({ words, lineKey, wordIdx, width, height, scale, leaving }: LyricStyleProps) {
  const small = 15 * scale;
  const big = 46 * scale;
  // band below the clock
  const top = height * 0.3;
  const band = { x: width * 0.08, w: width * 0.84, h: height * 0.58 };
  const pts = useMemo(() => {
    const labels = words.map((w) => 22 * scale + w.text.length * small * 0.6);
    return layout(labels, lineKey, band.w, band.h, small * 2.2).map((p) => ({ x: band.x + p.x, y: top + p.y }));
  }, [words, lineKey, width, height, scale]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <svg className={`constellation ${leaving ? "leaving" : ""}`} width={width} height={height}>
      {pts.map((p, i) => {
        if (i > wordIdx || i === 0) return null;
        const q = pts[i - 1];
        return <line key={`l${i}`} className="c-edge" x1={q.x} y1={q.y} x2={p.x} y2={p.y} pathLength={1} />;
      })}
      {pts.map((p, i) => {
        if (i > wordIdx) return null;
        const on = i === wordIdx && !leaving;
        return (
          <g key={i} transform={`translate(${p.x} ${p.y})`}>
            {on && <circle className="c-halo" r={18 * scale} />}
            <path className={`c-star ${on ? "on" : ""}`} d={star((on ? 9 : 5) * scale)} />
            {on ? (
              <text key="big" className="c-word on" x={16 * scale} y={big * 0.35} fontSize={big}>
                {words[i].text}
              </text>
            ) : (
              <text className="c-word" x={11 * scale} y={small * 0.35} fontSize={small}>
                {words[i].text}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
