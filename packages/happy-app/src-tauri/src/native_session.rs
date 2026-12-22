use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(target_os = "macos")]
use std::os::unix::fs::PermissionsExt;
#[cfg(target_os = "macos")]
use std::os::fd::AsRawFd;
#[cfg(target_os = "macos")]
use std::os::unix::net::{UnixListener, UnixStream};

const SESSION_START_TIMEOUT: Duration = Duration::from_secs(30);
const SESSION_POLL_INTERVAL: Duration = Duration::from_millis(100);
const SESSION_STOP_GRACE: Duration = Duration::from_secs(3);
#[cfg(target_os = "macos")]
const BROKER_MAX_REQUEST_BYTES: u64 = 1024 * 1024;
const PROXY_ENV_KEYS: [&str; 8] = [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
    "no_proxy",
];
const SESSION_ENV_KEYS: [&str; 10] = [
    "HAPPY_RECONNECT_SESSION_ID",
    "HAPPY_RECONNECT_ENCRYPTION_KEY",
    "HAPPY_RECONNECT_ENCRYPTION_VARIANT",
    "HAPPY_RECONNECT_SEQ",
    "HAPPY_RECONNECT_METADATA_VERSION",
    "HAPPY_RECONNECT_AGENT_STATE_VERSION",
    "HAPPY_FORKED_FROM_SESSION_ID",
    "HAPPY_FORKED_FROM_MESSAGE_ID",
    "HAPPY_FORK_CLAUDE_SESSION_ID",
    "HAPPY_FORK_CODEX_THREAD_ID",
];

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeSessionRequest {
    machine_id: String,
    directory: String,
    approved_new_directory_creation: Option<bool>,
    token: Option<String>,
    agent: Option<String>,
    permission_mode: Option<String>,
    model_mode: Option<String>,
    effort_level: Option<String>,
    resume_claude_session_id: Option<String>,
    resume_codex_thread_id: Option<String>,
    parent_session_id: Option<String>,
    forked_from_message_id: Option<String>,
    is_side_chat: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize, PartialEq)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum NativeSessionResult {
    Success { session_id: String },
    RequestToApproveDirectoryCreation { directory: String },
    Error { error_message: String },
    #[serde(rename = "not-local")]
    NotLocal,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalSettings {
    machine_id: Option<String>,
}

#[cfg(target_os = "macos")]
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeSessionBrokerState {
    socket_path: String,
    pid: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DaemonState {
    pid: i32,
    http_port: u16,
}

#[derive(Deserialize)]
struct SessionList {
    children: Vec<DaemonSession>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DaemonSession {
    happy_session_id: String,
    pid: u32,
}

struct Launch {
    runtime: PathBuf,
    args: Vec<String>,
    cwd: PathBuf,
    environment: HashMap<String, String>,
    daemon_port: u16,
    temporary_auth_dir: Option<PathBuf>,
}

pub fn spawn_local_session(request: NativeSessionRequest) -> NativeSessionResult {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = request;
        return NativeSessionResult::NotLocal;
    }

    #[cfg(target_os = "macos")]
    match prepare_launch(&request) {
        Ok(Some(launch)) => run_launch(launch),
        Ok(None) => NativeSessionResult::NotLocal,
        Err(result) => result,
    }
}

pub fn start_native_session_broker() {
    #[cfg(target_os = "macos")]
    thread::spawn(|| {
        if let Err(error) = run_native_session_broker() {
            log::warn!("native session broker unavailable: {error}");
        }
    });
}

#[cfg(target_os = "macos")]
fn run_native_session_broker() -> Result<(), String> {
    if std::env::var_os("SAGECONTROL_STARTUP_SMOKE_FILE").is_some() {
        return Ok(());
    }
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "home directory unavailable".to_owned())?;
    let happy_home = find_broker_happy_home(&home)
        .ok_or_else(|| "local session service settings unavailable".to_owned())?;
    let broker_home = std::env::var_os("SAGECONTROL_NATIVE_SESSION_BROKER_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| happy_home.join("native-session-broker"));
    ensure_broker_directory(&broker_home)?;
    fs::set_permissions(&broker_home, fs::Permissions::from_mode(0o700))
        .map_err(|error| format!("could not secure broker directory: {error}"))?;
    let pid = std::process::id();
    let socket_path = broker_home.join(format!("broker-{pid}.sock"));
    let state_path = broker_home.join("state.json");
    let temporary_state_path = broker_home.join(format!("state-{pid}.json.tmp"));
    let ownership_path = broker_home.join("owner.pid");

    clear_stale_broker_owner(&ownership_path, &state_path)?;
    use std::os::unix::fs::OpenOptionsExt;
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&ownership_path)
        .and_then(|mut file| write!(file, "{pid}\n"))
        .map_err(|error| format!("another native session broker is active: {error}"))?;

    let _ = fs::remove_file(&socket_path);
    let listener = UnixListener::bind(&socket_path)
        .map_err(|error| format!("could not bind socket: {error}"))?;
    fs::set_permissions(&socket_path, fs::Permissions::from_mode(0o600))
        .map_err(|error| format!("could not secure socket: {error}"))?;

    let state = NativeSessionBrokerState {
        socket_path: socket_path.to_string_lossy().into_owned(),
        pid,
    };
    let state_bytes = serde_json::to_vec(&state)
        .map_err(|error| format!("could not encode state: {error}"))?;
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&temporary_state_path)
        .and_then(|mut file| file.write_all(&state_bytes))
        .and_then(|()| fs::rename(&temporary_state_path, &state_path))
        .map_err(|error| format!("could not publish state: {error}"))?;

    for connection in listener.incoming() {
        match connection {
            Ok(stream) => {
                let happy_home = happy_home.clone();
                thread::spawn(move || handle_native_session_broker_request(stream, &happy_home));
            }
            Err(error) => log::warn!("native session broker connection failed: {error}"),
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn ensure_broker_directory(broker_home: &Path) -> Result<(), String> {
    match fs::symlink_metadata(broker_home) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            Err("broker path is not a real directory".to_owned())
        }
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => fs::create_dir(broker_home)
            .map_err(|error| format!("could not create broker directory: {error}")),
        Err(error) => Err(format!("could not inspect broker directory: {error}")),
    }
}

#[cfg(target_os = "macos")]
fn clear_stale_broker_owner(ownership_path: &Path, state_path: &Path) -> Result<(), String> {
    let owner_pid = fs::read_to_string(ownership_path)
        .ok()
        .and_then(|value| value.trim().parse::<i32>().ok());
    if owner_pid.is_some_and(is_sagecontrol_process) {
        return Err("another native session broker is active".to_owned());
    }
    if let Ok(state) = read_json::<NativeSessionBrokerState>(state_path, "broker state") {
        let expected_name = format!("broker-{}.sock", state.pid);
        let socket_path = state_path
            .parent()
            .map(|parent| parent.join(expected_name));
        if socket_path.as_deref() == Some(Path::new(&state.socket_path)) {
            let _ = fs::remove_file(state.socket_path);
        }
    }
    let _ = fs::remove_file(state_path);
    let _ = fs::remove_file(ownership_path);
    Ok(())
}

#[cfg(target_os = "macos")]
fn is_sagecontrol_process(pid: i32) -> bool {
    executable_path(pid)
        .and_then(|path| path.to_str().map(str::to_owned))
        .is_some_and(|path| path.contains("sageControl") && path.ends_with("/Contents/MacOS/app"))
}

#[cfg(target_os = "macos")]
fn find_broker_happy_home(home: &Path) -> Option<PathBuf> {
    if let Some(overridden) = configured_happy_home() {
        return broker_home_is_usable(&overridden).then_some(overridden);
    }
    for name in [".sagecontrol", ".happy"] {
        let candidate = home.join(name);
        if broker_home_is_usable(&candidate) {
            return Some(candidate);
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn configured_happy_home() -> Option<PathBuf> {
    std::env::var_os("HAPPY_HOME_DIR").map(PathBuf::from)
}

#[cfg(target_os = "macos")]
fn broker_home_is_usable(candidate: &Path) -> bool {
    read_json::<LocalSettings>(&candidate.join("settings.json"), "Happy settings")
        .ok()
        .is_some_and(|settings| settings.machine_id.is_some())
        && candidate.join("daemon.state.json").is_file()
}

#[cfg(target_os = "macos")]
fn handle_native_session_broker_request(mut stream: UnixStream, happy_home: &Path) {
    let result = (|| {
        verify_broker_peer(&stream, happy_home)?;
        stream
            .set_read_timeout(Some(SESSION_START_TIMEOUT + Duration::from_secs(5)))
            .map_err(|error| format!("could not set timeout: {error}"))?;
        let mut line = String::new();
        BufReader::new(&stream)
            .take(BROKER_MAX_REQUEST_BYTES)
            .read_line(&mut line)
            .map_err(|error| format!("could not read request: {error}"))?;
        let request = serde_json::from_str::<NativeSessionRequest>(&line)
            .map_err(|error| format!("invalid request: {error}"))?;
        Ok::<NativeSessionResult, String>(spawn_local_session(request))
    })()
    .unwrap_or_else(|error| NativeSessionResult::Error {
        error_message: format!("Desktop session broker failed: {error}"),
    });

    if let Ok(mut response) = serde_json::to_vec(&result) {
        response.push(b'\n');
        let _ = stream.write_all(&response);
    }
}

#[cfg(target_os = "macos")]
fn verify_broker_peer(stream: &UnixStream, happy_home: &Path) -> Result<(), String> {
    let expected = read_json::<DaemonState>(&happy_home.join("daemon.state.json"), "daemon state")
        .map_err(|_| "could not verify local session service".to_owned())?;
    let mut peer_pid: libc::pid_t = 0;
    let mut peer_pid_size = std::mem::size_of::<libc::pid_t>() as libc::socklen_t;
    let status = unsafe {
        libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_LOCAL,
            libc::LOCAL_PEEREPID,
            (&mut peer_pid as *mut libc::pid_t).cast(),
            &mut peer_pid_size,
        )
    };
    if status != 0 || peer_pid != expected.pid {
        return Err("request did not come from the local session service".to_owned());
    }
    daemon_entrypoint(peer_pid)
        .map(|_| ())
        .map_err(|_| "local session service identity could not be verified".to_owned())
}

#[cfg(target_os = "macos")]
fn prepare_launch(request: &NativeSessionRequest) -> Result<Option<Launch>, NativeSessionResult> {
    let Some((happy_home_dir, daemon_state)) = find_local_daemon(&request.machine_id)? else {
        return Ok(None);
    };
    let runtime = executable_path(daemon_state.pid).ok_or_else(|| NativeSessionResult::Error {
        error_message: "The local session service is not running".to_owned(),
    })?;
    let runtime_name = runtime
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or_default();
    if runtime_name != "node" && runtime_name != "bun" {
        return Err(NativeSessionResult::Error {
            error_message: "The local session service is using an unsupported JavaScript runtime"
                .to_owned(),
        });
    }

    let entrypoint = daemon_entrypoint(daemon_state.pid)?;

    if request.agent.as_deref() == Some("kimi") {
        return Ok(None);
    }
    let cwd = prepare_directory(request)?;
    let (args, agent_command) = build_launch_args(request, &entrypoint, runtime_name)?;
    let mut environment = sanitized_environment();
    environment.insert(
        "HAPPY_HOME_DIR".to_owned(),
        happy_home_dir.to_string_lossy().into_owned(),
    );
    if let Some(path) = process_path_variable(daemon_state.pid) {
        environment.insert("PATH".to_owned(), path);
    }
    add_optional_environment(
        &mut environment,
        "HAPPY_FORKED_FROM_SESSION_ID",
        &request.parent_session_id,
    );
    add_optional_environment(
        &mut environment,
        "HAPPY_FORKED_FROM_MESSAGE_ID",
        &request.forked_from_message_id,
    );
    add_optional_environment(
        &mut environment,
        "HAPPY_FORK_CLAUDE_SESSION_ID",
        &request.resume_claude_session_id,
    );
    add_optional_environment(
        &mut environment,
        "HAPPY_FORK_CODEX_THREAD_ID",
        &request.resume_codex_thread_id,
    );
    if request.is_side_chat == Some(true) {
        environment.insert("HAPPY_SIDE_CHAT".to_owned(), "1".to_owned());
    }

    let temporary_auth_dir =
        configure_token(request, &agent_command, &happy_home_dir, &mut environment)?;
    Ok(Some(Launch {
        runtime,
        args,
        cwd,
        environment,
        daemon_port: daemon_state.http_port,
        temporary_auth_dir,
    }))
}

#[cfg(target_os = "macos")]
fn find_local_daemon(
    machine_id: &str,
) -> Result<Option<(PathBuf, DaemonState)>, NativeSessionResult> {
    let home =
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .ok_or_else(|| NativeSessionResult::Error {
                error_message: "The local home directory is unavailable".to_owned(),
            })?;
    find_local_daemon_in_home(&home, machine_id)
}

#[cfg(target_os = "macos")]
fn find_local_daemon_in_home(
    home: &Path,
    machine_id: &str,
) -> Result<Option<(PathBuf, DaemonState)>, NativeSessionResult> {
    let candidates = configured_happy_home()
        .into_iter()
        .chain([".sagecontrol", ".happy"].map(|name| home.join(name)));
    for candidate in candidates {
        let Ok(settings) =
            read_json::<LocalSettings>(&candidate.join("settings.json"), "Happy settings")
        else {
            continue;
        };
        if settings.machine_id.as_deref() != Some(machine_id) {
            continue;
        }
        let daemon_state = read_json(&candidate.join("daemon.state.json"), "daemon state")?;
        return Ok(Some((candidate, daemon_state)));
    }
    Ok(None)
}

#[cfg(target_os = "macos")]
fn daemon_entrypoint(pid: i32) -> Result<PathBuf, NativeSessionResult> {
    let args = process_arguments(pid).ok_or_else(|| NativeSessionResult::Error {
        error_message: "Could not verify the local session service".to_owned(),
    })?;
    let is_daemon = args.windows(2).any(|pair| pair == ["daemon", "start-sync"]);
    let entrypoint = args
        .iter()
        .find(|argument| argument.ends_with("/dist/index.mjs"));
    if !is_daemon || entrypoint.is_none() {
        return Err(NativeSessionResult::Error {
            error_message: "The local session service identity could not be verified".to_owned(),
        });
    }
    let canonical =
        fs::canonicalize(entrypoint.unwrap()).map_err(|_| NativeSessionResult::Error {
            error_message: "The local Happy CLI build is missing".to_owned(),
        })?;
    if !canonical.is_file() {
        return Err(NativeSessionResult::Error {
            error_message: "The local Happy CLI build is missing".to_owned(),
        });
    }
    Ok(canonical)
}

#[cfg(target_os = "macos")]
fn read_json<T: for<'de> Deserialize<'de>>(
    path: &Path,
    label: &str,
) -> Result<T, NativeSessionResult> {
    let raw = fs::read_to_string(path).map_err(|_| NativeSessionResult::Error {
        error_message: format!("Could not read {label}"),
    })?;
    serde_json::from_str(&raw).map_err(|_| NativeSessionResult::Error {
        error_message: format!("Could not understand {label}"),
    })
}

#[cfg(target_os = "macos")]
fn prepare_directory(request: &NativeSessionRequest) -> Result<PathBuf, NativeSessionResult> {
    let requested = PathBuf::from(&request.directory);
    if requested.exists() {
        return fs::canonicalize(&requested).map_err(|_| NativeSessionResult::Error {
            error_message: "The project directory is unavailable".to_owned(),
        });
    }
    if request.approved_new_directory_creation != Some(true) {
        return Err(NativeSessionResult::RequestToApproveDirectoryCreation {
            directory: request.directory.clone(),
        });
    }
    fs::create_dir_all(&requested).map_err(|error| NativeSessionResult::Error {
        error_message: format!("Could not create the project directory: {error}"),
    })?;
    fs::canonicalize(&requested).map_err(|_| NativeSessionResult::Error {
        error_message: "The new project directory is unavailable".to_owned(),
    })
}

fn build_launch_args(
    request: &NativeSessionRequest,
    entrypoint: &Path,
    runtime_name: &str,
) -> Result<(Vec<String>, String), NativeSessionResult> {
    let requested_agent = request.agent.as_deref().unwrap_or("claude");
    let agent_command = match requested_agent {
        "claude" | "codex" | "gemini" | "openclaw" | "agy" => requested_agent,
        "kimi" => "claude",
        _ => {
            return Err(NativeSessionResult::Error {
                error_message: format!("Unsupported agent type: '{requested_agent}'"),
            })
        }
    };
    if requested_agent == "kimi" {
        return Err(NativeSessionResult::Error {
            error_message: "Kimi requires the local session service".to_owned(),
        });
    }

    let mut args = Vec::new();
    if runtime_name == "node" {
        args.extend(["--no-warnings".to_owned(), "--no-deprecation".to_owned()]);
    }
    args.push(entrypoint.to_string_lossy().into_owned());
    args.extend([
        agent_command.to_owned(),
        "--happy-starting-mode".to_owned(),
        "remote".to_owned(),
        "--started-by".to_owned(),
        "daemon".to_owned(),
    ]);
    append_mode_args(&mut args, request, agent_command);

    let resume_id = if agent_command == "claude" {
        request.resume_claude_session_id.as_ref()
    } else if agent_command == "codex" {
        request.resume_codex_thread_id.as_ref()
    } else {
        None
    };
    if let Some(resume_id) = resume_id {
        args.extend(["--resume".to_owned(), resume_id.clone()]);
    }
    Ok((args, agent_command.to_owned()))
}

fn append_mode_args(args: &mut Vec<String>, request: &NativeSessionRequest, agent: &str) {
    if agent != "claude" && agent != "codex" {
        return;
    }
    if let Some(permission_mode) = request.permission_mode.as_deref() {
        if agent == "codex" || permission_mode != "default" {
            args.extend(["--permission-mode".to_owned(), permission_mode.to_owned()]);
        }
    }
    if let Some(model_mode) = request.model_mode.as_deref() {
        if model_mode != "default" {
            args.extend(["--model".to_owned(), model_mode.to_owned()]);
        }
    }
    if let Some(effort_level) = request.effort_level.as_deref() {
        args.extend(["--effort".to_owned(), effort_level.to_owned()]);
    }
}

#[cfg(target_os = "macos")]
fn configure_token(
    request: &NativeSessionRequest,
    agent: &str,
    happy_home_dir: &Path,
    environment: &mut HashMap<String, String>,
) -> Result<Option<PathBuf>, NativeSessionResult> {
    let Some(token) = request.token.as_ref() else {
        return Ok(None);
    };
    if agent == "claude" {
        environment.insert("CLAUDE_CODE_OAUTH_TOKEN".to_owned(), token.clone());
        return Ok(None);
    }
    if agent != "codex" {
        return Err(NativeSessionResult::Error {
            error_message: "This provider does not support a one-time session token".to_owned(),
        });
    }

    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};

    let tmp_dir = happy_home_dir.join("tmp");
    fs::create_dir_all(&tmp_dir).map_err(|error| NativeSessionResult::Error {
        error_message: format!("Could not prepare Codex authentication: {error}"),
    })?;
    let mut random = [0_u8; 16];
    OpenOptions::new()
        .read(true)
        .open("/dev/urandom")
        .and_then(|mut source| source.read_exact(&mut random))
        .map_err(|error| NativeSessionResult::Error {
            error_message: format!("Could not prepare Codex authentication: {error}"),
        })?;
    let nonce = random
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    let auth_dir = tmp_dir.join(format!("desktop-codex-auth-{nonce}"));
    fs::DirBuilder::new()
        .mode(0o700)
        .create(&auth_dir)
        .map_err(|error| NativeSessionResult::Error {
            error_message: format!("Could not prepare Codex authentication: {error}"),
        })?;
    let write_result = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(auth_dir.join("auth.json"))
        .and_then(|mut file| file.write_all(token.as_bytes()));
    if let Err(error) = write_result {
        let _ = fs::remove_dir_all(&auth_dir);
        return Err(NativeSessionResult::Error {
            error_message: format!("Could not prepare Codex authentication: {error}"),
        });
    }
    environment.insert(
        "CODEX_HOME".to_owned(),
        auth_dir.to_string_lossy().into_owned(),
    );
    Ok(Some(auth_dir))
}

fn sanitized_environment() -> HashMap<String, String> {
    let mut environment: HashMap<String, String> = std::env::vars().collect();
    for key in PROXY_ENV_KEYS.iter().chain(SESSION_ENV_KEYS.iter()) {
        environment.remove(*key);
    }
    environment.remove("HAPPY_SIDE_CHAT");
    environment
}

fn add_optional_environment(
    environment: &mut HashMap<String, String>,
    key: &str,
    value: &Option<String>,
) {
    if let Some(value) = value {
        environment.insert(key.to_owned(), value.clone());
    }
}

#[cfg(target_os = "macos")]
fn executable_path(pid: i32) -> Option<PathBuf> {
    let mut buffer = vec![0_u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    let length =
        unsafe { libc::proc_pidpath(pid, buffer.as_mut_ptr().cast(), buffer.len() as u32) };
    if length <= 0 {
        return None;
    }
    buffer.truncate(length as usize);
    Some(PathBuf::from(String::from_utf8(buffer).ok()?))
}

#[cfg(target_os = "macos")]
fn process_arguments(pid: i32) -> Option<Vec<String>> {
    let mut mib = [libc::CTL_KERN, libc::KERN_PROCARGS2, pid];
    let mut size = 0_usize;
    if unsafe {
        libc::sysctl(
            mib.as_mut_ptr(),
            3,
            std::ptr::null_mut(),
            &mut size,
            std::ptr::null_mut(),
            0,
        )
    } != 0
    {
        return None;
    }
    let mut buffer = vec![0_u8; size];
    if unsafe {
        libc::sysctl(
            mib.as_mut_ptr(),
            3,
            buffer.as_mut_ptr().cast(),
            &mut size,
            std::ptr::null_mut(),
            0,
        )
    } != 0
    {
        return None;
    }
    if size < std::mem::size_of::<i32>() {
        return None;
    }
    let argc = i32::from_ne_bytes(buffer[..4].try_into().ok()?) as usize;
    let mut cursor = 4;
    while cursor < size && buffer[cursor] != 0 {
        cursor += 1;
    }
    while cursor < size && buffer[cursor] == 0 {
        cursor += 1;
    }
    let mut arguments = Vec::with_capacity(argc);
    while cursor < size && arguments.len() < argc {
        let start = cursor;
        while cursor < size && buffer[cursor] != 0 {
            cursor += 1;
        }
        arguments.push(String::from_utf8(buffer[start..cursor].to_vec()).ok()?);
        while cursor < size && buffer[cursor] == 0 {
            cursor += 1;
        }
    }
    (arguments.len() == argc).then_some(arguments)
}

#[cfg(target_os = "macos")]
fn process_path_variable(pid: i32) -> Option<String> {
    let mut mib = [libc::CTL_KERN, libc::KERN_PROCARGS2, pid];
    let mut size = 0_usize;
    if unsafe {
        libc::sysctl(mib.as_mut_ptr(), 3, std::ptr::null_mut(), &mut size, std::ptr::null_mut(), 0)
    } != 0
    {
        return None;
    }
    let mut buffer = vec![0_u8; size];
    if unsafe {
        libc::sysctl(mib.as_mut_ptr(), 3, buffer.as_mut_ptr().cast(), &mut size, std::ptr::null_mut(), 0)
    } != 0
    {
        return None;
    }
    if size < std::mem::size_of::<i32>() {
        return None;
    }
    let argc = i32::from_ne_bytes(buffer[..4].try_into().ok()?) as usize;
    let mut cursor = 4;
    while cursor < size && buffer[cursor] != 0 {
        cursor += 1;
    }
    while cursor < size && buffer[cursor] == 0 {
        cursor += 1;
    }
    for _ in 0..argc {
        while cursor < size && buffer[cursor] != 0 {
            cursor += 1;
        }
        while cursor < size && buffer[cursor] == 0 {
            cursor += 1;
        }
    }
    while cursor < size {
        let start = cursor;
        while cursor < size && buffer[cursor] != 0 {
            cursor += 1;
        }
        if let Ok(entry) = std::str::from_utf8(&buffer[start..cursor]) {
            if let Some(value) = entry.strip_prefix("PATH=") {
                return (!value.is_empty()).then(|| value.to_owned());
            }
        }
        while cursor < size && buffer[cursor] == 0 {
            cursor += 1;
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn run_launch(launch: Launch) -> NativeSessionResult {
    use std::os::unix::process::CommandExt;

    let stderr_log_path = launch
        .environment
        .get("HAPPY_HOME_DIR")
        .map(PathBuf::from)
        .map(|home| home.join("logs").join("native-spawn.err.log"));
    let stderr_io = stderr_log_path
        .as_ref()
        .and_then(|path| {
            path.parent().and_then(|dir| fs::create_dir_all(dir).ok())?;
            OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(path)
                .ok()
        })
        .map(Stdio::from)
        .unwrap_or_else(Stdio::null);

    let mut command = Command::new(&launch.runtime);
    command
        .args(&launch.args)
        .current_dir(&launch.cwd)
        .env_clear()
        .envs(&launch.environment)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(stderr_io)
        .process_group(0);

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            cleanup_auth_dir(&launch.temporary_auth_dir);
            return NativeSessionResult::Error {
                error_message: format!("Could not start the local session: {error}"),
            };
        }
    };
    let child_pid = child.id();
    let deadline = Instant::now() + SESSION_START_TIMEOUT;
    let client = match reqwest::blocking::Client::builder().no_proxy().build() {
        Ok(client) => client,
        Err(error) => {
            terminate_process_group(&mut child);
            cleanup_auth_dir(&launch.temporary_auth_dir);
            return NativeSessionResult::Error {
                error_message: format!("Could not contact the local session service: {error}"),
            };
        }
    };

    while Instant::now() < deadline {
        if let Ok(Some(status)) = child.try_wait() {
            cleanup_auth_dir(&launch.temporary_auth_dir);
            let stderr_tail = stderr_log_path
                .as_ref()
                .and_then(|path| fs::read_to_string(path).ok())
                .map(|contents| {
                    let trimmed = contents.trim();
                    let tail: String = trimmed
                        .chars()
                        .rev()
                        .take(400)
                        .collect::<Vec<_>>()
                        .into_iter()
                        .rev()
                        .collect();
                    tail
                })
                .filter(|tail| !tail.is_empty());
            return NativeSessionResult::Error {
                error_message: match stderr_tail {
                    Some(tail) => {
                        format!("The local session stopped during startup ({status}): {tail}")
                    }
                    None => format!("The local session stopped during startup ({status})"),
                },
            };
        }
        if let Some(session_id) = find_session_id(&client, launch.daemon_port, child_pid) {
            record_model_mode(&client, launch.daemon_port, &session_id, &launch.args);
            reap_in_background(child, launch.temporary_auth_dir);
            return NativeSessionResult::Success { session_id };
        }
        thread::sleep(SESSION_POLL_INTERVAL);
    }

    terminate_process_group(&mut child);
    cleanup_auth_dir(&launch.temporary_auth_dir);
    NativeSessionResult::Error {
        error_message: "The local session did not finish starting".to_owned(),
    }
}

#[cfg(target_os = "macos")]
fn record_model_mode(
    client: &reqwest::blocking::Client,
    port: u16,
    session_id: &str,
    args: &[String],
) {
    let Some(model_index) = args.iter().position(|argument| argument == "--model") else {
        return;
    };
    let Some(model_mode) = args.get(model_index + 1) else {
        return;
    };
    let _ = client
        .post(format!("http://127.0.0.1:{port}/agent-model-mode"))
        .timeout(Duration::from_secs(1))
        .json(&serde_json::json!({ "sessionId": session_id, "modelMode": model_mode }))
        .send();
}

#[cfg(target_os = "macos")]
fn find_session_id(
    client: &reqwest::blocking::Client,
    port: u16,
    child_pid: u32,
) -> Option<String> {
    let response = client
        .post(format!("http://127.0.0.1:{port}/list"))
        .timeout(Duration::from_secs(1))
        .send()
        .ok()?;
    let list = response.json::<SessionList>().ok()?;
    list.children
        .into_iter()
        .find(|session| session.pid == child_pid)
        .map(|session| session.happy_session_id)
}

#[cfg(target_os = "macos")]
fn reap_in_background(mut child: Child, temporary_auth_dir: Option<PathBuf>) {
    thread::spawn(move || {
        let _ = child.wait();
        cleanup_auth_dir(&temporary_auth_dir);
    });
}

#[cfg(target_os = "macos")]
fn terminate_process_group(child: &mut Child) {
    let pid = child.id() as i32;
    let owned_processes = process_group_members(pid)
        .into_iter()
        .filter_map(|member_pid| {
            process_start_time(member_pid).map(|start_time| (member_pid, start_time))
        })
        .collect::<Vec<_>>();

    for &(member_pid, start_time) in &owned_processes {
        if process_start_time(member_pid) == Some(start_time) {
            unsafe { libc::kill(member_pid, libc::SIGTERM) };
        }
    }

    let deadline = Instant::now() + SESSION_STOP_GRACE;
    while Instant::now() < deadline {
        if owned_processes
            .iter()
            .all(|&(member_pid, start_time)| process_start_time(member_pid) != Some(start_time))
        {
            let _ = child.wait();
            return;
        }
        thread::sleep(SESSION_POLL_INTERVAL);
    }

    for &(member_pid, start_time) in &owned_processes {
        if process_start_time(member_pid) == Some(start_time) {
            unsafe { libc::kill(member_pid, libc::SIGKILL) };
        }
    }
    let _ = child.wait();
}

#[cfg(target_os = "macos")]
fn process_group_members(group_id: i32) -> Vec<i32> {
    const MAX_GROUP_MEMBERS: usize = 4096;
    let mut pids = vec![0_i32; MAX_GROUP_MEMBERS];
    let count = unsafe {
        libc::proc_listpgrppids(
            group_id,
            pids.as_mut_ptr().cast(),
            std::mem::size_of_val(pids.as_slice()) as i32,
        )
    };
    if count <= 0 {
        return vec![group_id];
    }
    pids.truncate((count as usize).min(MAX_GROUP_MEMBERS));
    pids.retain(|pid| *pid > 1);
    if !pids.contains(&group_id) {
        pids.push(group_id);
    }
    pids
}

#[cfg(target_os = "macos")]
fn process_start_time(pid: i32) -> Option<(u64, u64)> {
    let mut info = std::mem::MaybeUninit::<libc::proc_bsdinfo>::zeroed();
    let size = std::mem::size_of::<libc::proc_bsdinfo>();
    let read = unsafe {
        libc::proc_pidinfo(
            pid,
            libc::PROC_PIDTBSDINFO,
            0,
            info.as_mut_ptr().cast(),
            size as i32,
        )
    };
    if read != size as i32 {
        return None;
    }
    let info = unsafe { info.assume_init() };
    Some((info.pbi_start_tvsec, info.pbi_start_tvusec))
}

fn cleanup_auth_dir(path: &Option<PathBuf>) {
    if let Some(path) = path {
        let _ = fs::remove_dir_all(path);
    }
}

#[cfg(test)]
#[path = "native_session_tests.rs"]
mod tests;
