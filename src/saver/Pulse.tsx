import { useEffect, useRef, useState } from "react";
import { on, type Line } from "../lib/ipc";
import { activeIndex } from "../lib/clock";
import { useFrame } from "../lib/hooks";
import { BANDS, ease, newStats, toTargets } from "./spectrum";
import { mutedShade } from "../lib/color";


/**
 * The wave shape's layers, back to front: band range [lo, hi], hue shift, lightness, slow turn (rad/s).
 * All three ease alike and are scaled to their own recent peak, so none dominates a song.
 */
const WAVES = [
  { name: "bass", lo: 0, hi: 11, hue: -10, light: 26, spin: 0.04 },
  { name: "mids", lo: 12, hi: 29, hue: 0, light: 34, spin: -0.06 },
  { name: "highs", lo: 30, hi: 47, hue: 10, light: 42, spin: 0.08 },
];


/** Round cover with music bars around it, a faint halo in the song's colour, and the current lyric below. */
export function Pulse({ art, lines, showLyrics, shape, on: visible }: { art?: string | null; lines: Line[] | null; showLyrics: boolean; shape: "bars" | "wave"; on: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const disk = useRef<HTMLElement>(null);
  const target = useRef(new Float32Array(BANDS));
  const stats = useRef(newStats());

  useEffect(() => {
    let un: (() => void) | undefined;
    let gone = false;
    on<number[]>("saver://spectrum", (v) => toTargets(v, stats.current, target.current)).then((u) => (gone ? u() : (un = u)));
    return () => {
      gone = true;
      un?.();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const cur = new Float32Array(BANDS);
    const waves = WAVES.map(() => new Float32Array(BANDS)); // each wave's own smoothing
    const peaks = WAVES.map(() => 0.25); // each wave's recent peak, for equal movement
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current, el = root.current, d = disk.current;
      if (!c || !el || !d) return;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
      if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
      ease(cur, target.current);
      WAVES.forEach((_, wi) => ease(waves[wi], target.current, 0.5, 0.12));
      const bass = (cur[0] + cur[1] + cur[2] + cur[3] + cur[4] + cur[5]) / 6;
      el.style.setProperty("--bass", bass.toFixed(3));

      // the disk's live box (CSS places, scales and moves it), so the bars always hug it
      const box = d.getBoundingClientRect();
      const r = box.width / 2, cx = box.left + r, cy = box.top + box.height / 2;
      const ctx = c.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // --g1 is a registered <color>, so its computed value is plain rgb() even when set with relative syntax
      const color = getComputedStyle(el).getPropertyValue("--g1").trim() || "#aaa";
      const inner = r + 14;
      const n = BANDS * 2;
      // bass at the top, mirrored down both sides so the highs meet at the bottom
      const at = (k: number) => -Math.PI / 2 + ((k + 0.5) / n) * Math.PI * 2;
      const bandOf = (k: number) => (k < BANDS ? k : n - 1 - k);
      if (shape === "wave") {
        // three matte layers, one per range (bass at the back, highs in front), in muted shades of the
        // song's colour; no outlines or glow. Each is scaled to its own recent peak so all move alike.
        const t = performance.now() / 1000;
        WAVES.forEach((wv, wi) => {
          const vals = waves[wi];
          let top = 0;
          for (let i = wv.lo; i <= wv.hi; i++) top = Math.max(top, vals[i]);
          peaks[wi] = Math.max(top, peaks[wi] * 0.992);
          const scale = 1 / Math.max(0.25, peaks[wi]);
          const spin = t * wv.spin;
          const pts = Array.from({ length: n }, (_, k) => {
            // this wave's band range stretched over each half of the circle (mirrored)
            const half = k < BANDS ? k / (BANDS - 1) : (n - 1 - k) / (BANDS - 1);
            const x = wv.lo + half * (wv.hi - wv.lo);
            const i0 = Math.floor(x), i1 = Math.min(wv.hi, i0 + 1);
            const v = (vals[i0] + (vals[i1] - vals[i0]) * (x - i0)) * scale;
            const rad = inner - 6 + v * r * 0.2;
            const a = at(k) + spin;
            return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
          });
          const mid = (k: number): [number, number] => {
            const [a, b] = [pts[k % n], pts[(k + 1) % n]];
            return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          };
          ctx.beginPath();
          ctx.moveTo(...mid(n - 1));
          for (let k = 0; k < n; k++) ctx.quadraticCurveTo(pts[k][0], pts[k][1], ...mid(k));
          ctx.closePath();
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 0.7;
          ctx.fillStyle = mutedShade(color, wv.hue, wv.light);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
        return;
      }
      ctx.lineWidth = Math.max(2, ((2 * Math.PI * inner) / n) * 0.5);
      ctx.lineCap = "round";
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const a = at(k);
        const len = 3 + cur[bandOf(k)] * r * 0.7;
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * (inner + len), cy + Math.sin(a) * (inner + len));
      }
      ctx.stroke();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [visible, shape]);

  return (
    <div className="pulse" ref={root}>
      <div className="pulse-halo" />
      <canvas className="pulse-bars" ref={canvas} />
      {art ? (
        <img className="pulse-disk" ref={disk as React.RefObject<HTMLImageElement>} src={art} crossOrigin="anonymous" alt="" />
      ) : (
        <div className="pulse-disk" ref={disk as React.RefObject<HTMLDivElement>} />
      )}
      {showLyrics && lines && (
        <div className="pulse-lyric">
          <PulseLine lines={lines} />
        </div>
      )}
    </div>
  );
}

function PulseLine({ lines }: { lines: Line[] }) {
  const [i, setI] = useState(-1);
  useFrame((pos) => {
    const li = activeIndex(lines, pos);
    if (li !== i) setI(li);
  }, [i, lines]);
  const text = i >= 0 ? lines[i].text : "";
  return (
    <div className="pulse-line" key={i}>
      {text}
    </div>
  );
}
