import { describe, expect, it, vi } from "vitest";
import { accentFromImage, mutedShade, paletteFromImage, readable } from "./color";

describe("readable", () => {
  it("lightens dark colours and leaves non-hex alone", () => {
    expect(readable("#200000")).toBe("hsl(0 100% 68%)");
    expect(readable("#ffffff")).toBe("hsl(0 50% 100%)");
    expect(readable("red")).toBe("red");
  });
});

describe("paletteFromImage", () => {
  /** an "image" whose 32×32 pixels are all one colour */
  function fakeImage(rgb: [number, number, number] | "broken") {
    vi.stubGlobal(
      "Image",
      class {
        crossOrigin = "";
        src = "";
        decode = () => (rgb === "broken" ? Promise.reject(new Error("404")) : Promise.resolve());
      },
    );
    const data = new Uint8ClampedArray(32 * 32 * 4);
    if (rgb !== "broken") for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {}, getImageData: () => ({ data }) } as never);
  }

  it("finds the cover's main hue", async () => {
    fakeImage([200, 30, 30]);
    const p = await paletteFromImage("red.jpg");
    expect(p?.accent).toMatch(/^hsl\(5 /);
    expect(p?.glow).toHaveLength(2);
    expect(await accentFromImage("red.jpg")).toBe(p?.accent); // cached
  });

  it("grey covers get a neutral palette, broken ones none", async () => {
    fakeImage([90, 90, 90]);
    expect((await paletteFromImage("grey.jpg"))?.accent).toBeNull();
    fakeImage("broken");
    expect(await paletteFromImage("missing.jpg")).toBeNull();
  });
});

describe("mutedShade", () => {
  it("keeps the song's hue but tones it down to a matte shade", () => {
    expect(mutedShade("rgb(255, 0, 80)", 0, 30)).toBe("hsl(341 40% 30%)");
    expect(mutedShade("rgb(255, 0, 80)", 10, 40)).toBe("hsl(351 40% 40%)");
    expect(mutedShade("rgb(120, 120, 120)", 0, 30)).toBe("hsl(0 0% 30%)");
  });
});
