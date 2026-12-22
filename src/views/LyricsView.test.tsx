import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { useApp } from "../store/app";
import { backend, defaultSettings, playback } from "../test/backend";
import { LyricsView } from "./LyricsView";

const show = (outcome: string) => {
  backend();
  const result = { trackId: "t1", lyrics: null, attempts: [{ provider: "lrclib", outcome, detail: null }], cached: false };
  useApp.setState({ settings: structuredClone(defaultSettings), lyrics: { state: "ready", trackId: "t1", result } });
  return render(<LyricsView p={playback()} layout="tall" />);
};

it("tells a song without lyrics from a source that didn't answer", () => {
  const { unmount } = show("notFound");
  expect(screen.getByText("No lyrics found")).toBeTruthy();
  unmount();
  show("skipped");
  expect(screen.getByText("Retry")).toBeTruthy();
});
