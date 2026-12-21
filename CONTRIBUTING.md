# Contributing to TopNote

Bug reports, feature ideas and pull requests are welcome.

## Report a problem

Open an [issue](https://github.com/imad-mahm/TopNote/issues) with:

- your TopNote version and system (Windows 10/11, or your Linux distro and desktop)
- what you did, what you expected, and what happened
- `topnote.log`, if it might help: **Settings → Diagnostics → Open** shows the folder it's in

Never post your `sp_dc` cookie, or the `secrets.json` file some Linux systems have in that folder. Both give access to your Spotify account.

### Wrong or badly timed lyrics

- **Wrong timing:** right-click → **Song timing** to nudge it. TopNote remembers the offset for that song.
- **Wrong song:** click the source badge to try the next source, or turn on **Settings → Advanced → Manual lyrics search**.
- **Typos or missing lyrics:** the text comes from [LRCLIB](https://lrclib.net), Spotify or Musixmatch, so TopNote can't correct it.

If TopNote picks the wrong lyrics when a better match exists, please do open an issue. Include the song title, artist, album and length, and the source shown on the badge.

## Change the code

For anything bigger than a small fix, open an issue first so we can agree on the approach before you spend time on it.

1. Install the tools listed under [Build it yourself](README.md#️-build-it-yourself).
2. Fork and clone the repo, then:

   ```bash
   npm ci
   npm run tauri dev      # run with hot reload
   ```

   Quit an installed TopNote first. Only one copy runs at a time, and the development build uses the same settings.
3. Run every check before you open a pull request:

   ```bash
   npm run verify         # types, frontend tests, Rust tests, clippy
   ```

   To run it automatically before each push: `git config core.hooksPath .githooks`

[How it's put together](README.md#️-build-it-yourself) explains where things live.

### Rules

- **Windows and Linux ship together.** A change should work on both. If it can't, limit it to one platform and add it to the table in the README's [Linux section](README.md#-linux). You don't need both systems: GitHub runs the checks on each one, and you can say in the pull request which one you tried.
- **Secrets stay in the system's credential store.** The Spotify login and `sp_dc` must never reach `settings.json`, the logs or the interface.
- **Add a test** for new logic. Interface tests sit next to the code as `*.test.ts(x)`; Rust tests are at the bottom of each file.
- **New or changed setting?** Update `src-tauri/src/settings.rs`, the `Settings` type in `src/lib/ipc.ts` and the key list in `src/test/settings.test.ts`, then run `cargo test` in `src-tauri` with the environment variable `UPDATE_FIXTURES=1` and commit the updated file.
- **Android is coming soon.** The app isn't in this repo yet, but some shared code already checks for it (`isAndroid`, `target_os = "android"`). Please leave those checks in place.
- **Leave the version number alone.** It changes when a release is made.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
