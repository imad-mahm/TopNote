import { describe, expect, it } from "vitest";
import { BANDS, ease, newStats, toTargets } from "./spectrum";

/** Feed `frames` identical frames (one band at `level`, the rest silent); returns that band's last height. */
function feed(st = newStats(), level: number, frames: number) {
  const out = new Float32Array(BANDS);
  for (let f = 0; f < frames; f++) toTargets([level, ...new Array(BANDS - 1).fill(0)], st, out);
  return { st, out, h: out[0] };
}

describe("spectrum to bar heights", () => {
  it("a steady sound settles low: bars show change, not loudness", () => {
    expect(feed(undefined, 180, 200).h).toBeLessThan(0.3);
  });

  it("a hit above the band's recent level shoots up, a dip drops to nothing", () => {
    const { st } = feed(undefined, 150, 200);
    const out = new Float32Array(BANDS);
    toTargets([230], st, out);
    expect(out[0]).toBeGreaterThan(0.8);
    const { st: st2 } = feed(undefined, 150, 200);
    toTargets([90], st2, out);
    expect(out[0]).toBe(0);
  });

  it("silent and very quiet bands stay flat", () => {
    expect(feed(undefined, 0, 50).h).toBe(0);
    const { st } = feed(undefined, 15, 200);
    const out = new Float32Array(BANDS);
    toTargets([40], st, out);
    expect(out[0]).toBe(0);
  });

  it("heights stay within 0–1 whatever comes in", () => {
    const st = newStats();
    const out = new Float32Array(BANDS);
    for (let f = 0; f < 300; f++) {
      toTargets(Array.from({ length: BANDS }, () => Math.floor(Math.random() * 256)), st, out);
      for (const v of out) expect(v >= 0 && v <= 1).toBe(true);
    }
  });
});

describe("ease", () => {
  it("rises fast and falls slowly", () => {
    const cur = new Float32Array([0, 1]);
    ease(cur, new Float32Array([1, 0]));
    expect(cur[0]).toBeCloseTo(0.8);
    expect(cur[1]).toBeCloseTo(0.78);
  });
});
