import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Ring } from "./Ring";
import { Depth } from "./Depth";
import { Classic } from "./Classic";
import { Constellation } from "./Constellation";
import { at, words } from "../test/lyrics";
import { useApp } from "../store/app";
import { defaultSettings } from "../test/backend";

beforeEach(() => useApp.setState({ settings: structuredClone(defaultSettings) }));

const W = 1920, H = 1080;
const glowing = (c: HTMLElement) => [...c.querySelectorAll(".on")].map((e) => e.textContent?.trim());

describe("Ring", () => {
  it("the word being sung glows, and only that one", async () => {
    const { container } = render(<Ring lines={words} width={W} height={H} scale={1} />);
    await at(4000); // "Counting", the first word of line 2
    expect(glowing(container)).toEqual(["Counting"]);
    await at(words[1][2].start);
    expect(glowing(container)).toEqual([words[1][2].text]);
  });

  it("keeps the song in order with a mark between lines", async () => {
    const { container } = render(<Ring lines={words} width={W} height={H} scale={1} />);
    await at(4000);
    const shown = [...container.querySelectorAll(".r-word")].map((e) => e.textContent);
    expect(shown.indexOf("road")).toBeLessThan(shown.indexOf("Counting"));
    expect(shown[shown.indexOf("Counting") - 1]).toBe("·");
  });

  it("drops words past the ends of the half circle", async () => {
    const long = Array.from({ length: 40 }, (_, i) => words[i % 4].map((w) => ({ ...w, start: w.start + i * 16000, end: w.end + i * 16000 })));
    const { container } = render(<Ring lines={long} width={800} height={600} scale={1} />);
    await at(20 * 16000);
    const n = container.querySelectorAll(".r-word").length;
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(long.flat().length / 2);
  });

  it("dims the glow in a long instrumental gap", async () => {
    const { container } = render(<Ring lines={words} width={W} height={H} scale={1} />);
    await at(words[3].at(-1)!.start + 7000);
    expect(glowing(container)).toEqual([]);
  });
});

describe("Depth", () => {
  it("keeps the previous line's words receding behind the new one", async () => {
    const { container } = render(<Depth lines={words} width={W} height={H} scale={1} />);
    await at(4000);
    const shown = [...container.querySelectorAll(".d-word")].map((e) => e.textContent);
    expect(shown.at(-1)).toBe("Counting");
    expect(shown).toContain("road"); // from line 1
    expect(glowing(container)).toEqual(["Counting"]);
  });

  it("shows at most the last 8 words", async () => {
    const { container } = render(<Depth lines={words} width={W} height={H} scale={1} />);
    await at(14_000);
    expect(container.querySelectorAll(".d-word").length).toBeLessThanOrEqual(8);
  });

  it("is empty before the first word and fades out in a long gap", async () => {
    const later = words.map((l) => l.map((w) => ({ ...w, start: w.start + 1000, end: w.end + 1000 })));
    const { container } = render(<Depth lines={later} width={W} height={H} scale={1} />);
    await at(500);
    expect(container.querySelectorAll(".d-word")).toHaveLength(0);
    await at(later[3].at(-1)!.start + 7000);
    expect(container.querySelector(".depth")?.classList.contains("leaving")).toBe(true);
  });
});

describe("Classic", () => {
  it("highlights the current line, its sung words lit", async () => {
    const { container } = render(<Classic lines={words} width={W} height={H} scale={1} />);
    await at(words[1][1].start);
    const on = container.querySelector(".cl-line.on");
    expect(on?.textContent?.trim()).toBe("Counting every light tonight");
    expect([...on!.querySelectorAll(".sung")].map((e) => e.textContent?.trim())).toEqual(["Counting", "every"]);
  });

  it("is always centred (no random alignment)", async () => {
    const { container } = render(<Classic lines={words} width={W} height={H} scale={1} />);
    await at(0);
    expect((container.querySelector(".cl-col") as HTMLElement).style.textAlign).toBe("center");
  });
});

describe("Constellation", () => {
  it("draws the sung words of a line as joined stars, the current one big", () => {
    const { container } = render(
      <Constellation words={words[0]} lineKey="seed" wordIdx={2} accent="#fff" width={W} height={H} scale={1} leaving={false} />,
    );
    expect(container.querySelectorAll(".c-star")).toHaveLength(3);
    expect(container.querySelectorAll(".c-edge")).toHaveLength(2);
    expect(container.querySelector(".c-word.on")?.textContent).toBe(words[0][2].text);
  });

  it("a fading line has no current word", () => {
    const { container } = render(
      <Constellation words={words[0]} lineKey="seed" wordIdx={5} accent="#fff" width={W} height={H} scale={1} leaving />,
    );
    expect(container.querySelector(".constellation.leaving")).not.toBeNull();
    expect(container.querySelector(".c-word.on")).toBeNull();
  });
});
