mod native_session;

#[cfg(target_os = "macos")]
fn disable_injected_edit_menu_items() {
    use objc2_foundation::{NSString, NSUserDefaults};

    let defaults = NSUserDefaults::standardUserDefaults();
    defaults.setBool_forKey(true, &NSString::from_str("NSDisabledDictationMenuItem"));
    defaults.setBool_forKey(
        true,
        &NSString::from_str("NSDisabledCharacterPaletteMenuItem"),
    );
}

const RUNNING_BUILD_ID: &str = include_str!("../build-id");

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopBuildIds {
    running_build_id: String,
    installed_build_id: Option<String>,
}

fn bundle_dir_of(exe: &std::path::Path) -> Option<std::path::PathBuf> {
    let bundle = exe.ancestors().nth(3)?;
    (bundle.extension()? == "app").then(|| bundle.to_path_buf())
}

fn running_bundle_dir() -> Option<std::path::PathBuf> {
    bundle_dir_of(&std::env::current_exe().ok()?)
}

fn read_build_id(bundle: &std::path::Path) -> Option<String> {
    std::fs::read_to_string(bundle.join("Contents").join("Resources").join("build-id"))
        .ok()
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
}

fn staged_bundle_dir(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    let name = running_bundle_dir()
        .and_then(|b| b.file_name().map(|n| n.to_os_string()))
        .unwrap_or_else(|| "sageControl.app".into());
    Some(app.path().app_data_dir().ok()?.join("staged").join(name))
}

fn staged_update(app: &tauri::AppHandle) -> Option<(std::path::PathBuf, String)> {
    let dir = staged_bundle_dir(app)?;
    let id = read_build_id(&dir)?;
    Some((dir, id))
}

fn install_staged(staged: &std::path::Path, live: &std::path::Path) -> std::io::Result<()> {
    let name = live.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let old = live.with_file_name(format!("{name}.old"));
    let _ = std::fs::remove_dir_all(&old);
    if live.exists() {
        std::fs::rename(live, &old)?;
    }
    if let Err(error) = move_bundle(staged, live) {
        let _ = std::fs::rename(&old, live);
        return Err(error);
    }
    let _ = std::fs::remove_dir_all(&old);
    Ok(())
}

fn move_bundle(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
    match std::fs::rename(from, to) {
        Ok(()) => Ok(()),
        Err(error) if error.raw_os_error() == Some(libc::EXDEV) => {
            let status = std::process::Command::new("/bin/cp").arg("-R").arg(from).arg(to).status()?;
            if !status.success() {
                return Err(std::io::Error::other(format!("cp -R exited with {status}")));
            }
            std::fs::remove_dir_all(from)
        }
        Err(error) => Err(error),
    }
}

fn apply_staged_bundle(app: &tauri::AppHandle) -> Result<bool, String> {
    let Some((staged, staged_id)) = staged_update(app) else { return Ok(false) };
    if staged_id == RUNNING_BUILD_ID.trim() {
        let _ = std::fs::remove_dir_all(&staged);
        return Ok(false);
    }
    let live = running_bundle_dir().ok_or_else(|| "not running from an .app bundle".to_owned())?;
    install_staged(&staged, &live)
        .map_err(|error| format!("could not install {} over {}: {error}", staged.display(), live.display()))?;
    Ok(true)
}

#[tauri::command]
fn installed_build_id(app: tauri::AppHandle) -> Option<String> {
    use tauri::Manager;
    if let Some((_, id)) = staged_update(&app) {
        return Some(id);
    }
    let path = app.path().resource_dir().ok()?.join("build-id");
    std::fs::read_to_string(path)
        .ok()
        .map(|s| s.trim().to_string())
}

#[tauri::command]
fn desktop_build_ids(app: tauri::AppHandle) -> DesktopBuildIds {
    DesktopBuildIds {
        running_build_id: RUNNING_BUILD_ID.trim().to_owned(),
        installed_build_id: installed_build_id(app),
    }
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    match apply_staged_bundle(&app) {
        Ok(true) => log::info!("staged update installed — relaunching"),
        Ok(false) => {}
        Err(error) => log::error!("staged update not applied, relaunching as-is: {error}"),
    }
    app.restart();
}

#[tauri::command]
async fn spawn_local_session(
    request: native_session::NativeSessionRequest,
) -> native_session::NativeSessionResult {
    tauri::async_runtime::spawn_blocking(move || native_session::spawn_local_session(request))
        .await
        .unwrap_or_else(|error| native_session::NativeSessionResult::Error {
            error_message: format!("Desktop session launch failed: {error}"),
        })
}

#[tauri::command]
fn session_smoke_request() -> Result<Option<native_session::NativeSessionRequest>, String> {
    std::env::var_os("SAGECONTROL_SESSION_SMOKE_REQUEST")
        .map(|raw| serde_json::from_str(&raw.to_string_lossy()).map_err(|error| error.to_string()))
        .transpose()
}

