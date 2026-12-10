import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Saver } from "./Saver";
import { Pulse } from "./Pulse";
import { useApp } from "../store/app";
import { backend, defaultSettings, playback } from "../test/backend";
import { at, lines } from "../test/lyrics";
import type { Lyrics, Settings } from "../lib/ipc";

const synced: Lyrics = { source: "spotify", sync: "line", lines, instrumental: false, colors: { background: "#336699", text: "#000", highlight: "#fff" }, language: "en" };

function setup(s: Partial<Settings> = {}, lyrics: Lyrics | null = synced, playing = true) {
  const be = backend();
  useApp.setState({
    settings: { ...structuredClone(defaultSettings), saverDefaultView: "lyrics", ...s },
    playback: playback({ trackId: "t1", isPlaying: playing }),
    pending: {},
    lyrics: lyrics ? { state: "ready", trackId: "t1", result: { trackId: "t1", lyrics, attempts: [], cached: false } } : { state: "ready", trackId: "t1", result: { trackId: "t1", lyrics: null, attempts: [], cached: false } },
  });
  const r = render(<Saver />);
  return { be, ...r };
}
const shownView = (c: HTMLElement) => c.querySelector(".sv-view.show");
const key = (k: string, code = k) => act(() => void fireEvent.keyDown(window, { key: k, code }));

beforeEach(() => useApp.setState({ toast: null }));

describe("keys", () => {
  it("Space plays/pauses, arrows skip, media keys pass through, anything else exits", async () => {
    const { be } = setup();
    key(" ", "Space");
    key("ArrowRight");
    key("ArrowLeft");
    key("MediaPlayPause");
    key("AudioVolumeUp");
    await waitFor(() => expect(be.of("control").map((c) => c.args.action)).toEqual(["toggle", "next", "previous"]));
    expect(be.of("saver_exit")).toHaveLength(0);
    key("Escape");
    key("a");
    await waitFor(() => expect(be.of("saver_exit")).toHaveLength(2));
  });
});

describe("views", () => {
  it("opens on the lyrics view when there are synced lyrics and music plays", async () => {
    const { container } = setup();
    await at(4000);
    expect(shownView(container)?.querySelector(".sv-clock")).not.toBeNull();
  });

  it("falls back to the album when paused or without synced lyrics", () => {
    expect(setup({}, synced, false).container.querySelector(".sv-album.show")).not.toBeNull();
  });

  it("without synced lyrics the Lyrics button is disabled and says why", () => {
    setup({}, null);
    const b = screen.getByRole("tab", { name: "Lyrics" });
    expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(b.getAttribute("title")).toMatch(/No synced lyrics/);
    expect(screen.getByRole("tab", { name: "Album" }).getAttribute("aria-selected")).toBe("true");
  });

  it("the switcher changes view and remembers it", async () => {
    const { be, container } = setup();
    fireEvent.click(screen.getByRole("tab", { name: "Pulse" }));
    expect(container.querySelector(".sv-view.show .pulse")).not.toBeNull();
    await waitFor(() => expect(be.of("set_settings").at(-1)?.args.patch).toEqual({ saverView: "pulse" }));
  });

  it("clicking the background cycles lyrics → album → pulse → lyrics", () => {
    const { container } = setup();
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      order.push(screen.getByRole("tab", { selected: true }).textContent!);
      fireEvent.click(container.querySelector(".saver")!);
    }
    expect(order).toEqual(["Lyrics", "Album", "Pulse", "Lyrics"]);
  });

  it("the timing buttons nudge this song's offset", async () => {
    const { be } = setup();
    fireEvent.click(screen.getByTitle("Lyrics later"));
    await waitFor(() => expect(be.of("set_settings")[0].args.patch).toEqual({ trackOffsets: { t1: 100 } }));
  });
});

describe("colour", () => {
  it("uses Spotify's colour for the song, lifted for black", () => {
    const { container } = setup();
    expect((container.querySelector(".saver") as HTMLElement).style.getPropertyValue("--g1")).toContain("#336699");
  });

  it("a fixed colour from Settings wins", () => {
    const { container } = setup({ saverGlowColor: "#ff0000" });
    expect((container.querySelector(".saver") as HTMLElement).style.getPropertyValue("--g1")).toBe("#ff0000");
  });

  it("the glow can be turned off", () => {
    expect(setup({ saverGlow: false }).container.querySelector(".sv-glow")).toBeNull();
  });
});

describe("Pulse", () => {
  it("shows the cover as a disk with the canvas for bars or waves", () => {
    backend();
    const { container } = render(<Pulse art="cover.jpg" lines={null} showLyrics shape="wave" on />);
    expect(container.querySelector("img.pulse-disk")?.getAttribute("src")).toBe("cover.jpg");
    expect(container.querySelector("canvas.pulse-bars")).not.toBeNull();
  });

  it("the lyric line under the disk is optional", async () => {
    backend();
    const withLyrics = render(<Pulse art={null} lines={lines} showLyrics shape="bars" on />);
    await at(4100);
    expect(withLyrics.container.querySelector(".pulse-line")?.textContent).toBe(lines[1].text);
    withLyrics.unmount();
    const without = render(<Pulse art={null} lines={lines} showLyrics={false} shape="bars" on />);
    expect(without.container.querySelector(".pulse-lyric")).toBeNull();
  });
});
