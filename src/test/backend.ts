/**
 * A fake TopNote backend for frontend tests, on Tauri's own IPC mock: answers every command the app
 * makes with sensible defaults (the real Rust settings defaults, an idle player), records the calls,
 * and lets a test override any command or emit backend events.
 */
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import type { AuthStatus, Playback, Settings } from "../lib/ipc";
import defaults from "./settings.default.json";

export const defaultSettings = defaults as unknown as Settings;

export function playback(over: Partial<Playback> = {}): Playback {
  return {
    status: "ok",
    kind: "track",
    trackId: "t1",
    title: "Song",
    artists: ["Artist"],
    album: "Album",
    artUrl: null,
    durationMs: 200_000,
    progressMs: 1000,
    isPlaying: true,
    shuffle: false,
    repeat: "off",
    volume: 50,
    supportsVolume: true,
    liked: false,
    isrc: null,
    deviceName: "PC",
    description: null,
    source: "webapi",
    premium: true,
    ts: Date.now(),
    ...over,
  };
}

export const idle: Playback = playback({ status: "idle", trackId: null, title: "", artists: [], isPlaying: false, durationMs: 0 });

export type Call = { cmd: string; args: Record<string, unknown> };
type Handler = (args: Record<string, unknown>) => unknown;

export function backend(overrides: Record<string, Handler> = {}, opts: { window?: string } = {}) {
  const calls: Call[] = [];
  let settings: Settings = structuredClone(defaultSettings);
  const auth: AuthStatus = { loggedIn: true, hasClientId: true, hasSpDc: true, redirectUri: "http://127.0.0.1", canStream: true };
  const base: Record<string, Handler> = {
    get_settings: () => settings,
    set_settings: ({ patch }) => {
      const p = patch as Record<string, unknown>;
      const offsets = { ...settings.trackOffsets, ...((p.trackOffsets as Record<string, number>) ?? {}) };
      for (const [k, v] of Object.entries(offsets)) if (v === 0) delete offsets[k];
      settings = { ...settings, ...p, trackOffsets: offsets } as Settings;
      return settings;
    },
    auth_status: () => auth,
    get_playback: () => idle,
    get_lyrics: ({ meta }) => ({ trackId: (meta as { id: string }).id, lyrics: null, attempts: [], cached: false }),
    is_fullscreen: () => false,
    get_queue: () => [],
    provider_health: () => [],
    cache_stats: () => ({ entries: 0, bytes: 0, path: "" }),
    listening_stats: () => ({ totalMs: 0, plays: 0, tracks: 0, since: null, topTracks: [], topArtists: [], noLyrics: [], withLyricsPct: null }),
    saver_info: () => ({ supported: true, inactivityLimitSecs: null }),
    update_check: () => null,
    "plugin:app|version": () => "9.9.9",
    "plugin:window|is_maximized": () => false,
    "plugin:window|available_monitors": () => [],
    "plugin:window|primary_monitor": () => null,
  };
  mockWindows(opts.window ?? "main");
  mockIPC(
    (cmd, args) => {
      const a = (args ?? {}) as Record<string, unknown>;
      calls.push({ cmd, args: a });
      const h = overrides[cmd] ?? base[cmd];
      return h ? h(a) : null;
    },
    { shouldMockEvents: true },
  );
  return {
    calls,
    /** the calls made to one command */
    of: (cmd: string) => calls.filter((c) => c.cmd === cmd),
    settings: () => settings,
    /** a backend event, as Rust would send it */
    emit: (event: string, payload?: unknown) => emit(event, payload),
  };
}

export { clearMocks };
