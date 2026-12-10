/** Bands per spectrum frame from Rust (saver::beat::BANDS). */
export const BANDS = 48;

/** Each band's recent level and spread (about the last second at ~30 frames/s). */
export type BandStats = { mean: Float32Array; dev: Float32Array };
export const newStats = (): BandStats => ({ mean: new Float32Array(BANDS), dev: new Float32Array(BANDS).fill(0.05) });

/**
 * One spectrum frame (0–255 per band) to bar heights (0–1) in `out`. Each band is measured against its
 * own recent average, so the bars show change rather than loudness: they jump on hits and drop to
 * nothing between them. Quiet bands are scaled down so their noise stays flat.
 */
export function toTargets(raw: number[], st: BandStats, out: Float32Array) {
  for (let i = 0; i < BANDS; i++) {
    const x = (raw[i] ?? 0) / 255;
    const m = (st.mean[i] += (x - st.mean[i]) * 0.06);
    const d = (st.dev[i] += (Math.abs(x - m) - st.dev[i]) * 0.06);
    const z = (x - m) / (d * 2 + 0.015);
    const loud = Math.min(1, Math.max(0, (m - 0.08) / 0.25));
    out[i] = Math.min(1, Math.max(0, 0.22 + 0.38 * z)) * loud;
  }
}

/** Ease displayed heights toward targets: fast rise, slower fall, so bars bounce instead of flickering. */
export function ease(cur: Float32Array, target: Float32Array, rise = 0.8, fall = 0.22) {
  for (let i = 0; i < cur.length; i++) {
    const t = target[i];
    cur[i] += (t - cur[i]) * (t > cur[i] ? rise : fall);
  }
}