#[tauri::command]
fn complete_session_smoke(
    app: tauri::AppHandle,
    result: native_session::NativeSessionResult,
) -> Result<(), String> {
    let marker_path = std::env::var_os("SAGECONTROL_STARTUP_SMOKE_FILE")
        .ok_or_else(|| "Session smoke mode is not active".to_owned())?;
    if std::env::var_os("SAGECONTROL_SESSION_SMOKE_REQUEST").is_none() {
        return Err("Session smoke mode is not active".to_owned());
    }
    let serialized = serde_json::to_vec(&result).map_err(|error| error.to_string())?;
    std::fs::write(marker_path, serialized).map_err(|error| error.to_string())?;
    let exit_code = if matches!(result, native_session::NativeSessionResult::Success { .. }) {
        0
    } else {
        1
    };
    app.exit(exit_code);
    Ok(())
}

#[tauri::command]
async fn request_microphone_access(app: tauri::AppHandle) -> bool {
    #[cfg(target_os = "macos")]
    {
        use std::sync::mpsc;

        let (sender, receiver) = mpsc::channel();
        if app
            .run_on_main_thread(move || request_macos_microphone_access(sender))
            .is_err()
        {
            return false;
        }

        return tauri::async_runtime::spawn_blocking(move || receiver.recv().unwrap_or(false))
            .await
            .unwrap_or(false);
    }

    #[cfg(not(target_os = "macos"))]
    false
}

#[cfg(target_os = "macos")]
fn request_macos_microphone_access(sender: std::sync::mpsc::Sender<bool>) {
    use block2::{DynBlock, RcBlock};
    use objc2::runtime::Bool;
    use objc2_av_foundation::{AVAuthorizationStatus, AVCaptureDevice, AVMediaTypeAudio};
    let Some(audio_media_type) = (unsafe { AVMediaTypeAudio }) else {
        log::error!("AVMediaTypeAudio is unavailable");
        let _ = sender.send(false);
        return;
    };

    let status = unsafe { AVCaptureDevice::authorizationStatusForMediaType(audio_media_type) };
    if status == AVAuthorizationStatus::Authorized {
        let _ = sender.send(true);
        return;
    }
    if status != AVAuthorizationStatus::NotDetermined {
        let _ = sender.send(false);
        return;
    }

    let handler = RcBlock::new(move |granted: Bool| {
        let _ = sender.send(granted.as_bool());
    });
    let handler: &DynBlock<dyn Fn(Bool) + 'static> = &handler;

    unsafe {
        AVCaptureDevice::requestAccessForMediaType_completionHandler(audio_media_type, handler);
    }
}

#[cfg(target_os = "macos")]
fn enable_media_devices(app: &tauri::App) {
    use tauri::Manager;

    let Some(webview) = app.get_webview_window("main") else {
        log::warn!("no main webview window; navigator.mediaDevices left disabled");
        return;
    };

    enable_media_devices_for_webview(webview);
}

#[cfg(target_os = "macos")]
fn enable_media_devices_for_webview(webview: tauri::WebviewWindow) {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2_foundation::{NSNumber, NSObjectNSKeyValueCoding, NSString};
    use objc2_web_kit::WKWebView;

    if let Err(e) = webview.with_webview(move |platform| unsafe {
        let ptr = platform.inner() as *mut WKWebView;
        let Some(wk) = Retained::retain(ptr) else {
            log::warn!("could not retain WKWebView; navigator.mediaDevices left disabled");
            return;
        };
        let prefs = wk.configuration().preferences();
        let yes = NSNumber::new_bool(true);
        prefs.setValue_forKey(
            Some(&*(Retained::as_ptr(&yes) as *const AnyObject)),
            &NSString::from_str("mediaDevicesEnabled"),
        );
    }) {
        log::warn!("with_webview failed ({e}); navigator.mediaDevices left disabled");
    }
}

#[cfg(target_os = "macos")]
fn quit_on_main_window_close(window: &tauri::Window, event: &tauri::WindowEvent) {
    use tauri::Manager;

    if window.label() != "main" {
        return;
    }

    if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
        window.app_handle().exit(0);
    }
}

