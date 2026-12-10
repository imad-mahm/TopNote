//! "Late Night" screensaver (Windows). While Spotify plays and the PC sits idle, TopNote covers the
//! screens instead of Windows' own screen timeout, screensaver and lock.
//!
//! - Keep-awake: `SetThreadExecutionState(DISPLAY|SYSTEM)` while music plays (and 30 s after it stops),
//!   so Windows' display timer, screensaver and the lock that follows them never fire.
//! - Idle: `GetLastInputInfo` once a second; past the delay the screensaver windows open.
//! - Exiting a screensaver that opened by itself locks Windows (after a short grace, like Windows'
//!   own "On resume, display logon screen"). The secure lock screen itself can't be drawn over.
//! - Music stopped for 60 s: the screensaver closes (and locks, when it opened by itself).
use crate::state::AppState;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};
use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_NOT_PRESENT, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN};

/// Keep the display awake this long after music stops.
const HOLD_AFTER_STOP: Duration = Duration::from_secs(30);
/// Paused screensaver closes after this long.
const PAUSED_GRACE: Duration = Duration::from_secs(60);
/// Input this soon after an automatic start dismisses without locking (Windows' grace is 5 s).
const LOCK_GRACE: Duration = Duration::from_secs(10);

static OPEN: AtomicBool = AtomicBool::new(false);
static AUTO: AtomicBool = AtomicBool::new(false);
static OPENED_AT: Mutex<Option<Instant>> = Mutex::new(None);
/// TopNote's main window was showing (it's hidden while the screensaver is up, then shown again).
static MAIN_WAS_VISIBLE: AtomicBool = AtomicBool::new(false);

pub fn is_open() -> bool {
    OPEN.load(Ordering::Relaxed)
}

fn playing(st: &AppState) -> bool {
    let p = st.playback.lock().unwrap();
    p.is_playing && p.status == "ok"
}

pub fn open(app: &AppHandle, auto: bool) {
    if OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    // building windows on the main thread (tray clicks, sync commands) deadlocks on Windows
    let app = app.clone();
    std::thread::spawn(move || open_windows(&app, auto));
}

fn open_windows(app: &AppHandle, auto: bool) {
    AUTO.store(auto, Ordering::SeqCst);
    *OPENED_AT.lock().unwrap() = Some(Instant::now());
    let st = app.state::<Arc<AppState>>();
    let main = crate::window::main_window(app);
    let main_visible = main.as_ref().is_some_and(|w| w.is_visible().unwrap_or(false));
    MAIN_WAS_VISIBLE.store(main_visible, Ordering::SeqCst);
    if let (true, Some(w)) = (main_visible, &main) {
        let _ = w.hide();
    }
    let chosen = st.settings().saver_displays;
    let monitors = app.available_monitors().unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten().and_then(|m| m.name().cloned());
    let names: Vec<Option<String>> = monitors.iter().map(|m| m.name().cloned()).collect();
    // nothing chosen, or none of the chosen displays connected: the primary display
    let use_primary = !chosen.iter().any(|c| names.iter().any(|n| n.as_ref() == Some(c)));
    let mut focus = None;
    for (i, m) in monitors.iter().enumerate() {
        let show = if use_primary { names[i] == primary || (primary.is_none() && i == 0) } else { names[i].as_ref().is_some_and(|n| chosen.contains(n)) };
        let url = if show { "index.html#saver" } else { "index.html#black" };
        let Ok(w) = WebviewWindowBuilder::new(app, format!("saver-{i}"), WebviewUrl::App(url.into()))
            .title("TopNote")
            .decorations(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .resizable(false)
            .shadow(false)
            .visible(false)
            .background_color(tauri::window::Color(0, 0, 0, 255))
            .additional_browser_args(crate::window::BROWSER_ARGS)
            .build()
        else {
            continue;
        };
        let _ = w.set_position(PhysicalPosition::new(m.position().x, m.position().y));
        let _ = w.set_size(PhysicalSize::new(m.size().width, m.size().height));
        let _ = w.set_fullscreen(true);
        hide_from_alt_tab(&w);
        let _ = w.show();
        if show && focus.is_none() {
            focus = Some(w);
        }
    }
    if let Some(w) = focus {
        let _ = w.set_focus();
    }
    log::info!("screensaver: open ({})", if auto { "idle" } else { "manual" });
    let s = st.settings();
    if s.saver_glow && s.saver_beat_sync {
        let app = app.clone();
        std::thread::Builder::new().name("beat".into()).spawn(move || beat::run(app)).ok();
    }
}

pub fn close(app: &AppHandle, lock: bool) {
    if !OPEN.swap(false, Ordering::SeqCst) {
        return;
    }
    for (label, w) in app.webview_windows() {
        if label.starts_with("saver-") {
            let _ = w.destroy();
        }
    }
    if MAIN_WAS_VISIBLE.load(Ordering::SeqCst) {
        if let Some(w) = crate::window::main_window(app) {
            let _ = w.show();
        }
    }
    log::info!("screensaver: closed{}", if lock { ", locking" } else { "" });
    if lock {
        let _ = unsafe { windows::Win32::System::Shutdown::LockWorkStation() };
    }
}

/// Esc, a key or the exit button. A screensaver that opened by itself then locks Windows.
pub fn exit_by_user(app: &AppHandle) {
    let shown_for = OPENED_AT.lock().unwrap().map(|t| t.elapsed()).unwrap_or_default();
    close(app, AUTO.load(Ordering::SeqCst) && shown_for > LOCK_GRACE);
}

/// WS_EX_TOOLWINDOW keeps the screensaver out of Alt+Tab (skip_taskbar only hides the taskbar button).
fn hide_from_alt_tab(w: &tauri::WebviewWindow) {
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_TOOLWINDOW};
    let Ok(h) = w.hwnd() else { return };
    let h = windows::Win32::Foundation::HWND(h.0 as _);
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(h, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW.0 as isize);
    }
}

