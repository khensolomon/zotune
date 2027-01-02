//! zotune's native shell: one window showing the app (the release build of
//! `app/` in dist/web, the same files the website serves), on Windows,
//! macOS, Linux, Android and iOS.
//!
//! The page reaches the shell only through `window.zotune` (bridge.js), and
//! only what capabilities/ lists is allowed: the window's own buttons, and the
//! zotune:// links the app was opened with. Links to other sites open in the
//! system browser.

mod links;
mod policy;
#[cfg(desktop)]
mod update;

use tauri::{Runtime, WebviewUrl, WebviewWindowBuilder, utils::config::Color};
use url::Url;

/// The running build, `yy.mm.dd.build`, read from package.json by build.rs.
pub const VERSION: &str = env!("ZOTUNE_VERSION");

/// The page's light background, so the first paint is not a flash of another colour.
const BACKGROUND: Color = Color(0xff, 0xff, 0xff, 0xff);

/// How the window's own buttons are arranged, for the page's top bar:
/// macOS keeps its traffic lights over the bar, Windows and Linux get buttons
/// the page draws, and a phone has none.
fn frame() -> Option<&'static str> {
    if cfg!(target_os = "macos") {
        Some("inset")
    } else if cfg!(mobile) {
        None
    } else {
        Some("buttons")
    }
}

/// Run before the page's own scripts: `window.zotune` (bridge.js), told what
/// it cannot ask for without waiting.
fn init_script() -> String {
    let frame = frame().map_or("null".to_string(), |f| format!("{f:?}"));
    let native = format!("{{ os: {os:?}, frame: {frame}, version: {version:?} }}", os = std::env::consts::OS, version = VERSION);
    let script = include_str!("../bridge.js");
    assert!(script.contains("/* NATIVE */ null"), "bridge.js has no NATIVE placeholder");
    script.replacen("/* NATIVE */ null", &native, 1)
}

/// Where the bundled app is served from on this system, or the development
/// server under `tauri dev`.
fn app_origin<R: Runtime>(app: &tauri::App<R>) -> Url {
    match app.config().build.dev_url.clone() {
        Some(dev) if tauri::is_dev() => dev,
        _ => {
            let origin = if cfg!(any(windows, target_os = "android")) { "http://tauri.localhost/" } else { "tauri://localhost/" };
            Url::parse(origin).expect("a fixed address")
        }
    }
}

fn main_window<R: Runtime>(app: &tauri::App<R>) -> tauri::Result<()> {
    let base = app_origin(app);
    let on_navigate = app.handle().clone();
    let on_new = app.handle().clone();
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("zotune")
        .background_color(BACKGROUND)
        .initialization_script(init_script())
        // The window shows the app and nothing else.
        .on_navigation(move |url| {
            if policy::is_app_url(url, &base) || policy::is_blank(url) {
                return true;
            }
            open_outside(&on_navigate, url);
            false
        })
        // A link with target="_blank", or window.open: never a second window.
        .on_new_window(move |url, _features| {
            open_outside(&on_new, &url);
            tauri::webview::NewWindowResponse::Deny
        });

    #[cfg(desktop)]
    let builder = {
        let builder = builder.inner_size(1200.0, 820.0).min_inner_size(360.0, 480.0).visible(false);
        #[cfg(target_os = "macos")]
        let builder = builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(tauri::LogicalPosition::new(18.0, 20.0));
        #[cfg(not(target_os = "macos"))]
        let builder = builder.decorations(false);
        builder
    };

    let window = builder.build()?;
    #[cfg(desktop)]
    {
        // Shown once the saved size and place are restored, so it does not jump.
        use tauri_plugin_window_state::{StateFlags, WindowExt};
        let _ = window.restore_state(StateFlags::all());
        window.show()?;
    }
    #[cfg(mobile)]
    let _ = window;
    Ok(())
}

/// The system browser for http and https; nothing for any other address.
fn open_outside<R: Runtime>(app: &tauri::AppHandle<R>, url: &Url) {
    if policy::opens_outside(url) {
        use tauri_plugin_opener::OpenerExt;
        if let Err(err) = app.opener().open_url(url.as_str(), None::<&str>) {
            eprintln!("zotune: could not open {url}: {err}");
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder
        // A second launch (a zotune:// link clicked while the app is open)
        // brings the open window forward instead of opening another copy.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::new().skip_initial_state("main").build());

    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_haptics::init());

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_web_sheet::init())
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            links::manage(app.handle());
            #[cfg(desktop)]
            update::manage(app.handle());
            main_window(app)?;
            Ok(())
        })
        .invoke_handler(handlers())
        .run(tauri::generate_context!())
        .expect("zotune could not start");
}

#[cfg(desktop)]
fn handlers<R: Runtime>() -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![links::take_links, update::check_update, update::install_update]
}

/// A phone's app is kept current by its store.
#[cfg(mobile)]
fn handlers<R: Runtime>() -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![links::take_links]
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_bridge_is_told_about_the_shell() {
        let script = super::init_script();
        assert!(!script.contains("/* NATIVE */"));
        assert!(script.contains(&format!("version: {:?}", super::VERSION)));
    }
}
