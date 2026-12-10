import { act } from "@testing-library/react";
import type { Line } from "../lib/ipc";
import { lineWords, type TimedWord } from "../saver/words";
import { useApp } from "../store/app";
import { emptyAnchor } from "../lib/clock";

/** A small song: line i starts at i × 4 s, its words spread over it. */
export const SONG = [
  "I been walking down this road",
  "Counting every light tonight",
  "Hold on to the night",
  "Till the morning finds us",
];
export const lines: Line[] = SONG.map((text, i) => ({ startMs: i * 4000, endMs: i * 4000 + 3800, text }));
export const words: TimedWord[][] = lines.map((l, i) => lineWords(l, lines[i + 1]?.startMs ?? null));

/** Put the (paused) playback clock at `ms` and let the frame loop catch up. Song offsets stay as set. */
export async function at(ms: number) {
  await act(async () => {
    useApp.setState({ anchor: { ...emptyAnchor, base: ms, at: Date.now(), duration: 1e9 } });
    await new Promise((r) => setTimeout(r, 40));
  });
}