fn idle_for() -> Duration {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    if !unsafe { GetLastInputInfo(&mut li) }.as_bool() {
        return Duration::ZERO;
    }
    Duration::from_millis(unsafe { GetTickCount() }.wrapping_sub(li.dwTime) as u64)
}

/// (someone is at the desktop: not locked / switched user, ok to open: no fullscreen game, video or presentation)
fn desktop_state() -> (bool, bool) {
    // QUNS_BUSY isn't used: overlays (FPS counters, game bars) make Windows report it all the time
    match unsafe { SHQueryUserNotificationState() } {
        Ok(q) => (q != QUNS_NOT_PRESENT, q != QUNS_NOT_PRESENT && q != QUNS_RUNNING_D3D_FULL_SCREEN && q != QUNS_PRESENTATION_MODE && !foreground_fullscreen()),
        Err(_) => (true, !foreground_fullscreen()),
    }
}

/// The active window covers its whole monitor (a borderless game, a fullscreen video), the desktop itself aside.
fn foreground_fullscreen() -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
    use windows::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow, GetWindowRect};
    unsafe {
        let h = GetForegroundWindow();
        if h.is_invalid() {
            return false;
        }
        let mut class = [0u16; 32];
        let n = GetClassNameW(h, &mut class) as usize;
        let class = String::from_utf16_lossy(&class[..n]);
        if class == "Progman" || class == "WorkerW" {
            return false;
        }
        let mut r = RECT::default();
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if GetWindowRect(h, &mut r).is_err() || !GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut mi).as_bool() {
            return false;
        }
        let m = mi.rcMonitor;
        r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom
    }
}

fn keep_awake(on: bool) {
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
    let flags = if on { ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS };
    unsafe { SetThreadExecutionState(flags) };
}

/// A machine inactivity limit set by Group Policy locks the PC whatever apps ask for.
pub fn inactivity_limit_secs() -> Option<u32> {
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD};
    let mut v = 0u32;
    let mut size = 4u32;
    let r = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            w!("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System"),
            w!("InactivityTimeoutSecs"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut v as *mut u32 as _),
            Some(&mut size),
        )
    };
    (r.is_ok() && v > 0).then_some(v)
}

