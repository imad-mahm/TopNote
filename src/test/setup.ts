import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { clearMocks } from "@tauri-apps/api/mocks";

// jsdom has no canvas, layout observers or media queries: harmless stand-ins
const ctx2d = new Proxy(
  {},
  {
    get: (_t, k) =>
      k === "getImageData" ? () => ({ data: new Uint8ClampedArray(32 * 32 * 4) }) : k === "measureText" ? () => ({ width: 10 }) : () => {},
    set: () => true,
  },
);
HTMLCanvasElement.prototype.getContext = (() => ctx2d) as never;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;

afterEach(async () => {
  vi.useRealTimers(); // before the wait below
  cleanup();
  // unmounted components drop their event listeners asynchronously: let that finish against the mock
  await new Promise((r) => setTimeout(r, 0));
  clearMocks();
});
