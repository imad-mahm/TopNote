//! Update check against the GitHub releases of TopNote. Windows installs in place (download the NSIS
//! installer, verify it, run it silently, restart); Linux opens the release page (a .deb needs root).
use crate::error::{msg, Result};
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const LATEST: &str = "https://api.github.com/repos/imad-mahm/TopNote/releases/latest";
const EVERY: Duration = Duration::from_secs(12 * 3600);

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    pub version: String,
    pub notes: String,
    /// the release page
    pub page: String,
    /// the installer for this platform, if the release has one
    pub asset: Option<Asset>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub name: String,
    pub url: String,
    pub size: u64,
    /// "sha256:<hex>" when GitHub provides it
    pub digest: Option<String>,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    digest: Option<String>,
}

/// "1.10.0" > "1.9.3"; a leading "v" and anything after "-" are ignored.
fn parse(v: &str) -> Vec<u64> {
    v.trim_start_matches('v').split('-').next().unwrap_or("").split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

pub fn newer(latest: &str, current: &str) -> bool {
    parse(latest) > parse(current)
}

/// The asset this platform installs from.
fn wanted(name: &str) -> bool {
    if cfg!(windows) {
        name.starts_with("TopNote_") && name.ends_with("_x64-setup.exe")
    } else {
        name.starts_with("TopNote_") && name.ends_with("_amd64.deb")
    }
}

/// The latest release if it is newer than this build.
pub async fn check(http: &reqwest::Client) -> Result<Option<Update>> {
    let r: GhRelease = http
        .get(LATEST)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    if r.draft || r.prerelease || !newer(&r.tag_name, env!("CARGO_PKG_VERSION")) {
        return Ok(None);
    }
    let asset = r.assets.into_iter().find(|a| wanted(&a.name)).map(|a| Asset {
        name: a.name,
        url: a.browser_download_url,
        size: a.size,
        digest: a.digest,
    });
    Ok(Some(Update { version: r.tag_name.trim_start_matches('v').to_string(), notes: r.body, page: r.html_url, asset }))
}

/// Checks shortly after start and then every 12 h (when enabled); tells the windows once per version.
pub fn spawn(app: AppHandle, st: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(20)).await;
        let mut told = String::new();
        loop {
            if st.settings().check_updates {
                match check(&st.http).await {
                    Ok(Some(u)) if u.version != told => {
                        log::info!("update: {} available", u.version);
                        told = u.version.clone();
                        let _ = app.emit("update://available", &u);
                    }
                    Ok(_) => {}
                    Err(e) => log::info!("update: check failed ({e})"),
                }
            }
            tokio::time::sleep(EVERY).await;
        }
    });
}

/// Windows: download, verify (size, and SHA-256 when GitHub lists one), run silently, restart.
/// Elsewhere: open the release page.
pub async fn install(app: &AppHandle, http: &reqwest::Client, u: Update) -> Result<()> {
    #[cfg(not(windows))]
    {
        let _ = http;
        tauri_plugin_opener::OpenerExt::opener(app).open_url(&u.page, None::<&str>).map_err(|e| msg(e.to_string()))
    }
    #[cfg(windows)]
    {
        // re-read the release instead of trusting what the page sent back
        let _ = u;
        let fresh = check(http).await?.ok_or_else(|| msg("TopNote is already up to date"))?;
        let a = fresh.asset.ok_or_else(|| msg("this release has no Windows installer"))?;
        if !wanted(&a.name) || !a.url.starts_with("https://github.com/imad-mahm/TopNote/releases/download/") {
            return Err(msg("unexpected download location"));
        }
        log::info!("update: downloading {}", a.name);
        let bytes = http
            .get(&a.url)
            .timeout(Duration::from_secs(300))
            .send()
            .await?
            .error_for_status()?
            .bytes()
            .await?;
        if bytes.len() as u64 != a.size {
            return Err(msg("download incomplete"));
        }
        if let Some(d) = &a.digest {
            use sha2::{Digest, Sha256};
            let hex: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
            if d.strip_prefix("sha256:").is_some_and(|want| !want.eq_ignore_ascii_case(&hex)) {
                return Err(msg("download is corrupt (checksum mismatch)"));
            }
        }
        let dir = std::env::temp_dir().join("topnote-update");
        std::fs::create_dir_all(&dir)?;
        let setup = dir.join(&a.name);
        std::fs::write(&setup, &bytes)?;
        let exe = std::env::current_exe()?;
        // after TopNote has quit: install silently, then start the new version
        let script = dir.join("update.cmd");
        std::fs::write(
            &script,
            format!(
                "@echo off\r\nping -n 3 127.0.0.1 >nul\r\n\"{}\" /S\r\nstart \"\" \"{}\"\r\n",
                setup.display(),
                exe.display()
            ),
        )?;
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("cmd").arg("/C").arg(&script).creation_flags(CREATE_NO_WINDOW).spawn()?;
        log::info!("update: installing {}, restarting", fresh.version);
        app.exit(0);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(newer("v1.10.0", "1.9.3"));
        assert!(newer("1.6.1", "1.6.0"));
        assert!(!newer("v1.6.0", "1.6.0"));
        assert!(!newer("1.5.9", "1.6.0"));
        assert!(newer("2.0", "1.99.99"));
    }

    #[test]
    fn picks_the_platform_installer() {
        assert_eq!(wanted("TopNote_1.6.0_x64-setup.exe"), cfg!(windows));
        assert_eq!(wanted("TopNote_1.6.0_amd64.deb"), !cfg!(windows));
        assert!(!wanted("evil.exe"));
    }
}