pub fn spawn(app: AppHandle, st: Arc<AppState>) {
    std::thread::Builder::new()
        .name("saver".into())
        .spawn(move || {
            // SetThreadExecutionState is per thread: this thread holds the request for the app.
            let mut holding = false;
            let mut last_play: Option<Instant> = None;
            loop {
                std::thread::sleep(Duration::from_secs(1));
                let s = st.settings();
                let on = playing(&st);
                if on {
                    last_play = Some(Instant::now());
                }
                let (present, may_open) = desktop_state();
                // locked: let the lock screen's own display timeout run, keep only the system awake for the music
                let hold = s.saver_auto && present && last_play.is_some_and(|t| t.elapsed() < HOLD_AFTER_STOP);
                if hold != holding {
                    keep_awake(hold);
                    holding = hold;
                    log::info!("screensaver: keep-awake {}", if hold { "on" } else { "off" });
                }
                if is_open() {
                    let opened = OPENED_AT.lock().unwrap().unwrap_or_else(Instant::now);
                    let quiet_since = last_play.map_or(opened, |t| t.max(opened));
                    if !present {
                        close(&app, false); // Win+L: don't greet the user with it again after signing in
                    } else if !on && quiet_since.elapsed() > PAUSED_GRACE {
                        close(&app, AUTO.load(Ordering::SeqCst));
                    }
                } else if s.saver_auto && on && may_open && idle_for() >= Duration::from_secs(s.saver_delay_secs.max(15)) {
                    open(&app, true);
                }
            }
        })
        .ok();
}

/// Beat level from what the PC is playing (WASAPI loopback of the default output, never a microphone),
/// sent to the screensaver ~30 times a second as `saver://beat` (0..1).
mod beat {
    use super::*;
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

    pub fn run(app: AppHandle) {
        if let Err(e) = capture(&app) {
            log::info!("screensaver: beat capture unavailable ({e}), breathing instead");
        }
    }

    fn capture(app: &AppHandle) -> windows::core::Result<()> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let dev = en.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let client: IAudioClient = dev.Activate(CLSCTX_ALL, None)?;
            let fmt = client.GetMixFormat()?;
            let (ch, rate, bits) = ((*fmt).nChannels as usize, (*fmt).nSamplesPerSec as f32, (*fmt).wBitsPerSample);
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 2_000_000, 0, fmt, None)?;
            // shortcut: assumes the shared mix format is 32-bit float (Windows' default); anything else is skipped
            if bits != 32 || ch == 0 {
                return Err(windows::core::Error::new(windows::core::HRESULT(-1), "mix format is not float"));
            }
            let cap: IAudioCaptureClient = client.GetService()?;
            let st = app.state::<Arc<AppState>>();
            let a = 1.0 - (-2.0 * std::f32::consts::PI * 150.0 / rate).exp(); // ~150 Hz low-pass
            let (mut lp, mut avg, mut out, mut sent) = (0f32, 1e-4f32, 0f32, -1f32);
            let mut running = false;
            while is_open() {
                std::thread::sleep(Duration::from_millis(33));
                if !playing(&st) {
                    if running {
                        let _ = client.Stop();
                        let _ = client.Reset();
                        running = false;
                        let _ = app.emit("saver://beat", 0.0f32);
                        sent = 0.0;
                    }
                    continue;
                }
                if !running {
                    client.Start()?;
                    running = true;
                }
                let (mut sum, mut n) = (0f32, 0usize);
                while cap.GetNextPacketSize()? > 0 {
                    let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0u32, 0u32);
                    cap.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                    if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 == 0 && !data.is_null() {
                        let s = std::slice::from_raw_parts(data as *const f32, frames as usize * ch);
                        for f in s.chunks_exact(ch) {
                            let x = f.iter().sum::<f32>() / ch as f32;
                            lp += a * (x - lp);
                            sum += lp * lp;
                        }
                    }
                    n += frames as usize;
                    cap.ReleaseBuffer(frames)?;
                }
                let e = if n > 0 { sum / n as f32 } else { 0.0 };
                avg = avg * 0.97 + e * 0.03;
                let hit = level(e, avg);
                out = hit.max(out * 0.86);
                if (out - sent).abs() > 0.02 {
                    let _ = app.emit("saver://beat", out);
                    sent = out;
                }
            }
            let _ = client.Stop();
        }
        Ok(())
    }

    /// Onset strength: how far this block's bass energy rises above the recent average.
    pub(super) fn level(e: f32, avg: f32) -> f32 {
        if avg < 1e-7 {
            return 0.0;
        }
        ((e / avg - 1.1) / 1.4).clamp(0.0, 1.0)
    }

    #[cfg(test)]
    mod tests {
        #[test]
        fn onset_level() {
            assert_eq!(super::level(0.01, 0.01), 0.0);
            assert!(super::level(0.03, 0.01) > 0.6);
            assert_eq!(super::level(1.0, 0.0), 0.0);
        }
    }
}
