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

type View = "lyrics" | "album";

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
  useFrame((pos) => {
    let li = activeIndex(lines, pos);
    if (li >= 0 && !words[li].length) li = -1;
    const wi = li >= 0 ? wordAt(words[li], pos) : -1;
    if (li !== cur.line || wi !== cur.word) setCur({ line: li, word: wi });
  }, [cur, lines, words]);
  useEffect(() => {
    const was = prev.current;
    prev.current = cur.line;
    if (was < 0 || was === cur.line) return;
    setLeaving(was);
    const t = setTimeout(() => setLeaving(-1), 450);
    return () => clearTimeout(t);
  }, [cur.line]);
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
          lineKey={lines[i].text}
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
  // paused or no synced lyrics: the album view
  const shown: View = synced && p?.isPlaying ? view : "album";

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
    const next: View = shown === "lyrics" ? "album" : "lyrics";
    if (next === "lyrics" && !synced) return;
    setView(next);
    updateSettings({ saverView: next });
  };

  const glow = s.saverGlowColor ? [s.saverGlowColor, s.saverGlowColor] : pal?.glow ?? ["hsl(0 0% 62%)", "hsl(0 0% 40%)"];
  const style = {
    "--g1": glow[0],
    "--g2": glow[1],
    "--lyric-font": FONTS[s.lyricFont] ?? FONTS.inter,
    "--glow-t": `${s.saverGlowThickness}px`,
    "--glow-s": `${s.saverGlowSpread}px`,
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
      <div className={`sv-view sv-album ${shown === "album" ? "show" : ""}`}>
        {p?.artUrl && <img className="sv-bleed" src={p.artUrl} crossOrigin="anonymous" alt="" />}
        {p?.artUrl ? <img className="sv-cover" src={p.artUrl} crossOrigin="anonymous" alt="" /> : <div className="sv-cover" />}
        <div className="sv-info sv-fade">
          <div className="sv-title">{p?.title || "Nothing playing"}</div>
          <div className="sv-artist">{p?.artists.join(", ")}</div>
          {p && <Transport p={p} />}
          <button className="sv-pill" disabled={!synced} onClick={() => synced && (setView("lyrics"), updateSettings({ saverView: "lyrics" }))}>
            {synced ? "Lyrics" : l || lyrics.state !== "loading" ? "No synced lyrics" : "Lyrics…"}
          </button>
        </div>
      </div>
      <div className="sv-bar sv-fade">
        {shown === "lyrics" && p && <Transport p={p} />}
        <div className="sv-row">
          <button className="sv-btn small" title="Lyrics earlier" onClick={() => nudgeTrackOffset(-100)}>−</button>
          <span className="sv-offset" title="Timing for this song">{trackOffset ? `${trackOffset > 0 ? "+" : ""}${(trackOffset / 1000).toFixed(1)}s` : "Timing"}</span>
          <button className="sv-btn small" title="Lyrics later" onClick={() => nudgeTrackOffset(100)}>+</button>
          <button className="sv-btn small" title="Exit (Esc)" onClick={() => api.saverExit()}><Close /></button>
        </div>
        <div className="sv-hint">Click to switch view · Space play/pause · ← → skip · Esc exit</div>
      </div>
    </div>
  );
}
