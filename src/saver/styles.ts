import type { JSX } from "react";
import { Constellation } from "./Constellation";
import type { TimedWord } from "./words";

/** What a lyric style draws from: the current line's timed words, the word being sung and the screen. */
export type LyricStyleProps = {
  words: TimedWord[];
  /** seed for the style's random choices: stable while a line shows, different every time a line shows
   *  (a repeated chorus line looks different each time). The artistic styles vary with it; Ring and
   *  Classic are deliberately fixed (the user's call). */
  lineKey: string;
  /** word being sung, -1 before the first */
  wordIdx: number;
  /** the song's accent (also set as the CSS var --g1) */
  accent: string;
  width: number;
  height: number;
  scale: number;
  /** the line is fading out while the next one starts */
  leaving: boolean;
};
export type LyricStyle = (p: LyricStyleProps) => JSX.Element;

/** Add more styles here and to Settings["saverStyle"] (ipc.ts) and its <select> in Settings.tsx. */
/** Line-by-line styles. "depth", "ring" and "classic" are not here: they show the whole song (picked in Saver.tsx). */
export const LYRIC_STYLES: Record<string, LyricStyle> = { constellation: Constellation };
