import { describe, expect, it } from "vitest";
import { metaOf } from "./ipc";
import { playback } from "../test/backend";

describe("metaOf", () => {
  it("describes a track for the lyrics lookup", () => {
    expect(metaOf(playback({ trackId: "x", isrc: "US123" }))).toEqual({
      id: "x", title: "Song", artists: ["Artist"], album: "Album", durationMs: 200_000, isrc: "US123",
    });
  });
  it("has nothing for episodes, ads or an empty player", () => {
    expect(metaOf(playback({ kind: "episode" }))).toBeNull();
    expect(metaOf(playback({ kind: "ad" }))).toBeNull();
    expect(metaOf(playback({ trackId: null }))).toBeNull();
  });
});