#[cfg(desktop)]
fn complete_startup_smoke(webview: &tauri::Webview, event: tauri::webview::PageLoadEvent) {
    use tauri::Manager;

    if !matches!(event, tauri::webview::PageLoadEvent::Finished) {
        return;
    }

    let Some(marker_path) = std::env::var_os("SAGECONTROL_STARTUP_SMOKE_FILE") else {
        return;
    };

    if std::env::var_os("SAGECONTROL_SESSION_SMOKE_REQUEST").is_some() {
        return;
    }

    let exit_code = match std::fs::write(&marker_path, b"webview-loaded\n") {
        Ok(()) => 0,
        Err(error) => {
            log::error!("could not write startup smoke marker: {error}");
            1
        }
    };
    webview.app_handle().exit(exit_code);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    disable_injected_edit_menu_items();

    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            installed_build_id,
            desktop_build_ids,
            request_microphone_access,
            restart_app,
            spawn_local_session,
            session_smoke_request,
            complete_session_smoke
        ])
        .on_window_event(|window, event| {
            #[cfg(target_os = "macos")]
            quit_on_main_window_close(window, event);
            #[cfg(not(target_os = "macos"))]
            let _ = (window, event);
        })
        .on_page_load(|webview, payload| {
            #[cfg(desktop)]
            complete_startup_smoke(webview, payload.event());
            #[cfg(not(desktop))]
            let _ = (webview, payload);
        })
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            #[cfg(target_os = "macos")]
            {
                enable_media_devices(app);
                if app.config().identifier == "dev.sagecontrol.app"
                    || std::env::var_os("SAGECONTROL_ENABLE_NATIVE_SESSION_BROKER").is_some()
                {
                    native_session::start_native_session_broker();
                }
            }
            if std::env::var_os("SAGECONTROL_STARTUP_SMOKE_FILE").is_none() {
                match apply_staged_bundle(app.handle()) {
                    Ok(true) => {
                        log::info!("staged update installed at launch — relaunching");
                        app.handle().restart();
                    }
                    Ok(false) => {}
                    Err(error) => log::error!("staged update not applied at launch: {error}"),
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod staged_update_tests {
    use super::{bundle_dir_of, install_staged, read_build_id};
    use std::path::{Path, PathBuf};

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("sagecontrol-staged-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    fn fake_bundle(at: &Path, build_id: &str) {
        let resources = at.join("Contents").join("Resources");
        std::fs::create_dir_all(&resources).unwrap();
        std::fs::create_dir_all(at.join("Contents").join("MacOS")).unwrap();
        std::fs::write(resources.join("build-id"), build_id).unwrap();
        std::fs::write(at.join("Contents").join("MacOS").join("app"), build_id).unwrap();
    }

    #[test]
    fn bundle_dir_is_three_levels_above_the_executable() {
        assert_eq!(
            bundle_dir_of(Path::new("/Applications/sageControl.app/Contents/MacOS/app")),
            Some(PathBuf::from("/Applications/sageControl.app"))
        );
        assert_eq!(bundle_dir_of(Path::new("/repo/src-tauri/target/debug/app")), None);
    }

    #[test]
    fn build_id_is_trimmed_and_empty_means_none() {
        let root = temp_root("build-id");
        let bundle = root.join("sageControl.app");
        fake_bundle(&bundle, "abc1234-1\n");
        assert_eq!(read_build_id(&bundle).as_deref(), Some("abc1234-1"));
        std::fs::write(bundle.join("Contents/Resources/build-id"), "").unwrap();
        assert_eq!(read_build_id(&bundle), None);
        assert_eq!(read_build_id(&root.join("missing.app")), None);
    }

    #[test]
    fn install_replaces_the_live_bundle_and_leaves_no_leftovers() {
        let root = temp_root("install");
        let live = root.join("Applications").join("sageControl.app");
        let staged = root.join("staged").join("sageControl.app");
        fake_bundle(&live, "old-1");
        fake_bundle(&staged, "new-2");

        install_staged(&staged, &live).unwrap();

        assert_eq!(read_build_id(&live).as_deref(), Some("new-2"));
        assert!(!staged.exists(), "staged bundle must move, not copy");
        assert!(!root.join("Applications").join("sageControl.app.old").exists());
    }

    #[test]
    fn install_puts_the_old_bundle_back_when_the_staged_one_cannot_move() {
        let root = temp_root("rollback");
        let live = root.join("Applications").join("sageControl.app");
        fake_bundle(&live, "old-1");
        let missing = root.join("staged").join("sageControl.app");

        assert!(install_staged(&missing, &live).is_err());
        assert_eq!(read_build_id(&live).as_deref(), Some("old-1"));
        assert!(!root.join("Applications").join("sageControl.app.old").exists());
    }

    #[test]
    fn install_works_when_nothing_is_installed_yet() {
        let root = temp_root("fresh");
        let live = root.join("Applications").join("sageControl.app");
        std::fs::create_dir_all(live.parent().unwrap()).unwrap();
        let staged = root.join("staged").join("sageControl.app");
        fake_bundle(&staged, "new-2");
        install_staged(&staged, &live).unwrap();
        assert_eq!(read_build_id(&live).as_deref(), Some("new-2"));
    }
}
