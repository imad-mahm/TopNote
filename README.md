<p align="center">
  <img src="docs/banner.svg" alt="TopNote: synced lyrics that float above everything" width="100%">
</p>

<p align="center">
  <a href="https://github.com/imad-mahm/TopNote/releases/latest"><b>⬇ Download for Windows &amp; Linux</b></a>
  &nbsp;·&nbsp; <a href="#-features">Features</a>
  &nbsp;·&nbsp; <a href="#-linux">Linux</a>
  &nbsp;·&nbsp; <a href="#-setup">Setup</a>
  &nbsp;·&nbsp; <a href="#%EF%B8%8F-shortcuts--gestures">Shortcuts</a>
  &nbsp;·&nbsp; <a href="#-faq">FAQ</a>
</p>

---

**TopNote** is a tiny, always-on-top companion for Spotify on Windows and Linux. It floats over your browser, your IDE or your game and shows **live, synced lyrics** for whatever is playing. You can shrink it to a one-line strip, blow it up into a karaoke wall, or make it a see-through overlay that clicks pass straight through.

It's built around the lyrics: it gets them from [LRCLIB](https://lrclib.net), a free and open lyrics database, can translate or romanize them, keeps your listening stats, and lives happily in a 220 × 90 px corner of your screen. It can even play your music when Spotify is closed. 🎤

<p align="center">
  <img src="docs/demo.gif" alt="Four TopNote windows playing one song: a tall lyrics window filling in word by word, an artwork view, a one-line strip and a see-through overlay" width="100%">
</p>

> Built with **Tauri v2 + Rust + React**. The installer is ~4 MB and it uses barely any RAM, because it runs on the system's own web view (WebView2 on Windows, WebKitGTK on Linux) rather than a bundled Chromium.

## ✨ Features

### 🎶 Lyrics

<img src="docs/lyrics.webp" alt="TopNote with real songs: a wide window with lyrics and the queue, a small window in the song's colours, and a one-line strip" width="100%">

- **Synced lyrics from LRCLIB**, no account or setup needed: **word by word** when a song has it, else line by line, else plain text.
- **Karaoke-style word wipe** when a song has word timing.
- **Click any line to jump there.** Scroll freely, and it snaps back to the current line after a few seconds.
- **Translation and romanization** under every line: Japanese, Korean, Arabic, Russian and more, in 16 target languages. Results are cached, so each song is only translated once.
- **Per-song timing fix.** If one song's lyrics run 300 ms early, nudge them once and TopNote remembers the fix for that song.
- **Manual lyrics search** *(Advanced)*. When the auto-match picks the wrong song (live versions, remixes, covers), search and pick the right lyrics yourself. Your pick sticks.
- **Instant lyrics.** Lyrics for your whole queue are fetched in the background, so they're ready before the song starts.

### 🪟 A window that behaves

<img src="docs/use-blender.webp" alt="TopNote floating in the top-left corner of Blender, showing lyrics over a castle model" width="100%">

- **Always on top, for real.** It re-asserts itself above fullscreen-borderless games and video players. Click the pin in the top-left corner to unpin it.
- **Resize it to anything.** The layout adapts: a one-line *strip*, a *compact* square, a *wide* side-by-side view, or a *tall* lyrics wall.
- **Lyrics overlay mode.** No artwork, no chrome, just the current and next line floating over your screen, with a background-opacity slider from glassy to invisible.

  <img src="docs/use-overlay.webp" alt="Lyrics overlay mode: just the current and next line floating over a code editor, with no window around them" width="100%">

- **Click-through mode.** Your mouse goes straight through TopNote to whatever is behind it. Perfect over a game.
- **Snaps to screen edges**, remembers its size and position, and hides to the tray.
- **Taskbar thumbnail buttons** *(Windows only)*. Previous, play/pause and next appear right in the taskbar preview, and the window title shows *Song · Artist*.
- **Windows media flyout** *(Windows only)*. When TopNote's own player is playing, the media controls above Wi-Fi and Bluetooth show the song, artist and artwork under TopNote's name, and their buttons work.

### 🌙 Late Night screensaver *(Windows only)*

| | |
|---|---|
| <img width="400" src="docs/saver-constellation.webp" alt="Constellation: the words of a line as stars joined by thin lines, under a clock"> | <img width="400" src="docs/saver-ring.webp" alt="Ring: the words on a large arc, with the current word glowing in the middle"> |
| **Lyrics**, Constellation style | **Lyrics**, Ring style |
| <img width="400" src="docs/saver-pulse.webp" alt="Pulse: a round cover ringed by music bars, with the current lyric below"> | <img width="400" src="docs/saver-album.webp" alt="Album: the cover, large, with a glow around the screen edges"> |
| **Pulse** | **Album** |

