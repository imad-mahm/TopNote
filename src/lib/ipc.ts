import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type Playback = {
  status: "ok" | "idle" | "noDevice" | "loggedOut" | "offline" | "rateLimited";
  kind: "track" | "episode" | "ad" | "unknown";
  trackId: string | null;
  title: string;
  artists: string[];
  album: string;
  artUrl: string | null;
  durationMs: number;
  progressMs: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: "off" | "context" | "track";
  volume: number | null;
  supportsVolume: boolean;
  liked: boolean;
  isrc: string | null;
  deviceName: string | null;
  description: string | null;
  source: "webapi" | "smtc";
  /** true Premium, false Free (controls go through the OS media controls), null unknown */
  premium: boolean | null;
  ts: number;
};

/** A newer TopNote release (from GitHub). */
export type Update = {
  version: string;
  notes: string;
  page: string;
  asset: { name: string; url: string; size: number; digest: string | null } | null;
};

export type Word = { startMs: number; text: string };
export type Line = { startMs: number; endMs: number | null; text: string; words?: Word[] };
export type Lyrics = {
  source: "spotify" | "musixmatch" | "lrclib";
  sync: "word" | "line" | "none";
  lines: Line[];
  instrumental: boolean;
  colors: { background: string; text: string; highlight: string } | null;
  language: string | null;
};
export type Attempt = { provider: string; outcome: string; detail: string | null };
export type LyricsResult = { trackId: string; lyrics: Lyrics | null; attempts: Attempt[]; cached: boolean };

export type Shortcuts = {
  toggleWindow: string;
  clickThrough: string;
  toggleView: string;
  offsetUp: string;
  offsetDown: string;
};

export type Settings = {
  clientId: string;
  onboarded: boolean;
  providerOrder: string[];
  offsetMs: number;
  fontScale: number;
  wordSync: boolean;
  /** window background, 0 = see-through */
  bgOpacity: number;
  /** lyrics, titles and artwork */
  textOpacity: number;
  blurBackground: boolean;
  accentMode: "artwork" | "spotify" | "fixed";
  fixedAccent: string;
  skipTaskbar: boolean;
  autostart: boolean;
  snapEdges: boolean;
  view: "artwork" | "lyrics";
  shortcuts: Shortcuts;
  trackOffsets: Record<string, number>;
  translationMode: "off" | "translate" | "romanize" | "both";
  translateTo: string;
  overlay: boolean;
  overlayBgOpacity: number;
  manualSearch: boolean;
  dockQueue: boolean;
  theme: Theme;
  radius: number;
  lyricFont: "inter" | "segoe" | "serif" | "mono" | "rounded";
  miniProgress: boolean;
  taskbarButtons: boolean;
  recordStats: boolean;
  inAppPlayback: boolean;
  alwaysOnTop: boolean;
  saverAuto: boolean;
  saverDelaySecs: number;
  saverControlsSecs: number;
  saverDefaultView: "last" | "lyrics" | "album" | "pulse";
  saverView: "lyrics" | "album" | "pulse";
  saverStyle: "constellation" | "depth" | "ring" | "classic";
  saverTextScale: number;
  saverPulseLyrics: boolean;
  saverPulseShape: "bars" | "wave";
  checkUpdates: boolean;
  saverLock: "auto" | "always" | "never";
  saverGlow: boolean;
  saverGlowThickness: number;
  saverGlowSpread: number;
  saverBeatSync: boolean;
  saverGlowPulse: number;
  /** fixed glow colour, "" = from the artwork */
  saverGlowColor: string;
  /** monitor names showing the screensaver, [] = primary */
  saverDisplays: string[];
};

export type Theme = "glass" | "dark" | "light" | "contrast" | "songColor" | "songCover";

export type Translation = { lang: string; translated: (string | null)[]; romanized: (string | null)[] };
export type Candidate = {
  provider: string;
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  synced: boolean;
  hasPlain: boolean;
  instrumental: boolean;
  preview: string;
};
export type QueueItem = {
  id: string;
  title: string;
  artists: string[];
  artUrl: string | null;
  durationMs: number;
  kind: "track" | "episode";
  lyrics: "ready" | "none" | "pending";
};
export type TopTrack = { trackId: string; title: string; artist: string; artUrl: string | null; plays: number; listenedMs: number };
export type ListeningStats = {
  totalMs: number;
  plays: number;
  tracks: number;
  since: number | null;
  topTracks: TopTrack[];
  topArtists: { artist: string; plays: number; listenedMs: number }[];
  noLyrics: TopTrack[];
  withLyricsPct: number | null;
};

