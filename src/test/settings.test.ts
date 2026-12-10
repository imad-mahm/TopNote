import { describe, expect, it } from "vitest";
import type { Settings } from "../lib/ipc";
import defaults from "./settings.default.json";

/** Every key of the TypeScript `Settings` type, exactly: TypeScript rejects a missing or extra key here. */
const KEYS: Record<keyof Settings, true> = {
  accentMode: true,
  alwaysOnTop: true,
  autostart: true,
  bgOpacity: true,
  blurBackground: true,
  checkUpdates: true,
  clientId: true,
  dockQueue: true,
  fixedAccent: true,
  fontScale: true,
  inAppPlayback: true,
  lyricFont: true,
  manualSearch: true,
  miniProgress: true,
  offsetMs: true,
  onboarded: true,
  overlay: true,
  overlayBgOpacity: true,
  providerOrder: true,
  radius: true,
  recordStats: true,
  saverAuto: true,
  saverBeatSync: true,
  saverControlsSecs: true,
  saverDefaultView: true,
  saverDelaySecs: true,
  saverDisplays: true,
  saverGlow: true,
  saverGlowColor: true,
  saverGlowPulse: true,
  saverGlowSpread: true,
  saverGlowThickness: true,
  saverLock: true,
  saverPulseLyrics: true,
  saverPulseShape: true,
  saverStyle: true,
  saverTextScale: true,
  saverView: true,
  shortcuts: true,
  skipTaskbar: true,
  snapEdges: true,
  spotifySecretsUrl: true,
  taskbarButtons: true,
  textOpacity: true,
  theme: true,
  trackOffsets: true,
  translateTo: true,
  translationMode: true,
  view: true,
  wordSync: true,
};

describe("settings contract", () => {
  it("the Rust defaults (fixture) have exactly the frontend's keys", () => {
    // the Rust side checks the fixture against Settings::default(); this side checks it against the type
    expect(Object.keys(defaults).sort()).toEqual(Object.keys(KEYS).sort());
  });
});
