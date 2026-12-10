import { useEffect, useRef, useState } from "react";
import { on, type Line } from "../lib/ipc";
import { activeIndex } from "../lib/clock";
import { useFrame } from "../lib/hooks";

const BANDS = 48; // matches saver::beat::BANDS

/** Round cover with music bars around it, a faint halo in the song's colour, and the current lyric below. */
export function Pulse({ art, lines, showLyrics, on: visible }: { art?: string | null; lines: Line[] | null; showLyrics: boolean; on: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const disk = useRef<HTMLElement>(null);
  const target = useRef(new Float32Array(BANDS));
  const mean = useRef(new Float32Array(BANDS));
  const dev = useRef(new Float32Array(BANDS).fill(0.05));

  useEffect(() => {
    let un: (() => void) | undefined;
    let gone = false;
    on<number[]>("saver://spectrum", (v) => {
      // each band against its own recent average (~1 s): the bars show change, not loudness, so they jump
      // on hits and drop to nothing between them; quiet bands are scaled down so their noise stays flat
      for (let i = 0; i < BANDS; i++) {
        const x = (v[i] ?? 0) / 255;
        const m = (mean.current[i] += (x - mean.current[i]) * 0.06);
        const d = (dev.current[i] += (Math.abs(x - m) - dev.current[i]) * 0.06);
        const z = (x - m) / (d * 2 + 0.015);
        const loud = Math.min(1, Math.max(0, (m - 0.08) / 0.25));
        target.current[i] = Math.min(1, Math.max(0, 0.22 + 0.38 * z)) * loud;
      }
    }).then((u) => (gone ? u() : (un = u)));
    return () => {
      gone = true;
      un?.();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const cur = new Float32Array(BANDS);
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current, el = root.current, d = disk.current;
      if (!c || !el || !d) return;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
      if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
      // fast rise, slow fall: the bars bounce instead of flickering
      for (let i = 0; i < BANDS; i++) {
        const t = target.current[i];
        cur[i] = t > cur[i] ? cur[i] + (t - cur[i]) * 0.8 : cur[i] + (t - cur[i]) * 0.22;
      }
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
      ctx.lineWidth = Math.max(2, ((2 * Math.PI * inner) / n) * 0.5);
      ctx.lineCap = "round";
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      // bass at the top, mirrored down both sides so the highs meet at the bottom
      for (let k = 0; k < n; k++) {
        const band = k < BANDS ? k : n - 1 - k;
        const a = -Math.PI / 2 + ((k + 0.5) / n) * Math.PI * 2;
        const len = 3 + cur[band] * r * 0.7;
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * (inner + len), cy + Math.sin(a) * (inner + len));
      }
      ctx.stroke();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [visible]);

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
