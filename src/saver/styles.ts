import type { JSX } from "react";
import { Constellation } from "./Constellation";
import type { TimedWord } from "./words";

/** What a lyric style draws from: the current line's timed words, the word being sung and the screen. */
export type LyricStyleProps = {
  words: TimedWord[];
  /** stable per line (seed for layouts) */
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

/** Add more styles here (centred word stack, typewriter…) and to Settings["saverStyle"]. */
export const LYRIC_STYLES: Record<string, LyricStyle> = { constellation: Constellation };
