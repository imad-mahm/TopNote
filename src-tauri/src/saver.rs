//! "Late Night" screensaver (Windows). While Spotify plays and the PC sits idle, TopNote covers the
//! screens instead of Windows' own screen timeout, screensaver and lock.
//!
//! - Keep-awake: `SetThreadExecutionState(DISPLAY|SYSTEM)` while music plays (and 30 s after it stops),
//!   so Windows' display timer, screensaver and the lock that follows them never fire.
//! - Idle: `GetLastInputInfo` once a second; past the delay the screensaver windows open.
//! - Exiting locks Windows per `saver_lock` (default: only one that opened by itself, after a short
//!   grace, like Windows' own "On resume, display logon screen"). The lock screen can't be drawn over.
//! - Music stopped for 60 s: a screensaver that opened by itself closes. One opened by hand stays,
//!   with the screen kept on, until the user leaves it.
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
    // always captured: the Pulse view's bars need the spectrum even with the beat-synced glow off
    let s = st.settings();
    let beats = s.saver_glow && s.saver_beat_sync;
    let app = app.clone();
    std::thread::Builder::new().name("beat".into()).spawn(move || beat::run(app, beats)).ok();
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

/// Esc, a key or the exit button: locks Windows per `saver_lock`.
pub fn exit_by_user(app: &AppHandle) {
    let shown_for = OPENED_AT.lock().unwrap().map(|t| t.elapsed()).unwrap_or_default();
    let mode = app.state::<Arc<AppState>>().settings().saver_lock;
    close(app, locks(&mode, AUTO.load(Ordering::SeqCst), shown_for > LOCK_GRACE));
}

