//! Reads the app's version from package.json, the one place it is written
//! (scripts/app-version.mjs), so the shell reports the same yy.mm.dd.build
//! the page shows, without a second copy to keep in step.

use std::{env, fs, path::PathBuf};

fn main() {
    let root = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .expect("the repository root above src-tauri");
    let file = root.join("package.json");
    println!("cargo:rerun-if-changed={}", file.display());
    let text = fs::read_to_string(&file).unwrap_or_else(|err| panic!("{}: {err}", file.display()));
    let pkg: serde_json::Value = serde_json::from_str(&text).unwrap_or_else(|err| panic!("{}: {err}", file.display()));
    let stamped = pkg["version"].as_str().unwrap_or_else(|| panic!("{}: no \"version\"", file.display()));
    let version = display_version(stamped)
        .unwrap_or_else(|| panic!("{}: version {stamped:?} is not yy.mm.dd+build (as 26.12.30+15)", file.display()));
    println!("cargo:rustc-env=ZOTUNE_VERSION={version}");
    // Each command is a permission of its own ("allow-take-links"), granted to
    // the window in capabilities/; a command no capability lists cannot be
    // called from the page at all.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "take_links",
        "check_update",
        "install_update",
    ])))
    .expect("tauri build step");
}

/// 26.12.30+15 → 26.12.30.15
fn display_version(stamped: &str) -> Option<String> {
    let (date, build) = stamped.split_once('+')?;
    let parts: Vec<&str> = date.split('.').collect();
    let digits = |p: &str, n: usize| p.len() == n && p.bytes().all(|b| b.is_ascii_digit());
    let ok = parts.len() == 3
        && parts.iter().all(|p| digits(p, 2))
        && !build.is_empty()
        && !build.starts_with('0')
        && build.bytes().all(|b| b.is_ascii_digit());
    ok.then(|| format!("{date}.{build}"))
}
