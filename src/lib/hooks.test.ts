import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useQueueDock, useWindowSize, useWindowWidth } from "./hooks";
import { useApp } from "../store/app";
import { backend, defaultSettings, playback } from "../test/backend";

function resize(w: number, h: number) {
  act(() => {
    Object.assign(window, { innerWidth: w, innerHeight: h });
    window.dispatchEvent(new Event("resize"));
  });
}

beforeEach(() => {
  useApp.setState({ settings: structuredClone(defaultSettings), playback: playback(), panel: null });
});

describe("window size hooks", () => {
  it("follow the window", () => {
    const size = renderHook(() => useWindowSize());
    const width = renderHook(() => useWindowWidth());
    resize(700, 500);
    expect(size.result.current).toEqual({ w: 700, h: 500 });
    expect(width.result.current).toBe(700);
  });
});

describe("useQueueDock", () => {
  it("docks the queue beside the lyrics in a wide window", () => {
    resize(1000, 500);
    const { result } = renderHook(() => useQueueDock());
    expect(result.current.dock.mode).toBe("side");
    expect(result.current.docked).toBe(defaultSettings.dockQueue);
    if (result.current.docked) expect(result.current.stageW).toBe(1000 - result.current.dock.size);
  });

  it("is a popup in a small window, opened on demand", () => {
    resize(350, 300);
    const { result } = renderHook(() => useQueueDock());
    expect(result.current.popup).toBe(false);
    act(() => result.current.toggle());
    expect(useApp.getState().panel).toBe("queue");
    expect(result.current.popup).toBe(true);
  });

  it("the overlay keeps the queue to a popup", () => {
    resize(1000, 500);
    useApp.setState({ settings: { ...defaultSettings, overlay: true } });
    const { result } = renderHook(() => useQueueDock());
    expect(result.current.dock.mode).toBe("popup");
  });

  it("toggling a docked queue saves the setting", async () => {
    const be = backend();
    resize(1000, 500);
    const { result } = renderHook(() => useQueueDock());
    act(() => result.current.toggle());
    await new Promise((r) => setTimeout(r, 10));
    expect(be.of("set_settings")[0].args.patch).toEqual({ dockQueue: !defaultSettings.dockQueue });
  });
});
