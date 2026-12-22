use super::*;

fn request(agent: Option<&str>) -> NativeSessionRequest {
    NativeSessionRequest {
        machine_id: "machine-1".to_owned(),
        directory: "/repo/acme".to_owned(),
        approved_new_directory_creation: Some(false),
        token: None,
        agent: agent.map(str::to_owned),
        permission_mode: Some("default".to_owned()),
        model_mode: Some("opus".to_owned()),
        effort_level: Some("high".to_owned()),
        resume_claude_session_id: Some("claude-resume".to_owned()),
        resume_codex_thread_id: Some("codex-resume".to_owned()),
        parent_session_id: None,
        forked_from_message_id: None,
        is_side_chat: None,
    }
}

#[test]
fn claude_args_preserve_modes_and_resume() {
    let (args, agent) = build_launch_args(
        &request(Some("claude")),
        Path::new("/cli/dist/index.mjs"),
        "node",
    )
    .unwrap();
    assert_eq!(agent, "claude");
    assert_eq!(
        args,
        vec![
            "--no-warnings",
            "--no-deprecation",
            "/cli/dist/index.mjs",
            "claude",
            "--happy-starting-mode",
            "remote",
            "--started-by",
            "daemon",
            "--model",
            "opus",
            "--effort",
            "high",
            "--resume",
            "claude-resume",
        ]
    );
}

#[test]
fn codex_default_permission_is_explicit() {
    let (args, _) = build_launch_args(
        &request(Some("codex")),
        Path::new("/cli/dist/index.mjs"),
        "bun",
    )
    .unwrap();
    assert!(args
        .windows(2)
        .any(|pair| pair == ["--permission-mode", "default"]));
    assert!(args
        .windows(2)
        .any(|pair| pair == ["--resume", "codex-resume"]));
    assert!(!args.contains(&"--no-warnings".to_owned()));
}

#[test]
fn environment_removes_proxy_and_session_state() {
    std::env::set_var("HTTPS_PROXY", "http://proxy");
    std::env::set_var("HAPPY_RECONNECT_SESSION_ID", "old");
    let environment = sanitized_environment();
    assert!(!environment.contains_key("HTTPS_PROXY"));
    assert!(!environment.contains_key("HAPPY_RECONNECT_SESSION_ID"));
    std::env::remove_var("HTTPS_PROXY");
    std::env::remove_var("HAPPY_RECONNECT_SESSION_ID");
}

#[test]
fn native_results_match_the_typescript_contract() {
    assert_eq!(
        serde_json::to_value(NativeSessionResult::Success {
            session_id: "session-1".to_owned(),
        })
        .unwrap(),
        serde_json::json!({ "type": "success", "sessionId": "session-1" }),
    );
    assert_eq!(
        serde_json::to_value(NativeSessionResult::Error {
            error_message: "failed".to_owned(),
        })
        .unwrap(),
        serde_json::json!({ "type": "error", "errorMessage": "failed" }),
    );
    assert_eq!(
        serde_json::to_value(NativeSessionResult::NotLocal).unwrap(),
        serde_json::json!({ "type": "not-local" }),
    );
}

#[test]
fn broker_request_matches_the_typescript_contract() {
    let value = serde_json::to_value(request(Some("claude"))).unwrap();
    assert_eq!(value["machineId"], "machine-1");
    assert_eq!(value["directory"], "/repo/acme");
    assert_eq!(value["permissionMode"], "default");
    assert_eq!(value["resumeClaudeSessionId"], "claude-resume");
}

#[test]
fn remote_machine_does_not_resolve_local_paths() {
    use std::time::{SystemTime, UNIX_EPOCH};

    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let home = std::env::temp_dir().join(format!("sagecontrol-native-session-test-{nonce}"));
    let data = home.join(".sagecontrol");
    fs::create_dir_all(&data).unwrap();
    fs::write(
        data.join("settings.json"),
        r#"{"machineId":"local-machine"}"#,
    )
    .unwrap();

    let result = find_local_daemon_in_home(&home, "remote-machine").unwrap();
    assert!(result.is_none());
    fs::remove_dir_all(home).unwrap();
}

#[cfg(target_os = "macos")]
#[test]
fn reads_the_path_of_a_live_process() {
    let expected = std::env::var("PATH").expect("the test runner always has PATH");
    let observed = process_path_variable(std::process::id() as i32);

    assert_eq!(observed.as_deref(), Some(expected.as_str()));
}

#[cfg(target_os = "macos")]
#[test]
fn missing_process_yields_no_path() {
    assert!(process_path_variable(i32::MAX).is_none());
}

#[cfg(target_os = "macos")]
#[test]
#[ignore]
fn reads_live_daemon_path() {
    let pid: i32 = std::env::var("SAGECONTROL_TEST_DAEMON_PID").unwrap().parse().unwrap();
    let path = process_path_variable(pid).expect("daemon PATH must be readable");
    println!("daemon PATH = {path}");
    assert!(path.contains("/opt/homebrew/bin") || path.contains(".nvm"));
}