/// `saver_lock`: "always", "never", or "auto" = only a screensaver that opened by itself, after the grace.
fn locks(mode: &str, auto: bool, past_grace: bool) -> bool {
    match mode {
        "always" => true,
        "never" => false,
        _ => auto && past_grace,
    }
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
                // locked: let the lock screen's own display timeout run, keep only the system awake for the music.
                // A screensaver opened by hand stays (and keeps the screen on) until the user leaves it.
                let manual = is_open() && !AUTO.load(Ordering::SeqCst);
                let hold = present && (manual || s.saver_auto && last_play.is_some_and(|t| t.elapsed() < HOLD_AFTER_STOP));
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
                    } else if !manual && !on && quiet_since.elapsed() > PAUSED_GRACE {
                        close(&app, locks(&s.saver_lock, AUTO.load(Ordering::SeqCst), true));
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

    pub fn run(app: AppHandle, beats: bool) {
        if let Err(e) = capture(&app, beats) {
            log::info!("screensaver: beat capture unavailable ({e}), breathing instead");
        }
    }

    fn capture(app: &AppHandle, beats: bool) -> windows::core::Result<()> {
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
            let mut ring = vec![0f32; FFT_N];
            let mut pos = 0usize;
            let mut bands = Bands::new(rate);
            while is_open() {
                std::thread::sleep(Duration::from_millis(33));
                if !playing(&st) {
                    if running {
                        let _ = client.Stop();
                        let _ = client.Reset();
                        running = false;
                        let _ = app.emit("saver://beat", 0.0f32);
                        let _ = app.emit("saver://spectrum", vec![0u8; BANDS]);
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
                            ring[pos] = x;
                            pos = (pos + 1) % FFT_N;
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
                if n > 0 {
                    let _ = app.emit("saver://spectrum", bands.compute(&ring, pos));
                }
                if beats && (out - sent).abs() > 0.02 {
                    let _ = app.emit("saver://beat", out);
                    sent = out;
                }
            }
            let _ = client.Stop();
        }
        Ok(())
    }

    pub(super) const FFT_N: usize = 2048;
    pub(super) const BANDS: usize = 48;

    /// Log-spaced bands (40 Hz – 16 kHz) of the last FFT_N samples, 0–255, for the Pulse view's bars.
    pub(super) struct Bands {
        window: Vec<f32>,
        /// [first, last) FFT bin of each band
        edges: Vec<(usize, usize)>,
        bin_hz: f32,
    }

    impl Bands {
        pub fn new(rate: f32) -> Self {
            let bin_hz = rate / FFT_N as f32;
            let (lo, hi) = (40f32, 16_000f32.min(rate / 2.0 - bin_hz));
            let edges = (0..BANDS)
                .map(|i| {
                    let f = |k: f32| lo * (hi / lo).powf(k / BANDS as f32);
                    let a = (f(i as f32) / bin_hz).floor() as usize;
                    let b = ((f(i as f32 + 1.0) / bin_hz).ceil() as usize).max(a + 1);
                    (a.max(1), b.max(a.max(1) + 1))
                })
                .collect();
            let window = (0..FFT_N)
                .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / FFT_N as f32).cos())
                .collect();
            Self { window, edges, bin_hz }
        }

        /// `ring` is a circular buffer whose oldest sample is at `start`.
        pub fn compute(&mut self, ring: &[f32], start: usize) -> Vec<u8> {
            let mut re: Vec<f32> = (0..FFT_N).map(|i| ring[(start + i) % FFT_N] * self.window[i]).collect();
            let mut im = vec![0f32; FFT_N];
            fft(&mut re, &mut im);
            let norm = 4.0 / FFT_N as f32; // a full-scale sine reads ~1.0 through a Hann window
            self.edges
                .iter()
                .map(|&(a, b)| {
                    let m = (a..b).map(|k| (re[k] * re[k] + im[k] * im[k]).sqrt()).fold(0f32, f32::max) * norm;
                    // +3 dB per octave above 1 kHz (and less below): music's highs are quieter than its bass
                    let hz = (a + b) as f32 * 0.5 * self.bin_hz;
                    let db = 20.0 * m.max(1e-9).log10() + 3.0 * (hz / 1000.0).log2();
                    (((db + 60.0) / 54.0).clamp(0.0, 1.0) * 255.0) as u8
                })
                .collect()
        }
    }

    /// In-place iterative radix-2 FFT; the length must be a power of two.
    pub(super) fn fft(re: &mut [f32], im: &mut [f32]) {
        let n = re.len();
        let mut j = 0;
        for i in 1..n {
            let mut bit = n >> 1;
            while j & bit != 0 {
                j ^= bit;
                bit >>= 1;
            }
            j |= bit;
            if i < j {
                re.swap(i, j);
                im.swap(i, j);
            }
        }
        let mut len = 2;
        while len <= n {
            let ang = -2.0 * std::f32::consts::PI / len as f32;
            for s in (0..n).step_by(len) {
                for k in 0..len / 2 {
                    let (wr, wi) = ((ang * k as f32).cos(), (ang * k as f32).sin());
                    let (a, b) = (s + k, s + k + len / 2);
                    let (tr, ti) = (re[b] * wr - im[b] * wi, re[b] * wi + im[b] * wr);
                    re[b] = re[a] - tr;
                    im[b] = im[a] - ti;
                    re[a] += tr;
                    im[a] += ti;
                }
            }
            len <<= 1;
        }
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

        #[test]
        fn sine_lands_in_its_band() {
            use super::*;
            let rate = 48_000.0;
            let mut b = Bands::new(rate);
            let hz = 1000.0;
            let ring: Vec<f32> = (0..FFT_N).map(|i| 0.5 * (2.0 * std::f32::consts::PI * hz * i as f32 / rate).sin()).collect();
            let out = b.compute(&ring, 0);
            let peak = (0..BANDS).max_by_key(|&i| out[i]).unwrap();
            let (lo, hi) = b.edges[peak];
            // bands share their edge bins, so a sine may peak in the neighbour by one bin
            assert!(((lo - 1) as f32 * b.bin_hz..=(hi + 1) as f32 * b.bin_hz).contains(&hz), "peak band {peak}");
            assert!(out[peak] > 200, "loud sine is near the top: {}", out[peak]);
            assert!(out[0] < 60 && out[BANDS - 1] < 60, "far bands stay low");
            assert_eq!(Bands::new(rate).compute(&vec![0.0; FFT_N], 0), vec![0u8; BANDS]);
        }
    }
}

#[cfg(test)]
mod lock_tests {
    #[test]
    fn lock_setting() {
        use super::locks;
        assert!(locks("always", false, false));
        assert!(!locks("never", true, true));
        assert!(locks("auto", true, true));
        assert!(!locks("auto", false, true), "a saver opened by hand never locks in auto");
        assert!(!locks("auto", true, false), "nor in the first seconds");
    }
}