export type AuthStatus = {
  loggedIn: boolean;
  hasClientId: boolean;
  hasSpDc: boolean;
  redirectUri: string;
  /** whether the login allows playing inside TopNote (null until known) */
  canStream: boolean | null;
};
export type LaunchStatus = { phase: "working" | "done" | "error"; message: string };
export type ProviderHealth = { name: string; ok: boolean; fails: number; coolingDownSecs: number | null; lastError: string | null };
export type CacheStats = { entries: number; bytes: number; path: string };

export type TrackMeta = {
  id: string;
  title: string;
  artists: string[];
  album: string;
  durationMs: number;
  isrc: string | null;
};

export type Action =
  | "play" | "pause" | "toggle" | "next" | "previous" | "seek" | "shuffle" | "repeat"
  | "volume" | "like" | "unlike" | "transfer" | "skipTo";

export const api = {
  getSettings: () => invoke<Settings>("get_settings"),
  setSettings: (patch: Partial<Settings> | Record<string, unknown>) => invoke<Settings>("set_settings", { patch }),
  authStatus: () => invoke<AuthStatus>("auth_status"),
  login: () => invoke<AuthStatus>("login"),
  logout: () => invoke<AuthStatus>("logout"),
  setSpDc: (value: string | null) => invoke<AuthStatus>("set_sp_dc", { value }),
  /** Android only: Spotify's web login in the app, which reads and saves sp_dc itself. false = backed out. */
  spDcLogin: () => invoke<boolean>("android_sp_dc"),
  getPlayback: () => invoke<Playback>("get_playback"),
  control: (action: Action, value?: number) => invoke<void>("control", { action, value }),
  getLyrics: (meta: TrackMeta, force = false, provider?: string) =>
    invoke<LyricsResult>("get_lyrics", { meta, force, provider }),
  providerHealth: () => invoke<ProviderHealth[]>("provider_health"),
  resetProviderHealth: () => invoke<void>("reset_provider_health"),
  cacheStats: () => invoke<CacheStats>("cache_stats"),
  clearCache: () => invoke<void>("clear_cache"),
  setClickThrough: (on: boolean) => invoke<void>("set_click_through", { on }),
  openSettings: () => invoke<void>("open_settings"),
  openConfigDir: () => invoke<void>("open_config_dir"),
  hideMain: () => invoke<void>("hide_main"),
  setFullscreen: (on: boolean) => invoke<void>("set_fullscreen", { on }),
  isFullscreen: () => invoke<boolean>("is_fullscreen"),
  quit: () => invoke<void>("quit"),
  translateLyrics: (key: string, lines: string[], to: string) => invoke<Translation>("translate_lyrics", { key, lines, to }),
  searchLyrics: (query: string) => invoke<Candidate[]>("search_lyrics", { query }),
  pickLyrics: (meta: TrackMeta, provider: string, id: string) => invoke<LyricsResult>("pick_lyrics", { meta, provider, id }),
  getQueue: () => invoke<QueueItem[]>("get_queue"),
  listeningStats: () => invoke<ListeningStats>("listening_stats"),
  resetStats: () => invoke<void>("reset_stats"),
  showSpotify: () => invoke<void>("show_spotify"),
  saverOpen: () => invoke<void>("saver_open"),
  updateCheck: () => invoke<Update | null>("update_check"),
  updateInstall: (update: Update) => invoke<void>("update_install", { update }),
  saverExit: () => invoke<void>("saver_exit"),
  saverInfo: () => invoke<{ supported: boolean; inactivityLimitSecs: number | null }>("saver_info"),
};

export function on<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  return listen<T>(event, (e) => cb(e.payload));
}

export function metaOf(p: Playback): TrackMeta | null {
  if (!p.trackId || p.kind !== "track") return null;
  return { id: p.trackId, title: p.title, artists: p.artists, album: p.album, durationMs: p.durationMs, isrc: p.isrc };
}