- **Turn on "Auto screensaver" in Settings → Screensaver or in the tray menu.** While Spotify plays and the PC sits idle (1 minute by default), TopNote covers the screen instead of Windows' own screen timeout, screensaver and lock.
- **Lyrics view:** a clock and the lyrics in sync with the vocals, in one of four styles (Settings → Screensaver → Style). Constellation and Depth are laid out differently every time:
  - **Constellation:** each line builds up as stars joined one word at a time.
  - **Depth:** the word being sung arrives big in the middle and earlier words recede into the dark, across lines.
  - **Ring:** the song's words on the top of a huge circle that turns one word at a time, with the current word glowing.
  - **Classic:** plain line-by-line lyrics, the current line lighting up word by word.
- **Album view:** the cover, large, with playback controls.
- **Pulse view:** the cover as a round disk, ringed by music bars (or a flowing wave, your pick) that jump with whatever the PC is playing, a faint halo in the song's colour, and the current lyric line underneath once the controls fade.
- **Switch views** with the Lyrics · Album · Pulse buttons at the bottom, or click anywhere.
- **Edge glow:** a soft ambient light from the screen edges in the song's own colour, taken from the cover. It pulses with the bass of whatever the PC is playing (system audio only, never the microphone).
- **Space** plays/pauses, **← →** skip, **Esc** or any other key exits. If the screensaver opened by itself, exiting locks Windows, just like Windows' own screensaver with "On resume, display logon screen" (Settings → Screensaver → "Lock Windows on exit" can make that always or never). When the music stops, a screensaver that opened by itself closes after a minute and Windows' normal timeout and lock take over again; one you started yourself stays until you leave it.
- **Choose which displays** show it; the others go black. `topnote.exe --screensaver` starts it from a shortcut.

### 🎨 Make it yours

<img src="docs/use-song-colour.webp" alt="TopNote in the bottom-right corner of a code editor, its window in the pink and purple of the song's cover" width="100%">

- **Themes:** Glass, Dark, Light, High contrast, plus two that change with every song:
  - **Song colour** paints the whole window in the album art's palette.
  - **Song cover** puts the full artwork behind your lyrics.
- Accent colour from the artwork, or a colour you pick.
- Corner radius, lyrics font (Inter, Segoe, Serif, Mono, Rounded), font scale, opacity.
- An optional thin progress line that stays visible when the controls are hidden.

