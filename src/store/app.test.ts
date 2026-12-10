import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { backend, defaultSettings, playback } from "../test/backend";
import {
  boot,
  control,
  effectiveOffset,
  installUpdate,
  loadLyrics,
  nudgeTrackOffset,
  setFullscreen,
  toast,
  updateSettings,
  useApp,
} from "./app";
import { emptyAnchor } from "../lib/clock";

const initial = useApp.getState();
beforeEach(() => useApp.setState({ ...initial, settings: structuredClone(defaultSettings) }, true));

describe("offsets", () => {
  it("adds the song's own offset to the global one", () => {
    const settings = { ...defaultSettings, offsetMs: 200, trackOffsets: { t1: -50 } };
    expect(effectiveOffset({ settings, playback: playback({ trackId: "t1" }) })).toBe(150);
    expect(effectiveOffset({ settings, playback: playback({ trackId: "t2" }) })).toBe(200);
    expect(effectiveOffset({ settings: null, playback: null })).toBe(0);
  });

  it("nudges the current song's offset, clamped to ±5 s", async () => {
    const be = backend();
    useApp.setState({ playback: playback({ trackId: "t1" }), settings: { ...defaultSettings, trackOffsets: { t1: 4950 } } });
    nudgeTrackOffset(100);
    await waitFor(() => expect(be.of("set_settings")).toHaveLength(1));
    expect(be.of("set_settings")[0].args.patch).toEqual({ trackOffsets: { t1: 5000 } });
  });

  it("nudges the global offset when nothing plays, and resets a song with null", async () => {
    const be = backend();
    useApp.setState({ playback: null, settings: { ...defaultSettings, offsetMs: 0 } });
    nudgeTrackOffset(-100);
    useApp.setState({ playback: playback({ trackId: "t9" }) });
    nudgeTrackOffset(null);
    await waitFor(() => expect(be.of("set_settings")).toHaveLength(2));
    expect(be.of("set_settings")[0].args.patch).toEqual({ offsetMs: -100 });
    expect(be.of("set_settings")[1].args.patch).toEqual({ trackOffsets: { t9: 0 } });
  });
});

describe("control", () => {
  it("flips play/pause at once, before the backend answers", async () => {
    const be = backend();
    useApp.setState({ playback: playback({ isPlaying: true }), anchor: emptyAnchor });
    const done = control("toggle");
    expect(useApp.getState().pending.isPlaying).toBe(false);
    await done;
    expect(be.of("control")[0].args).toMatchObject({ action: "toggle" });
  });

  it("drops the optimistic state and explains a failure", async () => {
    const cases: [string, string][] = [
      ["no active device", "No active Spotify device"],
      ["That needs Spotify Premium", "That needs Spotify Premium"],
      ["HTTP 403", "Spotify refused that action"],
      ["something else", "something else"],
    ];
    for (const [err, shown] of cases) {
      backend({
        control: () => {
          throw err;
        },
      });
      useApp.setState({ playback: playback(), pending: {} });
      await control("like");
      expect(useApp.getState().pending).toEqual({});
      expect(useApp.getState().toast).toBe(shown);
    }
  });

  it("shows volume and shuffle changes straight away", async () => {
    backend();
    useApp.setState({ playback: playback({ shuffle: false }), pending: {} });
    await control("volume", 30);
    await control("shuffle");
    expect(useApp.getState().pending).toMatchObject({ volume: 30, shuffle: true });
  });
});

