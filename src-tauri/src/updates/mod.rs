use std::{cmp::Ordering, time::Duration};

use reqwest::{Client, StatusCode};
use semver::Version;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::{watch, Mutex};

const LATEST_RELEASE: &str =
    "https://api.github.com/repos/yashraut362/nothing-x-mac/releases/latest";
const RELEASE_TAG: &str = "https://github.com/yashraut362/nothing-x-mac/releases/tag/";
const CHECK_INTERVAL: Duration = Duration::from_secs(24 * 60 * 60);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "status", content = "version", rename_all = "camelCase")]
pub enum Status {
    Unchecked,
    Available(String),
    UpToDate,
    InstallerPending,
    NoRelease,
    RateLimited,
    Unavailable,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    state: String,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    assets: Vec<Asset>,
}

impl Release {
    fn status(&self, installed: &Version, platform: &str) -> Status {
        if self.draft || self.prerelease {
            return Status::UpToDate;
        }
        let version_text = self.tag_name.strip_prefix('v').unwrap_or(&self.tag_name);
        let Ok(version) = Version::parse(version_text) else { return Status::Unavailable };
        if !version.pre.is_empty() || version.cmp_precedence(installed) != Ordering::Greater {
            return Status::UpToDate;
        }

        let installer = match platform {
            "macos" => format!("Nothing-X-Mac-{version}-universal.dmg"),
            "windows" => format!("Nothing-X-Windows-{version}-x64-setup.exe"),
            _ => return Status::Unavailable,
        };
        if self.assets.iter().any(|asset| asset.name == installer && asset.state == "uploaded") {
            Status::Available(self.tag_name.clone())
        } else {
            Status::InstallerPending
        }
    }
}

fn http_failure(status: StatusCode, limit_exhausted: bool) -> Status {
    match status {
        StatusCode::NOT_FOUND => Status::NoRelease,
        StatusCode::TOO_MANY_REQUESTS => Status::RateLimited,
        StatusCode::FORBIDDEN if limit_exhausted => Status::RateLimited,
        _ => Status::Unavailable,
    }
}

pub struct Updates {
    client: Option<Client>,
    check_lock: Mutex<()>,
    status: watch::Sender<Status>,
}

impl Default for Updates {
    fn default() -> Self {
        Self {
            client: Client::builder()
                .user_agent("Nothing-X-update-check")
                .timeout(REQUEST_TIMEOUT)
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .ok(),
            check_lock: Mutex::new(()),
            status: watch::channel(Status::Unchecked).0,
        }
    }
}

impl Updates {
    async fn fetch(&self, installed: &Version) -> Status {
        let Some(client) = &self.client else { return Status::Unavailable };
        let Ok(response) = client.get(LATEST_RELEASE).send().await else {
            return Status::Unavailable;
        };
        if !response.status().is_success() {
            return http_failure(
                response.status(),
                response.headers().get("x-ratelimit-remaining").is_some_and(|value| value == "0"),
            );
        }
        match response.json::<Release>().await {
            Ok(release) => release.status(installed, crate::platform::NAME),
            Err(_) => Status::Unavailable,
        }
    }

    async fn check(&self, app: &AppHandle) -> Status {
        let Ok(_guard) = self.check_lock.try_lock() else {
            // A manual check during the background request shares its result.
            let _guard = self.check_lock.lock().await;
            return self.status.borrow().clone();
        };
        let status = self.fetch(&app.package_info().version).await;
        self.status.send_replace(status.clone());
        let _ = app.emit_to("popover", "updates:status", &status);
        status
    }
}

pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            app.state::<Updates>().check(&app).await;
            tokio::time::sleep(CHECK_INTERVAL).await;
        }
    });
}

#[tauri::command]
pub fn update_status(updates: State<'_, Updates>) -> Status {
    updates.status.borrow().clone()
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle, updates: State<'_, Updates>) -> Result<Status, ()> {
    Ok(updates.check(&app).await)
}

#[tauri::command]
pub fn open_update_release(app: AppHandle, updates: State<'_, Updates>) -> Result<(), String> {
    let Status::Available(tag) = update_status(updates) else {
        return Err("No update available.".into());
    };
    app.opener()
        .open_url(format!("{RELEASE_TAG}{tag}"), None::<&str>)
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests;
