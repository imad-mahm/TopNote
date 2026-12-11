use crate::state::AppState;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const SNAP_PX: i32 = 16;

/// WebView2 arguments for every TopNote window. They must match across windows (they share one
/// browser process), so this is also set for "main" in tauri.conf.json. Autoplay is allowed so the
/// hidden in-app player can start music that was sent to it from Spotify Connect. Background,
/// occlusion and intensive timer throttling are off: the player window is always hidden, and when
/// Chromium slowed its page down (worse once a stall made it silent) the audio buffer ran dry and
/// music cut out for seconds at a time, especially behind fullscreen games.
pub const BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,HardwareMediaKeyHandling,IntensiveWakeUpThrottling,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

pub struct TrayState {
    pub click_through: CheckMenuItem<Wry>,
    saver_auto: Option<CheckMenuItem<Wry>>,
    saver_delays: Vec<(u64, CheckMenuItem<Wry>)>,
    saver_displays: Vec<(String, CheckMenuItem<Wry>)>,
}

#[cfg(windows)]
const SAVER_DELAYS: [u64; 5] = [60, 120, 300, 600, 900];

/// Keep the tray's screensaver check marks in step with the settings.
pub fn sync_tray(app: &AppHandle, s: &crate::settings::Settings) {
    let Some(t) = app.try_state::<TrayState>() else { return };
    if let Some(a) = &t.saver_auto {
        let _ = a.set_checked(s.saver_auto);
    }
    for (secs, item) in &t.saver_delays {
        let _ = item.set_checked(*secs == s.saver_delay_secs);
    }
    let primary = app.primary_monitor().ok().flatten().and_then(|m| m.name().cloned());
    for (name, item) in &t.saver_displays {
        let on = if s.saver_displays.is_empty() { Some(name) == primary.as_ref() } else { s.saver_displays.contains(name) };
        let _ = item.set_checked(on);
    }
}

#[cfg(windows)]
type SaverMenu = (tauri::menu::Submenu<Wry>, CheckMenuItem<Wry>, Vec<(u64, CheckMenuItem<Wry>)>, Vec<(String, CheckMenuItem<Wry>)>);

#[cfg(windows)]
fn saver_menu(app: &AppHandle) -> tauri::Result<SaverMenu> {
    use tauri::menu::Submenu;
    let start = MenuItem::with_id(app, "saver:start", "Start screensaver now", true, None::<&str>)?;
    let auto = CheckMenuItem::with_id(app, "saver:auto", "Auto screensaver while music plays", true, false, None::<&str>)?;
    let delays: Vec<_> = SAVER_DELAYS
        .iter()
        .filter_map(|s| {
            let label = format!("{} min", s / 60);
            CheckMenuItem::with_id(app, format!("saver:delay:{s}"), label, true, false, None::<&str>).ok().map(|i| (*s, i))
        })
        .collect();
    let delay = Submenu::with_id(app, "saver:delays", "Idle delay", true)?;
    for (_, i) in &delays {
        delay.append(i)?;
    }
    let displays: Vec<_> = app
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .enumerate()
        .filter_map(|(i, m)| {
            let name = m.name()?.clone();
            let label = format!("Display {} ({}×{})", i + 1, m.size().width, m.size().height);
            CheckMenuItem::with_id(app, format!("saver:display:{name}"), label, true, false, None::<&str>).ok().map(|c| (name, c))
        })
        .collect();
    let disp = Submenu::with_id(app, "saver:displays", "Displays", true)?;
    for (_, i) in &displays {
        disp.append(i)?;
    }
    let menu = Submenu::with_id_and_items(app, "saver", "Screensaver", true, &[&start, &auto, &delay, &disp])?;
    Ok((menu, auto, delays, displays))
}

fn on_saver_menu(app: &AppHandle, id: &str) {
    let st = app.state::<Arc<AppState>>();
    let s = st.settings();
    let patch = if id == "saver:start" {
        #[cfg(windows)]
        crate::saver::open(app, false);
        return;
    } else if id == "saver:auto" {
        serde_json::json!({ "saverAuto": !s.saver_auto })
    } else if let Some(secs) = id.strip_prefix("saver:delay:").and_then(|v| v.parse::<u64>().ok()) {
        serde_json::json!({ "saverDelaySecs": secs })
    } else if let Some(name) = id.strip_prefix("saver:display:") {
        let primary = app.primary_monitor().ok().flatten().and_then(|m| m.name().cloned());
        let mut list = s.saver_displays.clone();
        if list.is_empty() {
            list.extend(primary);
        }
        if let Some(i) = list.iter().position(|n| n == name) {
            list.remove(i);
        } else {
            list.push(name.to_string());
        }
        serde_json::json!({ "saverDisplays": list })
    } else {
        return;
    };
    crate::commands::patch_settings(app, patch);
    sync_tray(app, &st.settings()); // a check item flips itself on click; put it back if nothing changed
}

