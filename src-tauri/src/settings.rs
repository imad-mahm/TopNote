use crate::error::Result;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Shortcuts {
    pub toggle_window: String,
    pub click_through: String,
    pub toggle_view: String,
    pub offset_up: String,
    pub offset_down: String,
}

impl Default for Shortcuts {
    fn default() -> Self {
        Self {
            toggle_window: "ctrl+alt+m".into(),
            click_through: "ctrl+alt+l".into(),
            toggle_view: "ctrl+alt+v".into(),
            offset_up: "ctrl+alt+up".into(),
            offset_down: "ctrl+alt+down".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub client_id: String,
    pub onboarded: bool,
    pub provider_order: Vec<String>,
    pub offset_ms: i64,
    pub font_scale: f64,
    pub word_sync: bool,
    /// Opacity of the window's background (0 = fully see-through).
    pub bg_opacity: f64,
    /// Opacity of the lyrics, titles and artwork. Controls are never faded.
    pub text_opacity: f64,
    pub blur_background: bool,
    /// "artwork" | "spotify" | "fixed"
    pub accent_mode: String,
    pub fixed_accent: String,
    pub skip_taskbar: bool,
    pub autostart: bool,
    pub snap_edges: bool,
    /// "artwork" | "lyrics"
    pub view: String,
    pub shortcuts: Shortcuts,
    /// Per-track lyric offset (ms), added on top of `offset_ms`.
    pub track_offsets: HashMap<String, i64>,
    /// "off" | "translate" | "romanize" | "both"
    pub translation_mode: String,
    pub translate_to: String,
    /// Lyrics-only floating overlay.
    pub overlay: bool,
    pub overlay_bg_opacity: f64,
    /// Advanced: manual lyrics search & pick.
    pub manual_search: bool,
    /// Show the queue beside or under the lyrics when the window has room (a popup otherwise).
    pub dock_queue: bool,
    /// "glass" | "dark" | "light" | "contrast" | "songColor" | "songCover"
    pub theme: String,
    pub radius: f64,
    /// "inter" | "segoe" | "serif" | "mono" | "rounded"
    pub lyric_font: String,
    pub mini_progress: bool,
    pub taskbar_buttons: bool,
    pub record_stats: bool,
    /// Play music inside TopNote (Premium, Web Playback SDK) or start Spotify hidden when nothing is playing.
    pub in_app_playback: bool,
    /// Keep the main window above other windows (the pin in the title bar).
    pub always_on_top: bool,
    /// Screensaver (Windows): open while music plays and the PC is idle, and keep Windows' own timeout away.
    pub saver_auto: bool,
    pub saver_delay_secs: u64,
    /// Seconds without input before the screensaver's controls fade out.
    pub saver_controls_secs: u64,
    /// "last" | "lyrics" | "album"
    pub saver_default_view: String,
    /// The view used last ("lyrics" | "album").
    pub saver_view: String,
    /// Lyric style: "constellation"
    pub saver_style: String,
    pub saver_text_scale: f64,
    /// Pulse view: show the current lyric line under the disk.
    pub saver_pulse_lyrics: bool,
    /// Pulse view: "bars" round the disk or a "wave" outline.
    pub saver_pulse_shape: String,
    /// Look for a newer TopNote on GitHub at start and every 12 h.
    pub check_updates: bool,
    /// Lock Windows when leaving the screensaver: "auto" (only when it opened by itself), "always", "never".
    pub saver_lock: String,
    pub saver_glow: bool,
    pub saver_glow_thickness: f64,
    pub saver_glow_spread: f64,
    /// Glow follows the music's bass (WASAPI loopback); otherwise it breathes slowly.
    pub saver_beat_sync: bool,
    /// How strongly the edge glow reacts to the beat (1 = default, 0 = steady).
    pub saver_glow_pulse: f64,
    /// Fixed glow colour; empty = from the artwork.
    pub saver_glow_color: String,
    /// Monitor names that show the screensaver (others go black); empty = primary display.
    pub saver_displays: Vec<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            client_id: String::new(),
            onboarded: false,
            provider_order: vec!["lrclib".into(), "spotify".into(), "musixmatch".into()],
            offset_ms: 0,
            font_scale: 1.0,
            word_sync: true,
            bg_opacity: 1.0,
            text_opacity: 1.0,
            blur_background: true,
            accent_mode: "artwork".into(),
            fixed_accent: "#8ee6a8".into(),
            skip_taskbar: false,
            autostart: false,
            snap_edges: true,
            view: "artwork".into(),
            shortcuts: Shortcuts::default(),
            track_offsets: HashMap::new(),
            translation_mode: "off".into(),
            translate_to: "en".into(),
            overlay: false,
            overlay_bg_opacity: 0.35,
            manual_search: false,
            dock_queue: true,
            theme: "glass".into(),
            radius: 12.0,
            lyric_font: "inter".into(),
            mini_progress: true,
            taskbar_buttons: true,
            record_stats: true,
            in_app_playback: false,
            always_on_top: true,
            saver_auto: false,
            saver_delay_secs: 60,
            saver_controls_secs: 5,
            saver_default_view: "last".into(),
            saver_view: "lyrics".into(),
            saver_style: "constellation".into(),
            saver_text_scale: 1.0,
            saver_pulse_lyrics: true,
            saver_pulse_shape: "bars".into(),
            check_updates: true,
            saver_lock: "auto".into(),
            saver_glow: true,
            saver_glow_thickness: 0.0,
            saver_glow_spread: 180.0,
            saver_beat_sync: true,
            saver_glow_pulse: 1.0,
            saver_glow_color: String::new(),
            saver_displays: vec![],
        }
    }
}