### 🎛️ Full control (Premium or Free)
- **No login needed.** TopNote reads the song from the Spotify app and controls it through the OS media controls (Windows' media controls, or MPRIS on Linux): play/pause, skip, seek, shuffle and repeat, on Free and Premium.
- **Log in for more:** like songs, the queue, a **hover volume slider** (Premium) and music playing on your other devices.
- **Play with Spotify closed.** Press Play when nothing is playing and TopNote finds a player for you. With a Premium login and **Play music in TopNote** turned on, the music plays inside TopNote itself. Otherwise TopNote starts Spotify in the background, keeps its window out of sight, and shows a progress message while it connects.
- **Instant skips.** When the music plays inside TopNote, controls go straight to its player instead of through Spotify's servers. A skip shows the new song, artwork and lyrics in about a tenth of a second.
- **Built-in queue** *(with a login)*. See what's up next, with a dot showing whether each song's lyrics are already loaded. Click a song to skip straight to it. In a wide window the queue sits beside the lyrics, and in a tall window it sits under them. In a small window it opens as a popup when you ask for it.

### 📊 Your listening, kept on your PC
- Total listening time, plays, distinct songs, your **top songs and artists**, and how many of your plays had lyrics.
- A list of **songs you play that have no lyrics**, ready to fix with manual search.
- Stored locally in SQLite. It never leaves your machine and you can wipe it with one click.

## 📦 Install

1. Download **`TopNote_x.y.z_x64-setup.exe`** from the [latest release](https://github.com/imad-mahm/TopNote/releases/latest).
2. Run it. Windows SmartScreen may warn you because the installer isn't code-signed. Click **More info → Run anyway**.

Requires Windows 10 or 11. WebView2 ships with Windows 11; the installer fetches it on Windows 10 if needed.

**On Linux**, see [the Linux section](#-linux).

**On Android:** coming soon. 📱

## 🐧 Linux

TopNote runs on Linux too, with the same window, lyrics, themes, translation, stats and shortcuts. Grab the **`.deb`** (Debian, Ubuntu, Mint…) from the [latest release](https://github.com/imad-mahm/TopNote/releases/latest). On other distros, [build it yourself](#️-build-it-yourself).

```bash
sudo apt install ./TopNote_*_amd64.deb
```

**You need:** WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`, pulled in by the `.deb`), and **Spotify's desktop app** (the `.deb`, snap or Flatpak). TopNote reads and controls it through MPRIS, the standard Linux media interface, so everything that works with Spotify desktop works here. For the tray icon, GNOME needs the *AppIndicator* extension (Ubuntu has it on by default).

**What's different from Windows**

| | Linux |
|---|---|
| **Play music in TopNote** (its own player) | ❌ Not available. Spotify's Web Playback SDK needs Widevine DRM, which WebKitGTK doesn't have. Pressing Play with Spotify closed starts Spotify desktop in the background and hides its window instead. |
| **Windows media flyout** entry | ❌ Windows-only. Spotify desktop already shows itself in your desktop's media controls (GNOME, KDE…); TopNote controls that same player. |
| **Taskbar thumbnail buttons** | ❌ Windows-only. Use the tray menu, the window's controls, or your media keys. |
| **Always on top** | ✅ On X11, and on Wayland sessions through XWayland (TopNote starts as an X11 app there, because Wayland gives apps no control over their own stacking). It re-raises itself when another window takes focus. A game in *true* exclusive-fullscreen is drawn above everything on some desktops (GNOME in particular); borderless/windowed-fullscreen games are fine. |
| **Free-account controls** | ✅ Through Spotify's MPRIS interface. Shuffle and repeat depend on the Spotify build accepting them over MPRIS. |
| **Secrets** | ✅ Stored in your keyring (GNOME Keyring / KWallet). With no keyring running, TopNote falls back to a private (mode 0600) file in its config folder. |
| **Tray icon** | ✅ Click it for the menu (Linux trays don't report plain clicks, so *Show / Hide* is a menu item). |

Everything else (synced and word-by-word lyrics, translation, themes, overlay and click-through modes, queue, manual lyrics search, per-song timing, edge snapping, stats, autostart, global shortcuts) works the same.

## 🔑 Setup

Open TopNote, click **Start**, and play something in the **Spotify desktop app**. That's all: lyrics and playback controls work without a login, on Free and Premium.

### Optional: log in to Spotify (5 minutes, once, Premium)

A login adds the queue, likes, volume, music inside TopNote, and songs playing on your phone or other devices. TopNote talks to Spotify with **your own** developer app, so there is no shared server, no middleman, and nobody else's rate limit. Spotify requires the app's owner to have **Premium**. On Free, a friend with Premium can create the app and add you to it (Spotify allows up to 5 users per app).

1. Open the **[Spotify Developer Dashboard](https://developer.spotify.com/dashboard)** → **Create app**.
2. Give it any name, and set the **Redirect URI** to exactly:
   ```
   http://127.0.0.1:8898/callback
   ```
3. Tick **Web API** (and **Web Playback SDK** if you want music to play inside TopNote), then save.
4. In TopNote, open **Settings → Account**, paste the app's **Client ID**, click **Save**, then **Log in**.

With a Free account on a friend's app, volume and jumping ahead in the queue still don't work; Spotify limits those to Premium.

> 🔒 **Where your secrets go:** if you log in, the Spotify refresh token is stored in **Windows Credential Manager** (on Linux: your system keyring). It never appears in a settings file, the webview, or anywhere else.

## ⌨️ Shortcuts & gestures

| Do this | Get this |
|---|---|
| **Double-click** | Switch between lyrics and artwork |
| **Mouse wheel** | Volume (scrolls instead when over the lyrics) |
| **Ctrl + wheel** | Lyrics size |
| **Right-click** | Menu: overlay, queue, translation, timing, search, opacity, click-through… |
| **Click a lyric** | Jump to that line |
| **Hover the speaker** | Volume slider (click it to mute) |
| `Ctrl+Alt+M` | Show / hide TopNote |
| `Ctrl+Alt+L` | Toggle click-through |
| `Ctrl+Alt+V` | Switch view |
| `Ctrl+Alt+↑` / `↓` | Shift this song's lyrics ±50 ms |

You can rebind every global shortcut in **Settings → Behaviour**.

## ❓ FAQ

**The lyrics are a bit early or late.**
Right-click → **Song timing** to nudge them; TopNote remembers that offset for the song. If every song is off, use **Settings → Lyrics → Offset for all songs** instead.

**It found lyrics for the wrong song.**
Turn on **Settings → Advanced → Manual lyrics search**, then right-click → **Search lyrics…**.

**Can I reorder my queue from TopNote?**
No. Spotify's Web API can only *read* the queue and add to its end; it can't reorder or remove items. You *can* click a queued song to skip straight to it.

**Play music in TopNote doesn't do anything.** *(Windows only. On Linux this option doesn't exist; see [Linux](#-linux).)*
It needs Premium, and a login made with it turned on (Settings → Account shows **Log in again to enable** if yours is older). If TopNote's player can't play audio on your PC, it falls back to starting Spotify in the background. **Settings → Account → Show Spotify** brings back a Spotify window TopNote hid.

**Where are the taskbar buttons?**
They only appear when TopNote has a taskbar button, so turn off **Settings → Behaviour → Hide from taskbar**. (Windows only.)

**Is translation private?**
Translation sends the song's lyric lines (and nothing else) to Google Translate. It's off by default.

**Where does TopNote keep its data?**
Settings, the lyrics cache and listening stats are in `%APPDATA%\lb.imad.topnote` on Windows and `~/.config/lb.imad.topnote` on Linux. Settings → Diagnostics has an **Open** button.

## 🛠️ Build it yourself

You'll need [Node 22+](https://nodejs.org), [Rust (stable; MSVC on Windows)](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/). On Debian/Ubuntu that is:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev build-essential pkg-config
```

```bash
npm ci
npm run tauri dev       # run with hot reload
npm run verify          # every check: types, frontend and Rust tests, clippy
npm run tauri build     # Windows: …/bundle/nsis/TopNote_*_x64-setup.exe · Linux: …/bundle/deb
```

<details>
<summary><b>How it's put together</b></summary>

```
src/                      React UI: renders state, sends commands
  views/                  Player, LyricsView, Settings, Onboarding
  components/             ControlBar, QueuePanel, SearchPanel, ContextMenu…
  lib/clock.ts            smooth 60 fps position between API polls
src-tauri/src/            Rust core: all networking and secrets live here
  auth/                   Spotify PKCE login on a loopback port
  playback/               Web API poller, OS media session (SMTC / MPRIS), in-app player, Spotify launcher
  lyrics/                 LRCLIB client, resolver, SQLite cache
  translate.rs            translation + romanization (cached)
  stats.rs                local listening history
  taskbar.rs              thumbnail toolbar buttons (ITaskbarList3)
  media_session.rs        TopNote's entry in the Windows media flyout (SMTC)
  topmost.rs              keeps the window above games (Windows) · topmost_x11.rs does it on X11
  window.rs               always-on-top, snapping, click-through, tray, shortcuts
```

- **Track changes are instant, with few API calls.** TopNote's in-app player reports every change itself, so Spotify's servers are only checked every 15 s as a safety net. When Spotify desktop plays, the OS media session (SMTC on Windows, MPRIS on Linux) triggers an immediate refresh. Otherwise TopNote polls every second, plus once right after a song should end. The next song's artwork and colours are downloaded ahead of time, and one queue read serves both the lyrics prefetch and the queue panel.
- **A failing source gets a time-out.** If LRCLIB keeps failing, it's paused for a minute (a circuit breaker) instead of slowing every song down.
- **The webview never sees a token.** Every network call happens in Rust. The one exception is the hidden in-app player window, which needs a short-lived access token for Spotify's Web Playback SDK. The refresh token never leaves the OS credential store.

</details>

## 🤝 Contributing

Bug reports, feature ideas and PRs are welcome. TopNote ships for **Windows and Linux with the same version number**: a change should work on both (or be gated per platform and noted in the table above), and releases include both installers. [CONTRIBUTING.md](CONTRIBUTING.md) covers reporting problems, setup and the checks to run before opening a PR.

## ⚖️ Disclaimer

TopNote is an independent hobby project. It is **not affiliated with, endorsed by, or sponsored by Spotify AB**. Spotify is a trademark of Spotify AB.

The optional translation uses an unofficial Google Translate address, which may stop working at any time. Respect the terms of the services you use. Lyrics belong to their respective rights holders. The album covers and lyrics in the screenshots belong to their owners too, are shown only to demonstrate the app, and aren't covered by this project's licence. TopNote caches them on your PC for display only and never redistributes them.

## 📄 License

[MIT](LICENSE). Do what you like; a ⭐ is appreciated.