pub fn toggle_visible(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    let st = app.state::<Arc<AppState>>();
    if w.is_visible().unwrap_or(true) {
        let _ = w.hide();
        st.window_visible.store(false, Ordering::Relaxed);
    } else {
        let _ = w.show();
        let _ = w.set_focus();
        st.window_visible.store(true, Ordering::Relaxed);
        st.poll_now.notify_one();
    }
}

pub fn show(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        app.state::<Arc<AppState>>().window_visible.store(true, Ordering::Relaxed);
    }
}

pub fn set_click_through(app: &AppHandle, on: bool) {
    if let Some(w) = main_window(app) {
        let _ = w.set_ignore_cursor_events(on);
    }
    if let Some(t) = app.try_state::<TrayState>() {
        let _ = t.click_through.set_checked(on);
    }
    let _ = app.emit("window://clickThrough", on);
}

/// What the window was before fullscreen, so leaving it (or quitting while in it) puts it back.
enum Restore {
    Bounds(PhysicalPosition<i32>, PhysicalSize<u32>),
    Maximized,
}
static RESTORE: Mutex<Option<Restore>> = Mutex::new(None);

pub fn is_fullscreen(app: &AppHandle) -> bool {
    main_window(app).and_then(|w| w.is_fullscreen().ok()).unwrap_or(false)
}

pub fn set_fullscreen(app: &AppHandle, on: bool) {
    let Some(w) = main_window(app) else { return };
    if on != w.is_fullscreen().unwrap_or(false) {
        if on {
            *RESTORE.lock().unwrap() = if w.is_maximized().unwrap_or(false) {
                Some(Restore::Maximized)
            } else if let (Ok(p), Ok(s)) = (w.outer_position(), w.inner_size()) {
                Some(Restore::Bounds(p, s))
            } else {
                None
            };
            let _ = w.set_fullscreen(true);
            let _ = w.set_shadow(false);
            show_resize_borders(&w, false);
        } else {
            let _ = w.set_fullscreen(false);
            show_resize_borders(&w, true);
            match RESTORE.lock().unwrap().take() {
                Some(Restore::Bounds(p, s)) => {
                    let _ = w.set_size(s);
                    let _ = w.set_position(p);
                }
                Some(Restore::Maximized) => {
                    let _ = w.maximize();
                }
                None => {}
            }
            let st = app.state::<Arc<AppState>>();
            apply_shadow(&w, &st.settings());
        }
    }
    #[cfg(windows)]
    if app.state::<Arc<AppState>>().settings().always_on_top {
        crate::topmost::raise(app);
    }
    let _ = app.emit("window://fullscreen", on);
}

/// Tauri covers undecorated windows with an invisible child window whose edges are the resize
/// handles. It removes it when maximised but not in fullscreen, where its never-painted top strip
/// showed as a white bar. Hidden in fullscreen (nothing to resize there), shown again after.
#[cfg(windows)]
fn show_resize_borders(w: &WebviewWindow, on: bool) {
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowExW, ShowWindow, SW_HIDE, SW_SHOWNA};
    let Ok(parent) = w.hwnd() else { return };
    let parent = windows::Win32::Foundation::HWND(parent.0 as _);
    if let Ok(child) = unsafe { FindWindowExW(Some(parent), None, w!("TAURI_DRAG_RESIZE_BORDERS"), None) } {
        let _ = unsafe { ShowWindow(child, if on { SW_SHOWNA } else { SW_HIDE }) };
    }
}

#[cfg(not(windows))]
fn show_resize_borders(_: &WebviewWindow, _: bool) {}

/// The Windows drop shadow and 1px frame would outline a see-through window, so they go
/// once the background is mostly transparent.
pub fn apply_shadow(w: &WebviewWindow, s: &crate::settings::Settings) {
    if w.is_fullscreen().unwrap_or(false) {
        return;
    }
    let _ = w.set_shadow(s.effective_bg_opacity() >= 0.5);
}

fn click_through_on(app: &AppHandle) -> bool {
    app.try_state::<TrayState>().and_then(|t| t.click_through.is_checked().ok()).unwrap_or(false)
}

