//! Links the system opens the app with (tauri-plugin-deep-link):
//! `zotune://definition/itna` on any system. They are kept here as pages of
//! the app until the page asks for them (`take_links`), and the page is told
//! when more arrive (the `zotune-links` event): a link that starts the app
//! comes before the page can listen, and one that comes while it runs must
//! not be opened twice.

use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_deep_link::DeepLinkExt;

use crate::policy;

#[derive(Default)]
pub struct Links(Mutex<Vec<String>>);

impl Links {
    fn push(&self, urls: impl IntoIterator<Item = String>) {
        if let Ok(mut kept) = self.0.lock() {
            kept.extend(urls.into_iter().filter_map(|u| policy::deep_link_path(&u)));
        }
    }
}

/// Set up at start: what the app was opened with, and what comes after.
pub fn manage<R: Runtime>(app: &AppHandle<R>) {
    app.manage(Links::default());

    // Linux and Windows keep the scheme registration with the program; an
    // AppImage, or a build run from where it was built, registers it here.
    #[cfg(any(target_os = "linux", windows))]
    let _ = app.deep_link().register_all();

    if let Ok(Some(urls)) = app.deep_link().get_current() {
        app.state::<Links>().push(urls.into_iter().map(|u| u.to_string()));
    }

    let handle = app.clone();
    app.deep_link().on_open_url(move |event| {
        handle.state::<Links>().push(event.urls().into_iter().map(|u| u.to_string()));
        let _ = handle.emit("zotune-links", ());
        #[cfg(desktop)]
        if let Some(window) = handle.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    });
}

/// The pages linked to since the page last asked, oldest first; asking empties them.
#[tauri::command]
pub fn take_links(links: tauri::State<'_, Links>) -> Vec<String> {
    links.0.lock().map(|mut kept| std::mem::take(&mut *kept)).unwrap_or_default()
}
