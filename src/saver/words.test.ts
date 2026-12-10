import { describe, expect, it } from "vitest";
import { layout, lineWords, wordAt } from "./words";

describe("lineWords", () => {
  it("merges syllable tokens into words", () => {
    const w = lineWords(
      { startMs: 0, endMs: 3000, text: "hello world", words: [
        { startMs: 0, text: "hel" }, { startMs: 200, text: "lo " }, { startMs: 500, text: "world" },
      ] },
      null,
    );
    expect(w.map((x) => x.text)).toEqual(["hello", "world"]);
    expect(w[0]).toMatchObject({ start: 0, end: 500 });
    expect(w[1]).toMatchObject({ start: 500, end: 3000 });
  });

  it("handles spaces given as their own tokens", () => {
    const w = lineWords({ startMs: 0, endMs: 1000, text: "a b", words: [
      { startMs: 0, text: "a" }, { startMs: 100, text: " " }, { startMs: 200, text: "b" },
    ] }, null);
    expect(w.map((x) => x.text)).toEqual(["a", "b"]);
  });

  it("spreads line-synced words by syllables, capped for long gaps", () => {
    const w = lineWords({ startMs: 1000, endMs: 60000, text: "I wonderful", words: undefined }, null);
    expect(w.map((x) => x.text)).toEqual(["I", "wonderful"]);
    expect(w[0].start).toBe(1000);
    // 2 words × 700 ms cap, "I" = 1 of 4 syllable weights
    expect(w[1].start).toBe(1350);
  });

  it("finds the word being sung", () => {
    const w = lineWords({ startMs: 0, endMs: 900, text: "a b c" }, null);
    expect(wordAt(w, -1)).toBe(-1);
    expect(wordAt(w, 0)).toBe(0);
    expect(wordAt(w, 899)).toBe(2);
  });
});

describe("layout", () => {
  const labels = [60, 40, 90, 50, 70, 40, 60, 80];
  it("is deterministic per line", () => {
    expect(layout(labels, "some line", 1600, 500, 20)).toEqual(layout(labels, "some line", 1600, 500, 20));
    expect(layout(labels, "other line", 1600, 500, 20)).not.toEqual(layout(labels, "some line", 1600, 500, 20));
  });
  it("leans towards the middle", () => {
    // averaged over many lines: label centres sit well inside the band, not out at the sides
    let dx = 0, dy = 0, n = 0;
    for (let k = 0; k < 40; k++) {
      layout(labels, `line ${k}`, 1600, 500, 20).forEach((a, i) => {
        dx += Math.abs(a.x + labels[i] / 2 - 800);
        dy += Math.abs(a.y - 250);
        n++;
      });
    }
    // before the centre pull these were about 379 and 117
    expect(dx / n).toBeLessThan(320);
    expect(dy / n).toBeLessThan(95);
  });
  it("keeps labels apart and inside the band", () => {
    const p = layout(labels, "keep apart", 1600, 500, 20);
    p.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + labels[i]).toBeLessThanOrEqual(1600);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeLessThanOrEqual(500);
      p.forEach((b, j) => {
        if (j <= i) return;
        const overlap = a.x < b.x + labels[j] && b.x < a.x + labels[i] && Math.abs(a.y - b.y) < 20;
        expect(overlap).toBe(false);
      });
    });
  });
});