describe("lyrics", () => {
  it("loads lyrics for the playing track", async () => {
    const be = backend({
      get_lyrics: () => ({ trackId: "t1", lyrics: null, attempts: [], cached: true }),
    });
    useApp.setState({ playback: playback({ trackId: "t1" }) });
    await loadLyrics(false);
    expect(be.of("get_lyrics")[0].args.meta).toMatchObject({ id: "t1", title: "Song" });
    expect(useApp.getState().lyrics).toMatchObject({ state: "ready", trackId: "t1" });
  });

  it("ignores an answer that arrives after a newer request", async () => {
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    let n = 0;
    backend({
      get_lyrics: async ({ meta }) => {
        if (n++ === 0) await slow;
        return { trackId: (meta as { id: string }).id, lyrics: null, attempts: [], cached: false };
      },
    });
    useApp.setState({ playback: playback({ trackId: "old" }) });
    const first = loadLyrics(false);
    useApp.setState({ playback: playback({ trackId: "new" }) });
    await loadLyrics(false);
    release();
    await first;
    expect(useApp.getState().lyrics).toMatchObject({ trackId: "new" });
  });

  it("goes idle for things that aren't tracks", async () => {
    backend();
    useApp.setState({ playback: playback({ kind: "episode" }) });
    await loadLyrics(false);
    expect(useApp.getState().lyrics).toEqual({ state: "idle" });
  });

  it("records a lookup error", async () => {
    backend({
      get_lyrics: () => {
        throw "offline";
      },
    });
    useApp.setState({ playback: playback() });
    await loadLyrics(false);
    expect(useApp.getState().lyrics).toMatchObject({ state: "error", error: "offline" });
  });
});

describe("boot and backend events", () => {
  it("loads state and follows playback, update and view events", async () => {
    const be = backend({ get_playback: () => playback({ trackId: "a" }) });
    await boot();
    expect(useApp.getState()).toMatchObject({ ready: true, playback: { trackId: "a" } });
    expect(be.of("get_lyrics")).toHaveLength(1);

    await be.emit("playback://state", playback({ trackId: "b", title: "Next" }));
    await waitFor(() => expect(useApp.getState().playback?.trackId).toBe("b"));
    await waitFor(() => expect(be.of("get_lyrics")).toHaveLength(2));

    const update = { version: "9.0.0", notes: "", page: "https://example.invalid", asset: null };
    await be.emit("update://available", update);
    await waitFor(() => expect(useApp.getState().update).toEqual(update));

    await be.emit("ui://toggleView", null);
    const other = defaultSettings.view === "lyrics" ? "artwork" : "lyrics";
    await waitFor(() => expect(be.of("set_settings").at(-1)?.args.patch).toEqual({ view: other }));

    await be.emit("window://clickThrough", true);
    await waitFor(() => expect(useApp.getState().toast).toMatch(/Click-through on/));
  });

  it("only re-renders the clock when nothing but the position changed", async () => {
    const be = backend({ get_playback: () => playback({ progressMs: 1000 }) });
    await boot();
    const before = useApp.getState().playback;
    await be.emit("playback://state", playback({ progressMs: 5000 }));
    await waitFor(() => expect(useApp.getState().anchor.base).toBeGreaterThan(4000));
    expect(useApp.getState().playback).toBe(before);
  });

  it("the settings window doesn't toggle the main window's view", async () => {
    const be = backend({}, { window: "settings" });
    await boot();
    await be.emit("ui://toggleView", null);
    await new Promise((r) => setTimeout(r, 20));
    expect(be.of("set_settings")).toHaveLength(0);
  });
});

describe("small actions", () => {
  it("toasts disappear after a few seconds", () => {
    vi.useFakeTimers();
    toast("hello");
    expect(useApp.getState().toast).toBe("hello");
    vi.advanceTimersByTime(2700);
    expect(useApp.getState().toast).toBeNull();
  });

  it("fullscreen reverts when the window refuses", async () => {
    backend({
      set_fullscreen: () => {
        throw "no";
      },
    });
    setFullscreen(true);
    expect(useApp.getState().fullscreen).toBe(true);
    await waitFor(() => expect(useApp.getState().fullscreen).toBe(false));
  });

  it("an update that fails to install says why", async () => {
    backend({
      update_install: () => {
        throw "checksum mismatch";
      },
    });
    await installUpdate({ version: "2.0.0", notes: "", page: "", asset: null });
    expect(useApp.getState().toast).toBe("Update failed: checksum mismatch");
  });

  it("settings come back from the backend", async () => {
    backend();
    await updateSettings({ fontScale: 1.5 });
    expect(useApp.getState().settings?.fontScale).toBe(1.5);
  });
});
