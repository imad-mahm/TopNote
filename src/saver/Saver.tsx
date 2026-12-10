import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api, on, type Line, type Playback } from "../lib/ipc";
import { activeIndex } from "../lib/clock";
import { useFrame, useWindowSize } from "../lib/hooks";
import { control, nudgeTrackOffset, updateSettings, useApp, usePlayback } from "../store/app";
import { FONTS, usePalette } from "../views/Player";
import { Close, Next, Pause, Play, Prev, Repeat, Shuffle } from "../components/Icons";
import { lineWords, wordAt } from "./words";
import { LYRIC_STYLES } from "./styles";
import { Constellation } from "./Constellation";
import { Pulse } from "./Pulse";
import { Depth } from "./Depth";
import { Ring } from "./Ring";
import { Classic } from "./Classic";

type View = "lyrics" | "album" | "pulse";
const VIEWS: { id: View; label: string }[] = [
  { id: "lyrics", label: "Lyrics" },
  { id: "album", label: "Album" },
  { id: "pulse", label: "Pulse" },
];

/** True for `ms` after the last input. Starts idle: the screensaver opens because nobody is there. */
function useActive(ms: number) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    let t = 0;
    const poke = (e: Event) => {
      // a window appearing under a still cursor gets a mousemove too
      if (e.type === "mousemove" && !(e as MouseEvent).movementX && !(e as MouseEvent).movementY) return;
      setActive(true);
      clearTimeout(t);
      t = window.setTimeout(() => setActive(false), ms);
    };
    const evs = ["mousemove", "mousedown", "keydown", "wheel"];
    evs.forEach((e) => window.addEventListener(e, poke));
    return () => {
      clearTimeout(t);
      evs.forEach((e) => window.removeEventListener(e, poke));
    };
  }, [ms]);
  return active;
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const date = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }).replace(",", "");
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
    .formatToParts(now)
    .filter((p) => p.type !== "dayPeriod")
    .map((p) => p.value)
    .join("")
    .trim();
  return (
    <div className="sv-clock">
      <div className="sv-date">{date}</div>
      <div className="sv-time">{time}</div>
    </div>
  );
}

function Lyrics({ lines, accent, scale, style }: { lines: Line[]; accent: string; scale: number; style: string }) {
  const { w, h } = useWindowSize();
  const words = useMemo(() => lines.map((l, i) => lineWords(l, lines[i + 1]?.startMs ?? null)), [lines]);
  const [cur, setCur] = useState({ line: -1, word: -1 });
  const [leaving, setLeaving] = useState(-1);
  const prev = useRef(-1);
  // a fresh seed each time a line starts, so repeats (and replays) never look the same
  const [seeds] = useState(() => new Map<number, string>());
  const seedFor = (i: number) => {
    // (checked against the text too: the map outlives a song change, and indexes repeat)
    if (!seeds.get(i)?.startsWith(`${lines[i].text}#`)) seeds.set(i, `${lines[i].text}#${Math.random()}`);
    return seeds.get(i)!;
  };
  useFrame((pos) => {
    let li = activeIndex(lines, pos);
    if (li >= 0 && !words[li].length) li = -1;
    const wi = li >= 0 ? wordAt(words[li], pos) : -1;
    if (li !== cur.line || wi !== cur.word) setCur({ line: li, word: wi });
  }, [cur, lines, words]);
  useEffect(() => {
    const was = prev.current;
    prev.current = cur.line;
    // the next time this line comes round (seek back, repeat), it gets a new look
    if (was >= 0 && was !== cur.line) setTimeout(() => seeds.delete(was), 500);
    if (was < 0 || was === cur.line) return;
    setLeaving(was);
    const t = setTimeout(() => setLeaving(-1), 450);
    return () => clearTimeout(t);
  }, [cur.line]);
  // whole-song styles
  const Song = { depth: Depth, ring: Ring, classic: Classic }[style] ?? null;
  if (Song)
    return (
      <>
        <Clock />
        <Song lines={words} width={w} height={h} scale={scale} />
      </>
    );
  const Style = LYRIC_STYLES[style] ?? Constellation;
  // same key for a line while current and while fading out, so its stars don't replay their entrance
  const shown = [leaving, cur.line].filter((i, k, a) => i >= 0 && a.indexOf(i) === k);
  return (
    <>
      <Clock />
      {shown.map((i) => (
        <Style
          key={i}
          words={words[i]}
          lineKey={seedFor(i)}
          wordIdx={i === cur.line ? cur.word : words[i].length - 1}
          accent={accent}
          width={w}
          height={h}
          scale={scale}
          leaving={i !== cur.line}
        />
      ))}
    </>
  );
}

function Transport({ p }: { p: Playback }) {
  return (
    <div className="sv-transport">
      <button className={`sv-btn ${p.shuffle ? "on" : ""}`} title="Shuffle" onClick={() => control("shuffle")}><Shuffle /></button>
      <button className="sv-btn" title="Previous (←)" onClick={() => control("previous")}><Prev /></button>
      <button className="sv-btn big" title="Play/Pause (Space)" onClick={() => control("toggle")}>
        {p.isPlaying ? <Pause width={26} height={26} /> : <Play width={26} height={26} />}
      </button>
      <button className="sv-btn" title="Next (→)" onClick={() => control("next")}><Next /></button>
      <button className={`sv-btn ${p.repeat !== "off" ? "on" : ""}`} title={`Repeat: ${p.repeat}`} onClick={() => control("repeat")}>
        <Repeat one={p.repeat === "track"} />
      </button>
    </div>
  );
}