pub fn open_settings(app: &AppHandle) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.unminimize();
        return w.set_focus();
    }
    let mut b = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("index.html#settings".into()))
        .title("TopNote Settings")
        .inner_size(480.0, 620.0)
        .min_inner_size(420.0, 480.0)
        .always_on_top(true)
        .additional_browser_args(BROWSER_ARGS)
        .resizable(true);
    if let Some(main) = main_window(app) {
        if let Ok(pos) = main.outer_position() {
            b = b.position(pos.x as f64 + 40.0, pos.y as f64 + 40.0);
        }
    }
    b.build()?;
    Ok(())
}

/// Clamp the restored window into a visible monitor (the saved position may be off-screen).
pub fn ensure_on_screen(w: &WebviewWindow) {
    let (Ok(pos), Ok(size), Ok(monitors)) = (w.outer_position(), w.outer_size(), w.available_monitors()) else { return };
    let visible = monitors.iter().any(|m| {
        let mp = m.position();
        let ms = m.size();
        pos.x + 40 < mp.x + ms.width as i32 && pos.x + size.width as i32 > mp.x + 40 && pos.y >= mp.y - 10 && pos.y + 20 < mp.y + ms.height as i32
    });
    if !visible {
        let _ = w.center();
    }
}

/// Only a normal window snaps; a maximised, fullscreen or minimised one must not be moved.
fn snappable(w: &WebviewWindow) -> bool {
    !(w.is_maximized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) || w.is_minimized().unwrap_or(false))
}

fn snap(w: &WebviewWindow) {
    let (Ok(pos), Ok(size), Ok(Some(mon))) = (w.outer_position(), w.outer_size(), w.current_monitor()) else { return };
    let wa = mon.work_area();
    let (left, top) = (wa.position.x, wa.position.y);
    let (right, bottom) = (left + wa.size.width as i32, top + wa.size.height as i32);
    let (mut x, mut y) = (pos.x, pos.y);
    let (w_, h_) = (size.width as i32, size.height as i32);
    if (x - left).abs() <= SNAP_PX {
        x = left;
    } else if (x + w_ - right).abs() <= SNAP_PX {
        x = right - w_;
    }
    if (y - top).abs() <= SNAP_PX {
        y = top;
    } else if (y + h_ - bottom).abs() <= SNAP_PX {
        y = bottom - h_;
    }
    if (x, y) != (pos.x, pos.y) {
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

pub fn setup_main(app: &AppHandle, st: Arc<AppState>) {
    let Some(w) = main_window(app) else { return };
    ensure_on_screen(&w);
    let s = st.settings();
    let _ = w.set_skip_taskbar(s.skip_taskbar);
    let _ = w.set_always_on_top(s.always_on_top);
    apply_shadow(&w, &s);

    // Debounced edge snapping: runs ~180ms after the window stops moving.
    let gen = Arc::new(AtomicU64::new(0));
    let save_gen = Arc::new(AtomicU64::new(0));
    let w2 = w.clone();
    let st2 = st.clone();
    w.on_window_event(move |e| match e {
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
            save_bounds_soon(&w2, &save_gen);
            if !matches!(e, tauri::WindowEvent::Moved(_)) {
                return;
            }
            if !st2.settings().snap_edges || !snappable(&w2) {
                return;
            }
            let my = gen.fetch_add(1, Ordering::SeqCst) + 1;
            let gen = gen.clone();
            let w = w2.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(180)).await;
                // checked again here: a maximise also sends Moved, and moving a maximised window
                // un-maximises it (double-click maximised for a moment, then shrank back)
                if gen.load(Ordering::SeqCst) == my && snappable(&w) {
                    snap(&w);
                }
            });
        }
        #[cfg(any(windows, target_os = "linux"))]
        tauri::WindowEvent::Focused(false) => {
            if st2.settings().always_on_top {
                crate::topmost::raise(w2.app_handle());
            }
        }
        tauri::WindowEvent::CloseRequested { api, .. } => {
            // Closing the main window hides it to tray instead of quitting.
            api.prevent_close();
            let _ = w2.hide();
            st2.window_visible.store(false, Ordering::Relaxed);
        }
        _ => {}
    });

    // Re-raising over fullscreen games / other topmost windows lives in `topmost.rs`.
}