pub fn path(dir: &Path) -> PathBuf {
    dir.join("settings.json")
}

pub fn load(dir: &Path) -> Settings {
    let mut s: Settings = std::fs::read_to_string(path(dir))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .map(migrate)
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();
    s.in_app_playback &= crate::playback::sdk::SUPPORTED;
    s
}

/// Brings settings files of older versions up to date.
fn migrate(mut v: Value) -> Value {
    if let Some(o) = v.as_object_mut() {
        // Before 1.3 one `opacity` faded the whole window; it now becomes both the background and text opacity.
        if let Some(old) = o.remove("opacity") {
            o.entry("bgOpacity").or_insert(old.clone());
            o.entry("textOpacity").or_insert(old);
        }
        // Up to 1.7 Spotify came first. This key only exists in files from then, so an order the user
        // chooses later is never touched.
        if o.remove("spotifySecretsUrl").is_some()
            && o.get("providerOrder") == Some(&serde_json::json!(["spotify", "musixmatch", "lrclib"]))
        {
            o.remove("providerOrder");
        }
    }
    v
}

impl Settings {
    /// The background opacity in the current mode (the lyrics overlay keeps its own).
    pub fn effective_bg_opacity(&self) -> f64 {
        if self.overlay { self.overlay_bg_opacity } else { self.bg_opacity }
    }
}

pub fn save(dir: &Path, s: &Settings) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    std::fs::write(path(dir), serde_json::to_string_pretty(s)?)?;
    Ok(())
}

/// Shallow-merge a JSON patch into settings (nested objects merged one level deep).
pub fn merge(current: &Settings, patch: &Value) -> Result<Settings> {
    let mut v = serde_json::to_value(current)?;
    if let (Some(dst), Some(src)) = (v.as_object_mut(), patch.as_object()) {
        for (k, val) in src {
            match (dst.get_mut(k), val) {
                (Some(Value::Object(d)), Value::Object(s)) => {
                    for (k2, v2) in s {
                        d.insert(k2.clone(), v2.clone());
                    }
                }
                _ => {
                    dst.insert(k.clone(), val.clone());
                }
            }
        }
    }
    let mut out: Settings = serde_json::from_value(v)?;
    // A zero per-track offset is the same as none; keep the map small.
    out.track_offsets.retain(|_, v| *v != 0);
    out.in_app_playback &= crate::playback::sdk::SUPPORTED;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn merge_patch() {
        let s = Settings::default();
        let m = merge(&s, &serde_json::json!({"offsetMs": 150, "shortcuts": {"toggleView": "ctrl+shift+v"}})).unwrap();
        assert_eq!(m.offset_ms, 150);
        assert_eq!(m.shortcuts.toggle_view, "ctrl+shift+v");
        assert_eq!(m.shortcuts.toggle_window, "ctrl+alt+m");
        let m = merge(&m, &serde_json::json!({"trackOffsets": {"a": 100, "b": 200}})).unwrap();
        let m = merge(&m, &serde_json::json!({"trackOffsets": {"a": 0}})).unwrap();
        assert_eq!(m.track_offsets.get("b"), Some(&200));
        assert!(!m.track_offsets.contains_key("a"));
    }

    #[test]
    fn old_opacity_migrates() {
        let s: Settings = serde_json::from_value(migrate(serde_json::json!({"opacity": 0.6}))).unwrap();
        assert_eq!((s.bg_opacity, s.text_opacity), (0.6, 0.6));
        let s: Settings = serde_json::from_value(migrate(serde_json::json!({"opacity": 0.6, "bgOpacity": 0.0}))).unwrap();
        assert_eq!((s.bg_opacity, s.text_opacity), (0.0, 0.6));
    }

    #[test]
    fn old_default_provider_order_migrates_once() {
        let order = |v| serde_json::from_value::<Settings>(migrate(v)).unwrap().provider_order;
        let old = ["spotify", "musixmatch", "lrclib"];
        let custom = ["musixmatch", "spotify", "lrclib"];
        assert_eq!(order(serde_json::json!({"spotifySecretsUrl": "x", "providerOrder": old})), Settings::default().provider_order);
        assert_eq!(order(serde_json::json!({"spotifySecretsUrl": "x", "providerOrder": custom})), custom);
        // chosen by the user in a newer version
        assert_eq!(order(serde_json::json!({"providerOrder": old})), old);
    }

    /// The frontend's tests use these defaults (src/test/settings.default.json), and a frontend test checks
    /// the file has exactly the keys of the TypeScript `Settings` type: together they keep both sides in step.
    /// After changing a default or adding a setting: `UPDATE_FIXTURES=1 cargo test` rewrites the file.
    #[test]
    fn defaults_match_the_frontend_fixture() {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/test/settings.default.json");
        let ours = serde_json::to_value(Settings::default()).unwrap();
        if std::env::var_os("UPDATE_FIXTURES").is_some() {
            std::fs::write(&path, serde_json::to_string_pretty(&ours).unwrap() + "\n").unwrap();
        }
        let theirs: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(ours, theirs, "settings defaults changed: run `UPDATE_FIXTURES=1 cargo test` and commit the fixture");
    }

    #[test]
    fn unknown_and_missing_keys_fall_back_to_defaults() {
        let s: Settings = serde_json::from_value(migrate(serde_json::json!({"saverLock": "always", "noSuchKey": 1}))).unwrap();
        assert_eq!(s.saver_lock, "always");
        assert_eq!(s.saver_glow_pulse, Settings::default().saver_glow_pulse);
    }
}