function Glow() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let un: (() => void) | undefined;
    let gone = false;
    on<number>("saver://beat", (v) => {
      const el = ref.current;
      if (!el) return;
      el.classList.add("beat");
      el.style.setProperty("--beat", v.toFixed(3));
    }).then((u) => (gone ? u() : (un = u)));
    return () => {
      gone = true;
      un?.();
    };
  }, []);
  return (
    <div className="sv-glow" ref={ref}>
      <div className="sv-glow-layer"><div className="sv-glow-spin" /></div>
      <div className="sv-glow-layer thick"><div className="sv-glow-spin" /></div>
    </div>
  );
}

export function Saver() {
  const s = useApp((st) => st.settings)!;
  const p = usePlayback();
  const lyrics = useApp((st) => st.lyrics);
  const pal = usePalette();
  const active = useActive(Math.max(1, s.saverControlsSecs) * 1000);
  const [view, setView] = useState<View>(s.saverDefaultView === "last" ? s.saverView : s.saverDefaultView);

  const l = lyrics.state === "ready" && lyrics.trackId === p?.trackId ? lyrics.result.lyrics : null;
  const synced = !!l && l.sync !== "none" && !l.instrumental && l.lines.length > 0;
  // the lyrics view needs synced lyrics and music playing; otherwise it shows the album
  const lyricsOk = synced && !!p?.isPlaying;
  const shown: View = view === "lyrics" && !lyricsOk ? "album" : view;
  const pick = (v: View) => {
    if (v === "lyrics" && !synced) return;
    setView(v);
    updateSettings({ saverView: v });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) control("toggle");
      } else if (e.key === "ArrowLeft") control("previous");
      else if (e.key === "ArrowRight") control("next");
      else if (/^(Media|Audio)/.test(e.key)) return; // media/volume keys work as usual
      else api.saverExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = (e: React.MouseEvent) => {
    if ((e.target as Element).closest("button")) return;
    // click anywhere: the next view, skipping lyrics when there are none
    const order = VIEWS.map((v) => v.id).filter((v) => v !== "lyrics" || synced);
    pick(order[(order.indexOf(shown) + 1) % order.length]);
  };

  // the song's own colour: Spotify's lyrics colour (what Spotify paints behind its lyrics), else the artwork's
  const songBg = lyrics.state === "ready" && lyrics.trackId === p?.trackId ? lyrics.result.lyrics?.colors?.background : null;
  // lifted to at least mid lightness: Spotify's colours are dark-ish and would vanish on black
  const song = songBg ? `hsl(from ${songBg} h s max(l, 50))` : pal?.glow[0] ?? "hsl(0 0% 62%)";
  const one = s.saverGlowColor || song;
  const glow = [one, one];
  const style = {
    "--g1": glow[0],
    "--g2": glow[1],
    "--lyric-font": FONTS[s.lyricFont] ?? FONTS.inter,
    "--glow-t": `${s.saverGlowThickness}px`,
    "--glow-s": `${s.saverGlowSpread}px`,
    "--glow-k": s.saverGlowPulse,
  } as CSSProperties;
  const trackOffset = (p?.trackId && s.trackOffsets?.[p.trackId]) || 0;

  return (
    <div className={`saver ${active ? "is-active" : "is-idle"}`} style={style} onClick={toggle}>
      {s.saverGlow && <Glow />}
      {synced && (
        <div className={`sv-view ${shown === "lyrics" ? "show" : ""}`}>
          <Lyrics lines={l!.lines} accent={glow[0]} scale={s.saverTextScale} style={s.saverStyle} />
        </div>
      )}
      <div className={`sv-view ${shown === "pulse" ? "show" : ""}`}>
        <Pulse art={p?.artUrl} lines={synced ? l!.lines : null} showLyrics={s.saverPulseLyrics} shape={s.saverPulseShape === "wave" ? "wave" : "bars"} on={shown === "pulse"} />
      </div>
      <div className={`sv-view sv-album ${shown === "album" ? "show" : ""}`}>
        {p?.artUrl && <img className="sv-bleed" src={p.artUrl} crossOrigin="anonymous" alt="" />}
        {p?.artUrl ? <img className="sv-cover" src={p.artUrl} crossOrigin="anonymous" alt="" /> : <div className="sv-cover" />}
        <div className="sv-info sv-fade">
          <div className="sv-title">{p?.title || "Nothing playing"}</div>
          <div className="sv-artist">{p?.artists.join(", ")}</div>
          {p && <Transport p={p} />}
        </div>
      </div>
      <div className="sv-bar sv-fade">
        {shown === "pulse" && p && (
          <div className="sv-now">
            <span className="sv-title">{p.title}</span> <span className="sv-artist">{p.artists.join(", ")}</span>
          </div>
        )}
        {shown !== "album" && p && <Transport p={p} />}
        <div className="sv-views" role="tablist">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              role="tab"
              aria-selected={shown === v.id}
              className={shown === v.id ? "on" : ""}
              disabled={v.id === "lyrics" && !synced}
              title={v.id === "lyrics" && !synced ? (lyrics.state === "loading" ? "Loading lyrics…" : "No synced lyrics for this song") : undefined}
              onClick={() => pick(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="sv-row">
          <button className="sv-btn small" title="Lyrics earlier" onClick={() => nudgeTrackOffset(-100)}>−</button>
          <span className="sv-offset" title="Timing for this song">{trackOffset ? `${trackOffset > 0 ? "+" : ""}${(trackOffset / 1000).toFixed(1)}s` : "Timing"}</span>
          <button className="sv-btn small" title="Lyrics later" onClick={() => nudgeTrackOffset(100)}>+</button>
          <button className="sv-btn small" title="Exit (Esc)" onClick={() => api.saverExit()}><Close /></button>
        </div>
        <div className="sv-hint">Click anywhere to switch view · Space play/pause · ← → skip · Esc exit</div>
      </div>
    </div>
  );
}
