import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ControlBar } from "./ControlBar";
import { ContextMenu } from "./ContextMenu";
import { QueuePanel } from "./QueuePanel";
import { SearchPanel } from "./SearchPanel";
import { TitleBar } from "./TitleBar";
import { ProgressBar, MiniProgress } from "./ProgressBar";
import { Marquee } from "./Marquee";
import { useApp } from "../store/app";
import { backend, defaultSettings, playback } from "../test/backend";
import type { Candidate, QueueItem } from "../lib/ipc";

beforeEach(() => {
  Object.assign(window, { innerWidth: 900, innerHeight: 500 });
  useApp.setState({ settings: structuredClone(defaultSettings), playback: playback(), pending: {}, panel: null, toast: null });
});
const actions = (be: ReturnType<typeof backend>) => be.of("control").map((c) => c.args.action);

describe("ControlBar", () => {
  it("each button sends its command", async () => {
    const be = backend();
    render(<ControlBar onMenu={() => {}} />);
    for (const t of ["Previous", "Next", "Shuffle", "Repeat: off", "Save to Liked"]) fireEvent.click(screen.getByTitle(t));
    await waitFor(() => expect(actions(be)).toEqual(["previous", "next", "shuffle", "repeat", "like"]));
  });

  it("the view button switches lyrics/artwork, ⋯ opens the menu", async () => {
    const be = backend();
    let menu = false;
    render(<ControlBar onMenu={() => (menu = true)} />);
    fireEvent.click(screen.getByTitle(/Show (lyrics|artwork)/));
    await waitFor(() => expect(be.of("set_settings")[0].args.patch).toHaveProperty("view"));
    fireEvent.click(screen.getByTitle("More"));
    expect(menu).toBe(true);
  });
});

describe("ContextMenu", () => {
  it("has the window actions", async () => {
    const be = backend();
    let closed = 0;
    render(<ContextMenu x={10} y={10} onClose={() => closed++} />);
    fireEvent.click(screen.getByText("Settings"));
    fireEvent.click(screen.getByText("Hide"));
    fireEvent.click(screen.getByText("Quit"));
    await waitFor(() => expect(be.calls.map((c) => c.cmd)).toEqual(expect.arrayContaining(["open_settings", "hide_main", "quit"])));
    expect(closed).toBeGreaterThan(0);
  });

  it("toggles always-on-top and nudges this song's timing", async () => {
    const be = backend();
    render(<ContextMenu x={0} y={0} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Always on top"));
    fireEvent.click(screen.getByTitle("Later"));
    await waitFor(() => expect(be.of("set_settings").map((c) => c.args.patch)).toEqual([{ alwaysOnTop: !defaultSettings.alwaysOnTop }, { trackOffsets: { t1: 50 } }]));
  });
});

describe("QueuePanel", () => {
  const q: QueueItem[] = [
    { id: "a", title: "First up", artists: ["X"], artUrl: null, durationMs: 1000, kind: "track", lyrics: "ready" },
    { id: "b", title: "Then this", artists: ["Y"], artUrl: null, durationMs: 1000, kind: "track", lyrics: "none" },
  ];

  it("lists the queue and jumps to a song", async () => {
    const be = backend({ get_queue: () => q });
    render(<QueuePanel mode="side" />);
    fireEvent.click(await screen.findByText("Then this"));
    await waitFor(() => expect(be.of("control")[0].args).toMatchObject({ action: "skipTo", value: 2 }));
  });

  it("follows queue updates pushed by the backend", async () => {
    const be = backend({ get_queue: () => [] });
    render(<QueuePanel mode="popup" />);
    await act(() => be.emit("queue://changed", q));
    expect(await screen.findByText("First up")).toBeTruthy();
  });

  it("explains a missing device", async () => {
    backend({
      get_queue: () => {
        throw "no active device";
      },
    });
    render(<QueuePanel mode="side" />);
    expect(await screen.findByText("No active device")).toBeTruthy();
  });
});

describe("SearchPanel", () => {
  const found: Candidate[] = [
    { provider: "lrclib", id: "42", title: "Song", artist: "Artist", album: "", durationMs: 200_000, synced: true, hasPlain: true, instrumental: false, preview: "first line" },
  ];

  it("searches for the current song at once and picks a result", async () => {
    const be = backend({ search_lyrics: () => found, pick_lyrics: () => ({ trackId: "t1", lyrics: null, attempts: [], cached: false }) });
    render(<SearchPanel />);
    await waitFor(() => expect(be.of("search_lyrics")[0].args.query).toBe("Song Artist"));
    fireEvent.click(await screen.findByText("first line", { exact: false }).catch(() => screen.findAllByText("Song").then((x) => x[x.length - 1])));
    const use = await screen.findByRole("button", { name: /use/i });
    fireEvent.click(use);
    await waitFor(() => expect(be.of("pick_lyrics")[0].args).toMatchObject({ provider: "lrclib", id: "42" }));
  });

  it("Esc closes it", () => {
    backend({ search_lyrics: () => [] });
    useApp.setState({ panel: "search" });
    render(<SearchPanel />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useApp.getState().panel).toBeNull();
  });
});

describe("TitleBar", () => {
  it("pins, goes fullscreen and hides to the tray", async () => {
    const be = backend();
    render(<TitleBar />);
    fireEvent.click(screen.getByTitle(/Fullscreen/));
    fireEvent.click(screen.getByTitle("Hide to tray"));
    await waitFor(() => expect(be.calls.map((c) => c.cmd)).toEqual(expect.arrayContaining(["set_fullscreen", "hide_main"])));
  });
});

describe("ProgressBar", () => {
  it("shows the song's length and seeks where you release", async () => {
    const be = backend();
    const { container } = render(<ProgressBar />);
    expect(screen.getByText("3:20")).toBeTruthy();
    const track = container.querySelector(".progress-track") as HTMLElement;
    track.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 4, right: 100, bottom: 4, x: 0, y: 0, toJSON() {} });
    track.setPointerCapture = () => {};
    fireEvent.pointerDown(track, { clientX: 50, pointerId: 1 });
    fireEvent.pointerUp(track, { clientX: 50, pointerId: 1 });
    await waitFor(() => expect(be.of("control")[0].args).toMatchObject({ action: "seek", value: 100_000 }));
  });

  it("the mini bar renders", () => {
    backend();
    expect(render(<MiniProgress />).container.firstChild).not.toBeNull();
  });
});

describe("Marquee", () => {
  it("shows the text", () => {
    render(<Marquee text="A very long title" />);
    expect(screen.getAllByText("A very long title").length).toBeGreaterThan(0);
  });
});