/// Save the window's size and place ~1 s after it stops changing, not only on a clean exit, which a
/// crash, a forced kill, the installer or a Windows restart skip (it then came back at an old size).
/// Never in fullscreen: that would save the screen's size.
fn save_bounds_soon(w: &WebviewWindow, gen: &Arc<AtomicU64>) {
    use tauri_plugin_window_state::{AppHandleExt, StateFlags};
    let my = gen.fetch_add(1, Ordering::SeqCst) + 1;
    let (gen, w) = (gen.clone(), w.clone());
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(1000)).await;
        if gen.load(Ordering::SeqCst) == my && !w.is_fullscreen().unwrap_or(true) {
            let _ = w.app_handle().save_window_state(StateFlags::SIZE | StateFlags::POSITION);
        }
    });
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "toggle", "Show / Hide", true, None::<&str>)?;
    let view = MenuItem::with_id(app, "view", "Toggle lyrics / artwork", true, None::<&str>)?;
    let ct = CheckMenuItem::with_id(app, "clickthrough", "Click-through", true, false, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &view, &ct, &sep, &settings, &quit])?;
    #[allow(unused_mut)]
    let mut tray = TrayState { click_through: ct.clone(), saver_auto: None, saver_delays: vec![], saver_displays: vec![] };
    #[cfg(windows)]
    {
        let (sub, auto, delays, displays) = saver_menu(app)?;
        menu.insert(&sub, 3)?;
        tray.saver_auto = Some(auto);
        tray.saver_delays = delays;
        tray.saver_displays = displays;
    }
    app.manage(tray);
    sync_tray(app, &app.state::<Arc<AppState>>().settings());

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().unwrap())
        .tooltip("TopNote")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "toggle" => toggle_visible(app),
            "view" => {
                let _ = app.emit("ui://toggleView", ());
            }
            "clickthrough" => {
                // CheckMenuItem already flipped its own state
                let on = click_through_on(app);
                set_click_through(app, on);
            }
            "settings" => {
                let _ = open_settings(app);
            }
            "quit" => app.exit(0),
            id if id.starts_with("saver:") => on_saver_menu(app, id),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                toggle_visible(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn register_shortcuts(app: &AppHandle, st: &AppState) {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let sc = st.settings().shortcuts;
    let pairs = [
        (sc.toggle_window, "toggle"),
        (sc.click_through, "clickthrough"),
        (sc.toggle_view, "view"),
        (sc.offset_up, "offsetUp"),
        (sc.offset_down, "offsetDown"),
    ];
    for (accel, action) in pairs {
        let Ok(shortcut) = accel.parse::<Shortcut>() else {
            log::warn!("invalid shortcut {accel}");
            continue;
        };
        let res = gs.on_shortcut(shortcut, move |app, _s, ev| {
            if ev.state != ShortcutState::Pressed {
                return;
            }
            match action {
                "toggle" => toggle_visible(app),
                "clickthrough" => {
                    let on = !click_through_on(app);
                    set_click_through(app, on);
                }
                "view" => {
                    let _ = app.emit("ui://toggleView", ());
                }
                "offsetUp" | "offsetDown" => {
                    let delta = if action == "offsetUp" { 50 } else { -50 };
                    crate::commands::bump_offset(app, delta);
                }
                _ => {}
            }
        });
        if let Err(e) = res {
            log::warn!("could not register {accel}: {e}");
        }
    }
}

/// Linux: the size saved in the window-state file at startup, if any. Read here rather than from the
/// plugin's cache, which is overwritten by the first move/resize event.
#[cfg(target_os = "linux")]
static SAVED_SIZE: std::sync::Mutex<Option<(u32, u32)>> = std::sync::Mutex::new(None);
#[cfg(target_os = "linux")]
static SETTLED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(target_os = "linux")]
fn read_saved_size(config_dir: &std::path::Path) -> Option<(u32, u32)> {
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(config_dir.join(".window-state.json")).ok()?).ok()?;
    let m = &v["main"];
    let (w, h) = (m["width"].as_u64()? as u32, m["height"].as_u64()? as u32);
    (w >= 100 && h >= 60).then_some((w, h))
}

/// Linux: show the main window where it was last. Position can be set before the window is on
/// screen; size has to wait for the first paint (see [`linux_settle`]).
#[cfg(target_os = "linux")]
pub fn linux_show_main(app: &AppHandle, config_dir: &std::path::Path) {
    use tauri_plugin_window_state::{StateFlags, WindowExt};
    let saved = read_saved_size(config_dir);
    *SAVED_SIZE.lock().unwrap() = saved;
    let Some(w) = main_window(app) else { return };
    if saved.is_some() {
        let _ = w.restore_state(StateFlags::POSITION);
    }
    let _ = w.show();
}

/// Linux: called when the main page has loaded. A moment later (after the first paint) restore the
/// saved size, or centre the window on a first run.
#[cfg(target_os = "linux")]
pub fn linux_settle(app: &AppHandle) {
    if SETTLED.swap(true, Ordering::AcqRel) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(500)).await;
        let Some(w) = main_window(&app) else { return };
        match *SAVED_SIZE.lock().unwrap() {
            Some((width, height)) => {
                let _ = w.set_size(tauri::PhysicalSize::new(width, height));
            }
            None => {
                let _ = w.center();
            }
        }
    });
}
