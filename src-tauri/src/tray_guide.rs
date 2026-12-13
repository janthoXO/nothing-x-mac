use tauri::{AppHandle, Manager, Webview, Window, WindowEvent};

const LABEL: &str = "tray-guide";
const STARTUP_FLAG: &str = "--startup";
const RUNNING: &str = "Nothing X is running in the system tray";
const ALREADY_RUNNING: &str = "Nothing X is already running";

pub fn is_startup(args: impl IntoIterator<Item = String>) -> bool {
    args.into_iter().skip(1).any(|arg| arg == STARTUP_FLAG)
}

pub fn on_page_load(webview: &Webview) {
    if webview.label() != LABEL {
        return;
    }
    let already_running = webview.window().title().is_ok_and(|title| title == ALREADY_RUNNING);
    let _ = webview.eval(heading_script(already_running));
}

fn heading_script(already_running: bool) -> String {
    format!("document.documentElement.toggleAttribute('data-already-running', {already_running})")
}

pub fn show(app: &AppHandle, already_running: bool) {
    let title = if already_running { ALREADY_RUNNING } else { RUNNING };
    let Some(window) = app.get_webview_window(LABEL) else { return };
    let result = (|| -> tauri::Result<()> {
        window.set_title(title)?;
        let _ = window.eval(heading_script(already_running));
        window.show()?;
        window.set_focus()
    })();
    if let Err(error) = result {
        eprintln!("[tray-guide] could not open guide: {error}");
    }
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() == LABEL {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}
