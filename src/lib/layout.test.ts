import { describe, expect, it } from "vitest";
import { barWidth, fitControls, fmtTime, layoutFor, queueDock, sideButtons } from "./layout";

describe("layoutFor", () => {
  it("picks the layout from the window's shape", () => {
    expect(layoutFor(800, 100)).toBe("strip");
    expect(layoutFor(300, 400)).toBe("compact");
    expect(layoutFor(900, 400)).toBe("wide");
    expect(layoutFor(400, 500)).toBe("tall");
  });
});

describe("queueDock", () => {
  it("docks at the side, the bottom, or pops up", () => {
    expect(queueDock(800, 100)).toEqual({ mode: "none", size: 0 });
    expect(queueDock(1000, 400).mode).toBe("side");
    expect(queueDock(400, 700).mode).toBe("bottom");
    expect(queueDock(400, 300)).toEqual({ mode: "popup", size: 0 });
  });
  it("keeps the docked size within bounds", () => {
    expect(queueDock(600, 400).size).toBe(210);
    expect(queueDock(3000, 400).size).toBe(300);
    expect(queueDock(400, 3000).size).toBe(240);
  });
});

describe("control bar", () => {
  const has = { like: true, volume: true, view: true, queue: true };
  it("shows everything when there's room", () => {
    expect(fitControls(1000, has)).toEqual({ pair: true, queue: true, like: true, volume: true, view: true });
  });
  it("drops the least important buttons first, and always fits", () => {
    const narrow = fitControls(200, has);
    expect(narrow.queue).toBe(false);
    expect(barWidth(narrow)).toBeLessThanOrEqual(Math.max(200, barWidth({ pair: false, queue: false, like: false, volume: false, view: false })));
    for (let w = 120; w < 600; w += 10) {
      const f = fitControls(w, has);
      if (f.view) expect(barWidth(f)).toBeLessThanOrEqual(w);
    }
  });
  it("splits side buttons evenly, the ⋯ menu last", () => {
    const { left, right } = sideButtons({ pair: true, queue: true, like: true, volume: true, view: true });
    expect(left).toEqual(["volume", "like"]);
    expect(right).toEqual(["queue", "view", "more"]);
  });
});

describe("fmtTime", () => {
  it("formats minutes and seconds", () => {
    expect(fmtTime(0)).toBe("0:00");
    expect(fmtTime(61_500)).toBe("1:01");
    expect(fmtTime(-5)).toBe("0:00");
    expect(fmtTime(NaN)).toBe("0:00");
  });
});
