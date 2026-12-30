//! The shell's decisions that need no window: which addresses are the app
//! itself, which leave it for the browser, and how a zotune:// link becomes a
//! page of the app. Kept apart so each rule is tested on its own (`cargo test`).

use url::Url;

/// The scheme of links that open the app (`zotune://definition/itna`).
pub const SCHEME: &str = "zotune";

/// Is `url` a page of the app being served from `base`?
///
/// Compared by scheme, host and port. The app is served from `tauri://localhost`
/// (macOS, Linux, iOS) or `http://tauri.localhost` (Windows, Android), and from
/// the development server's address under `tauri dev`. A file dropped on the
/// window, a `data:` address or another host is not the app.
pub fn is_app_url(url: &Url, base: &Url) -> bool {
    let host = url.host_str().unwrap_or("");
    !host.is_empty()
        && url.scheme() == base.scheme()
        && Some(host) == base.host_str()
        && url.port_or_known_default() == base.port_or_known_default()
}

/// The empty document a frame starts from: allowed, and not the app.
pub fn is_blank(url: &Url) -> bool {
    url.scheme() == "about" && matches!(url.path(), "blank" | "srcdoc")
}

/// Only http and https leave the app, to the system browser; anything else
/// (file:, javascript:, another app's scheme) goes nowhere.
pub fn opens_outside(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "http")
}

/// The page of the app a link names: `zotune://definition/itna` is
/// `/definition/itna`. None for any other address.
pub fn deep_link_path(link: &str) -> Option<String> {
    let url = Url::parse(link).ok()?;
    if url.scheme() != SCHEME {
        return None;
    }
    let mut path = format!("/{}{}", url.host_str().unwrap_or(""), url.path());
    while path.len() > 1 && path.ends_with('/') {
        path.pop();
    }
    if let Some(query) = url.query() {
        path.push('?');
        path.push_str(query);
    }
    Some(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn the_app_is_its_own_origin_only() {
        let base = u("tauri://localhost/");
        assert!(is_app_url(&u("tauri://localhost/definition/itna"), &base));
        assert!(!is_app_url(&u("tauri://other/"), &base));
        assert!(!is_app_url(&u("https://localhost/"), &base));
        assert!(!is_app_url(&u("file:///etc/passwd"), &base));
        assert!(!is_app_url(&u("data:text/html,x"), &base));
        let dev = u("http://127.0.0.1:5173/");
        assert!(is_app_url(&u("http://127.0.0.1:5173/about"), &dev));
        assert!(!is_app_url(&u("http://127.0.0.1:8080/"), &dev));
    }

    #[test]
    fn only_the_web_opens_outside() {
        assert!(opens_outside(&u("https://www.paypal.com/donate?x=1")));
        assert!(opens_outside(&u("http://example.com/")));
        for bad in ["file:///etc/passwd", "javascript:alert(1)", "mailto:a@b.c", "zotune://definition/x"] {
            assert!(!opens_outside(&u(bad)), "{bad}");
        }
        assert!(is_blank(&u("about:blank")));
        assert!(!is_blank(&u("about:config")));
    }

    #[test]
    fn links_become_pages_of_the_app() {
        assert_eq!(deep_link_path("zotune://definition/itna").as_deref(), Some("/definition/itna"));
        assert_eq!(deep_link_path("zotune://definition/it%20na").as_deref(), Some("/definition/it%20na"));
        assert_eq!(deep_link_path("zotune://definition/itna/").as_deref(), Some("/definition/itna"));
        assert_eq!(deep_link_path("zotune://about").as_deref(), Some("/about"));
        assert_eq!(deep_link_path("zotune://").as_deref(), Some("/"));
        assert_eq!(deep_link_path("zotune://definition?q=itna").as_deref(), Some("/definition?q=itna"));
        assert_eq!(deep_link_path("https://zotune.com/definition/itna"), None);
        assert_eq!(deep_link_path("not a link"), None);
    }
}
