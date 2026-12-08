#![allow(dead_code)]

//! AI connection store, OpenAI-compatible HTTP transport and Tauri commands.
//!
//! API keys are never returned to the WebView. Public connection records live
//! in `ai-connections.json`; keys live in `ai-secrets.json` as DPAPI-protected
//! blobs bound to the current Windows user.

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use url::Url;

const STREAM_EVENT: &str = "ai:stream";
const DEFAULT_TIMEOUT_SECS: u64 = 120;
const MAX_ERROR_BODY: usize = 600;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AiRole {
    System,
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AiMessage {
    pub role: AiRole,
    pub content: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionRecord {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub model: String,
    #[serde(default = "default_max_output_tokens")]
    pub max_output_tokens: u32,
    pub is_default: bool,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PublicAiConnection {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub model: String,
    pub max_output_tokens: u32,
    pub is_default: bool,
    pub has_key: bool,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionInput {
    pub id: Option<String>,
    pub name: String,
    pub base_url: String,
    pub model: String,
    pub max_output_tokens: Option<u32>,
    pub api_key: Option<String>,
    pub make_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub request_id: String,
    pub connection_id: String,
    pub model: Option<String>,
    pub messages: Vec<AiMessage>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    pub timeout_secs: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiUsage {
    #[serde(
        default,
        rename = "promptTokens",
        alias = "prompt_tokens",
        skip_serializing_if = "Option::is_none"
    )]
    pub prompt_tokens: Option<u32>,
    #[serde(
        default,
        rename = "completionTokens",
        alias = "completion_tokens",
        skip_serializing_if = "Option::is_none"
    )]
    pub completion_tokens: Option<u32>,
    #[serde(
        default,
        rename = "totalTokens",
        alias = "total_tokens",
        skip_serializing_if = "Option::is_none"
    )]
    pub total_tokens: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AiStreamEvent {
    Delta {
        #[serde(rename = "requestId")]
        request_id: String,
        delta: String,
    },
    Usage {
        #[serde(rename = "requestId")]
        request_id: String,
        usage: AiUsage,
    },
    Done {
        #[serde(rename = "requestId")]
        request_id: String,
        #[serde(rename = "finishReason", skip_serializing_if = "Option::is_none")]
        finish_reason: Option<String>,
    },
    Error {
        #[serde(rename = "requestId")]
        request_id: String,
        message: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        code: Option<String>,
    },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionTestResult {
    pub ok: bool,
    pub status: String,
    pub message: String,
    pub model: Option<String>,
    pub latency_ms: u64,
}

#[derive(Default)]
pub struct AiRuntime {
    cancels: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

#[derive(Debug, Deserialize)]
pub struct ChatCompletionChunk {
    #[serde(default)]
    pub choices: Vec<ChatCompletionChoice>,
    #[serde(default)]
    pub usage: Option<AiUsage>,
}

#[derive(Debug, Deserialize)]
pub struct ChatCompletionChoice {
    #[serde(default)]
    pub delta: ChatDelta,
    #[serde(default)]
    pub finish_reason: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ChatDelta {
    #[serde(default)]
    pub content: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ChatMessageResponse {
    #[serde(default)]
    pub content: Option<String>,
}

/// Parse one OpenAI-compatible SSE data payload and return delta text.
pub fn parse_openai_delta(data: &str) -> Result<Option<String>, String> {
    let payload = data.trim();
    if payload.is_empty() || payload == "[DONE]" {
        return Ok(None);
    }
    let chunk: ChatCompletionChunk = serde_json::from_str(payload)
        .map_err(|error| format!("无法解析 Chat Completions 数据块：{error}"))?;
    Ok(chunk
        .choices
        .into_iter()
        .find_map(|choice| choice.delta.content))
}

pub fn parse_openai_usage(data: &str) -> Result<Option<AiUsage>, String> {
    let payload = data.trim();
    if payload.is_empty() || payload == "[DONE]" {
        return Ok(None);
    }
    let value: Value =
        serde_json::from_str(payload).map_err(|error| format!("无法解析用量数据：{error}"))?;
    let usage = value.get("usage").cloned();
    if usage.is_none() || usage.as_ref().is_some_and(Value::is_null) {
        return Ok(None);
    }
    serde_json::from_value(usage.expect("checked usage"))
        .map(Some)
        .map_err(|error| format!("无法解析用量字段：{error}"))
}

#[derive(Debug, Default)]
pub struct SseBuffer {
    buffer: String,
}

impl SseBuffer {
    pub fn push(&mut self, chunk: &str) -> Vec<String> {
        self.buffer.push_str(&chunk.replace("\r\n", "\n"));
        let mut frames = Vec::new();
        while let Some(index) = self.buffer.find("\n\n") {
            let frame = self.buffer[..index].to_string();
            self.buffer.drain(..index + 2);
            if let Some(data) = sse_data(&frame) {
                frames.push(data);
            }
        }
        frames
    }

    pub fn finish(&mut self) -> Option<String> {
        let remaining = std::mem::take(&mut self.buffer);
        sse_data(&remaining)
    }
}

pub fn sse_data(frame: &str) -> Option<String> {
    let data = frame
        .lines()
        .filter_map(|line| line.strip_prefix("data:"))
        .map(str::trim_start)
        .collect::<Vec<_>>()
        .join("\n");
    if data.is_empty() {
        None
    } else {
        Some(data)
    }
}

fn default_max_output_tokens() -> u32 {
    1024
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| format!("无法定位应用配置目录：{error}"))?;
    fs::create_dir_all(&dir).map_err(|error| format!("创建应用配置目录失败：{error}"))?;
    Ok(dir)
}

fn connections_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("ai-connections.json"))
}

fn secrets_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("ai-secrets.json"))
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let temp = path.with_extension("tmp");
    fs::write(&temp, bytes).map_err(|error| format!("写入 AI 配置失败：{error}"))?;
    fs::rename(&temp, path).map_err(|error| format!("替换 AI 配置失败：{error}"))
}

fn read_json<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> Result<T, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| format!("读取 {} 失败：{error}", path.display())),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
        Err(error) => Err(format!("读取 {} 失败：{error}", path.display())),
    }
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let mut bytes =
        serde_json::to_vec_pretty(value).map_err(|error| format!("序列化 AI 配置失败：{error}"))?;
    bytes.push(b'\n');
    atomic_write(path, &bytes)
}

/// DPAPI-protected secret map: connection id -> base64 encrypted bytes.
#[derive(Default, Serialize, Deserialize)]
struct SecretFile {
    #[serde(default)]
    keys: HashMap<String, String>,
}

fn read_secrets(app: &AppHandle) -> Result<SecretFile, String> {
    read_json(&secrets_path(app)?)
}

fn write_secrets(app: &AppHandle, secrets: &SecretFile) -> Result<(), String> {
    write_json(&secrets_path(app)?, secrets)
}

fn protect_secret(value: &str) -> Result<String, String> {
    let encrypted = platform_protect(value.as_bytes())?;
    Ok(BASE64.encode(encrypted))
}

fn unprotect_secret(value: &str) -> Result<String, String> {
    let bytes = BASE64
        .decode(value)
        .map_err(|error| format!("API Key 存储格式无效：{error}"))?;
    let plain = platform_unprotect(&bytes)?;
    String::from_utf8(plain).map_err(|_| "API Key 解密失败：不是有效文本".to_string())
}

#[cfg(target_os = "windows")]
fn platform_protect(value: &[u8]) -> Result<Vec<u8>, String> {
    windows_dpapi::protect(value)
}

#[cfg(target_os = "windows")]
fn platform_unprotect(value: &[u8]) -> Result<Vec<u8>, String> {
    windows_dpapi::unprotect(value)
}

#[cfg(not(target_os = "windows"))]
fn platform_protect(_value: &[u8]) -> Result<Vec<u8>, String> {
    Err("API Key 安全存储仅支持 Windows".to_string())
}

#[cfg(not(target_os = "windows"))]
fn platform_unprotect(_value: &[u8]) -> Result<Vec<u8>, String> {
    Err("API Key 安全存储仅支持 Windows".to_string())
}

#[cfg(target_os = "windows")]
mod windows_dpapi {
    use std::ffi::c_void;
    use std::ptr;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            data_in: *const DataBlob,
            description: *const u16,
            entropy: *const DataBlob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            data_out: *mut DataBlob,
        ) -> i32;
        fn CryptUnprotectData(
            data_in: *const DataBlob,
            description: *mut *mut u16,
            entropy: *const DataBlob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(pointer: *mut c_void) -> *mut c_void;
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    fn input_blob(value: &[u8]) -> DataBlob {
        DataBlob {
            cb_data: value.len() as u32,
            pb_data: value.as_ptr() as *mut u8,
        }
    }

    fn take_output(output: DataBlob) -> Vec<u8> {
        if output.pb_data.is_null() || output.cb_data == 0 {
            return Vec::new();
        }
        let bytes =
            unsafe { std::slice::from_raw_parts(output.pb_data, output.cb_data as usize).to_vec() };
        unsafe {
            LocalFree(output.pb_data as *mut c_void);
        }
        bytes
    }

    pub fn protect(value: &[u8]) -> Result<Vec<u8>, String> {
        if value.is_empty() {
            return Err("API Key 不能为空".to_string());
        }
        let input = input_blob(value);
        let mut output = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &input,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 {
            return Err(format!(
                "Windows DPAPI 加密失败：{}",
                std::io::Error::last_os_error()
            ));
        }
        Ok(take_output(output))
    }

    pub fn unprotect(value: &[u8]) -> Result<Vec<u8>, String> {
        let input = input_blob(value);
        let mut output = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 {
            return Err(format!(
                "Windows DPAPI 解密失败；换电脑或换 Windows 用户后需要重新填写 API Key：{}",
                std::io::Error::last_os_error()
            ));
        }
        Ok(take_output(output))
    }
}

fn read_connections(app: &AppHandle) -> Result<Vec<AiConnectionRecord>, String> {
    let mut connections: Vec<AiConnectionRecord> = read_json(&connections_path(app)?)?;
    if !connections.is_empty() && !connections.iter().any(|item| item.is_default) {
        connections[0].is_default = true;
    }
    Ok(connections)
}

fn write_connections(app: &AppHandle, connections: &[AiConnectionRecord]) -> Result<(), String> {
    write_json(&connections_path(app)?, &connections)
}

fn public_connection(record: &AiConnectionRecord, secrets: &SecretFile) -> PublicAiConnection {
    PublicAiConnection {
        id: record.id.clone(),
        name: record.name.clone(),
        base_url: record.base_url.clone(),
        model: record.model.clone(),
        max_output_tokens: record.max_output_tokens,
        is_default: record.is_default,
        has_key: secrets.keys.contains_key(&record.id),
        created_at: record.created_at,
        updated_at: record.updated_at,
    }
}

fn find_connection(
    connections: &[AiConnectionRecord],
    id: &str,
) -> Result<AiConnectionRecord, String> {
    connections
        .iter()
        .find(|item| item.id == id)
        .cloned()
        .ok_or_else(|| "找不到该 AI 连接".to_string())
}

fn normalize_base_url(raw: &str) -> Result<String, String> {
    let mut url = Url::parse(raw.trim()).map_err(|_| "API Base URL 无效".to_string())?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err("API Base URL 只能使用 http 或 https".to_string());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("API Base URL 不能包含用户名或密码".to_string());
    }
    url.set_query(None);
    url.set_fragment(None);
    let mut path = url.path().trim_end_matches('/').to_string();
    if path.to_lowercase().ends_with("/chat/completions") {
        path = path[..path.len() - "/chat/completions".len()]
            .trim_end_matches('/')
            .to_string();
    }
    if path.is_empty() {
        path = "/v1".to_string();
    }
    url.set_path(&path);
    Ok(url.to_string().trim_end_matches('/').to_string())
}

fn chat_completions_url(base_url: &str) -> Result<String, String> {
    Ok(format!(
        "{}/chat/completions",
        normalize_base_url(base_url)?
    ))
}

fn provider_message(body: &str) -> String {
    if let Ok(value) = serde_json::from_str::<Value>(body) {
        if let Some(message) = value
            .get("error")
            .and_then(|error| error.get("message"))
            .and_then(Value::as_str)
        {
            return message.chars().take(MAX_ERROR_BODY).collect();
        }
        if let Some(message) = value.get("message").and_then(Value::as_str) {
            return message.chars().take(MAX_ERROR_BODY).collect();
        }
    }
    body.chars().take(MAX_ERROR_BODY).collect()
}

fn redact_secret(value: &str, secret: &str) -> String {
    if secret.is_empty() {
        value.to_string()
    } else {
        value.replace(secret, "[redacted]")
    }
}

fn status_error(status: u16, body: &str) -> (String, String) {
    let detail = provider_message(body);
    match status {
        401 => (
            "auth".into(),
            if detail.is_empty() {
                "密钥无效或未授权（401）".into()
            } else {
                format!("密钥无效或未授权：{detail}")
            },
        ),
        403 => (
            "permission".into(),
            if detail.is_empty() {
                "没有访问该模型的权限（403）".into()
            } else {
                format!("没有访问权限：{detail}")
            },
        ),
        404 => (
            "model".into(),
            if detail.is_empty() {
                "接口或模型不存在（404）".into()
            } else {
                format!("接口或模型不存在：{detail}")
            },
        ),
        429 => (
            "quota".into(),
            if detail.is_empty() {
                "额度不足或请求过于频繁（429）".into()
            } else {
                format!("额度或频率限制：{detail}")
            },
        ),
        400..=499 => (
            "invalid".into(),
            if detail.is_empty() {
                format!("请求被拒绝（{status}）")
            } else {
                format!("请求被拒绝（{status}）：{detail}")
            },
        ),
        500..=599 => (
            "unavailable".into(),
            if detail.is_empty() {
                format!("服务不可用（{status}）")
            } else {
                format!("服务不可用（{status}）：{detail}")
            },
        ),
        _ => ("invalid".into(), format!("请求失败（{status}）")),
    }
}

fn network_error(error: &reqwest::Error) -> (String, String) {
    if error.is_timeout() {
        (
            "timeout".into(),
            "请求超时，请检查网络或降低上下文长度".into(),
        )
    } else if error.is_connect() {
        (
            "network".into(),
            "无法连接到 API 服务，请检查 Base URL 和网络".into(),
        )
    } else {
        ("network".into(), format!("网络请求失败：{error}"))
    }
}

fn emit_stream(app: &AppHandle, event: AiStreamEvent) {
    let _ = app.emit(STREAM_EVENT, event);
}

fn extract_complete_response(body: &str) -> Result<(Option<String>, Option<String>), String> {
    let value: Value =
        serde_json::from_str(body).map_err(|error| format!("无法解析 API 响应：{error}"))?;
    let content = value
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .map(str::to_string);
    let model = value
        .get("model")
        .and_then(Value::as_str)
        .map(str::to_string);
    Ok((content, model))
}

fn chat_payload(
    request: &AiChatRequest,
    model: &str,
    stream: bool,
    max_tokens: Option<u32>,
) -> Value {
    let mut payload = json!({
        "model": model,
        "messages": request.messages,
        "stream": stream,
    });
    if let Some(temperature) = request.temperature {
        payload["temperature"] = json!(temperature);
    }
    if let Some(tokens) = max_tokens.or(request.max_tokens) {
        payload["max_tokens"] = json!(tokens);
    }
    payload
}

async fn stream_chat(
    app: AppHandle,
    cancels: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    request: AiChatRequest,
) -> Result<(), String> {
    let connections = read_connections(&app)?;
    let secrets = read_secrets(&app)?;
    let connection = find_connection(&connections, &request.connection_id)?;
    let encrypted = secrets
        .keys
        .get(&connection.id)
        .ok_or_else(|| "该连接还没有 API Key".to_string())?;
    let api_key = unprotect_secret(encrypted)?;
    let cancel = Arc::new(AtomicBool::new(false));
    cancels
        .lock()
        .map_err(|_| "AI 请求状态锁失败".to_string())?
        .insert(request.request_id.clone(), cancel.clone());

    let timeout = Duration::from_secs(
        request
            .timeout_secs
            .unwrap_or(DEFAULT_TIMEOUT_SECS)
            .max(10)
            .min(600),
    );
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(timeout)
        .build()
        .map_err(|error| format!("创建 HTTP 客户端失败：{error}"))?;
    let url = chat_completions_url(&connection.base_url)?;
    let model = request
        .model
        .clone()
        .unwrap_or_else(|| connection.model.clone());
    let payload = chat_payload(
        &request,
        &model,
        true,
        Some(request.max_tokens.unwrap_or(connection.max_output_tokens)),
    );
    let response = match client
        .post(url)
        .bearer_auth(api_key.clone())
        .header("Accept", "text/event-stream")
        .json(&payload)
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => {
            let (code, message) = network_error(&error);
            emit_stream(
                &app,
                AiStreamEvent::Error {
                    request_id: request.request_id.clone(),
                    message,
                    code: Some(code),
                },
            );
            cancels
                .lock()
                .ok()
                .and_then(|mut map| map.remove(&request.request_id));
            return Ok(());
        }
    };

    if !response.status().is_success() {
        let status = response.status().as_u16();
        let body = redact_secret(&response.text().await.unwrap_or_default(), &api_key);
        let (code, message) = status_error(status, &body);
        emit_stream(
            &app,
            AiStreamEvent::Error {
                request_id: request.request_id.clone(),
                message,
                code: Some(code),
            },
        );
        cancels
            .lock()
            .ok()
            .and_then(|mut map| map.remove(&request.request_id));
        return Ok(());
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();

    if !content_type.contains("text/event-stream") {
        let body = response.text().await.unwrap_or_default();
        match extract_complete_response(&body) {
            Ok((Some(content), _model)) if !content.is_empty() => {
                emit_stream(
                    &app,
                    AiStreamEvent::Delta {
                        request_id: request.request_id.clone(),
                        delta: content,
                    },
                );
                if let Ok(Some(usage)) = parse_openai_usage(&body) {
                    emit_stream(
                        &app,
                        AiStreamEvent::Usage {
                            request_id: request.request_id.clone(),
                            usage,
                        },
                    );
                }
                emit_stream(
                    &app,
                    AiStreamEvent::Done {
                        request_id: request.request_id.clone(),
                        finish_reason: Some("stop".into()),
                    },
                );
            }
            Ok(_) => emit_stream(
                &app,
                AiStreamEvent::Error {
                    request_id: request.request_id.clone(),
                    message: "API 返回成功，但响应中没有可显示的文本".into(),
                    code: Some("empty".into()),
                },
            ),
            Err(message) => emit_stream(
                &app,
                AiStreamEvent::Error {
                    request_id: request.request_id.clone(),
                    message,
                    code: Some("invalid_response".into()),
                },
            ),
        }
        cancels
            .lock()
            .ok()
            .and_then(|mut map| map.remove(&request.request_id));
        return Ok(());
    }

    let mut stream = response.bytes_stream();
    let mut buffer = SseBuffer::default();
    loop {
        if cancel.load(Ordering::Relaxed) {
            emit_stream(
                &app,
                AiStreamEvent::Done {
                    request_id: request.request_id.clone(),
                    finish_reason: Some("cancelled".into()),
                },
            );
            cancels
                .lock()
                .ok()
                .and_then(|mut map| map.remove(&request.request_id));
            return Ok(());
        }
        let next = match tokio::time::timeout(Duration::from_millis(120), stream.next()).await {
            Ok(Some(next)) => next,
            Ok(None) => break,
            Err(_) => continue,
        };
        let bytes = match next {
            Ok(bytes) => bytes,
            Err(error) => {
                let (code, message) = network_error(&error);
                emit_stream(
                    &app,
                    AiStreamEvent::Error {
                        request_id: request.request_id.clone(),
                        message,
                        code: Some(code),
                    },
                );
                cancels
                    .lock()
                    .ok()
                    .and_then(|mut map| map.remove(&request.request_id));
                return Ok(());
            }
        };
        let text = String::from_utf8_lossy(&bytes);
        for data in buffer.push(&text) {
            if data.trim() == "[DONE]" {
                emit_stream(
                    &app,
                    AiStreamEvent::Done {
                        request_id: request.request_id.clone(),
                        finish_reason: Some("stop".into()),
                    },
                );
                cancels
                    .lock()
                    .ok()
                    .and_then(|mut map| map.remove(&request.request_id));
                return Ok(());
            }
            if let Ok(Some(usage)) = parse_openai_usage(&data) {
                emit_stream(
                    &app,
                    AiStreamEvent::Usage {
                        request_id: request.request_id.clone(),
                        usage,
                    },
                );
            }
            match parse_openai_delta(&data) {
                Ok(Some(delta)) if !delta.is_empty() => emit_stream(
                    &app,
                    AiStreamEvent::Delta {
                        request_id: request.request_id.clone(),
                        delta,
                    },
                ),
                Ok(_) => {}
                Err(message) => {
                    emit_stream(
                        &app,
                        AiStreamEvent::Error {
                            request_id: request.request_id.clone(),
                            message,
                            code: Some("invalid_response".into()),
                        },
                    );
                    cancels
                        .lock()
                        .ok()
                        .and_then(|mut map| map.remove(&request.request_id));
                    return Ok(());
                }
            }
        }
    }

    if let Some(data) = buffer.finish() {
        if data.trim() != "[DONE]" {
            if let Ok(Some(delta)) = parse_openai_delta(&data) {
                if !delta.is_empty() {
                    emit_stream(
                        &app,
                        AiStreamEvent::Delta {
                            request_id: request.request_id.clone(),
                            delta,
                        },
                    );
                }
            }
        }
    }
    emit_stream(
        &app,
        AiStreamEvent::Done {
            request_id: request.request_id.clone(),
            finish_reason: Some("stop".into()),
        },
    );
    cancels
        .lock()
        .ok()
        .and_then(|mut map| map.remove(&request.request_id));
    Ok(())
}

async fn test_connection(
    app: AppHandle,
    connection_id: String,
) -> Result<AiConnectionTestResult, String> {
    let started = Instant::now();
    let connections = read_connections(&app)?;
    let secrets = read_secrets(&app)?;
    let connection = match find_connection(&connections, &connection_id) {
        Ok(connection) => connection,
        Err(message) => {
            return Ok(AiConnectionTestResult {
                ok: false,
                status: "config".into(),
                message,
                model: None,
                latency_ms: started.elapsed().as_millis() as u64,
            });
        }
    };
    let Some(encrypted) = secrets.keys.get(&connection.id) else {
        return Ok(AiConnectionTestResult {
            ok: false,
            status: "config".into(),
            message: "该连接还没有 API Key".into(),
            model: None,
            latency_ms: started.elapsed().as_millis() as u64,
        });
    };
    let api_key = match unprotect_secret(encrypted) {
        Ok(key) => key,
        Err(message) => {
            return Ok(AiConnectionTestResult {
                ok: false,
                status: "config".into(),
                message,
                model: None,
                latency_ms: started.elapsed().as_millis() as u64,
            });
        }
    };
    let client = match reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(45))
        .build()
    {
        Ok(client) => client,
        Err(error) => {
            return Ok(AiConnectionTestResult {
                ok: false,
                status: "network".into(),
                message: format!("创建 HTTP 客户端失败：{error}"),
                model: None,
                latency_ms: started.elapsed().as_millis() as u64,
            });
        }
    };
    let payload = json!({
        "model": connection.model,
        "messages": [
            { "role": "system", "content": "只回复 OK。" },
            { "role": "user", "content": "连接测试" }
        ],
        "stream": false,
        "max_tokens": 8
    });
    let response = match client
        .post(match chat_completions_url(&connection.base_url) {
            Ok(url) => url,
            Err(message) => {
                return Ok(AiConnectionTestResult {
                    ok: false,
                    status: "config".into(),
                    message,
                    model: None,
                    latency_ms: started.elapsed().as_millis() as u64,
                });
            }
        })
        .bearer_auth(api_key.clone())
        .json(&payload)
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => {
            let (status, message) = network_error(&error);
            return Ok(AiConnectionTestResult {
                ok: false,
                status,
                message,
                model: None,
                latency_ms: started.elapsed().as_millis() as u64,
            });
        }
    };
    let status = response.status().as_u16();
    if !response.status().is_success() {
        let body = redact_secret(&response.text().await.unwrap_or_default(), &api_key);
        let (code, message) = status_error(status, &body);
        return Ok(AiConnectionTestResult {
            ok: false,
            status: code,
            message,
            model: None,
            latency_ms: started.elapsed().as_millis() as u64,
        });
    }
    let body = response.text().await.unwrap_or_default();
    let (content, model) = match extract_complete_response(&body) {
        Ok(result) => result,
        Err(message) => {
            return Ok(AiConnectionTestResult {
                ok: false,
                status: "invalid_response".into(),
                message,
                model: None,
                latency_ms: started.elapsed().as_millis() as u64,
            });
        }
    };
    if content.is_none() {
        return Ok(AiConnectionTestResult {
            ok: false,
            status: "invalid_response".into(),
            message: "连接成功，但响应中没有文本内容".into(),
            model,
            latency_ms: started.elapsed().as_millis() as u64,
        });
    }
    Ok(AiConnectionTestResult {
        ok: true,
        status: "success".into(),
        message: "API 响应正常".into(),
        model: model.or(Some(connection.model)),
        latency_ms: started.elapsed().as_millis() as u64,
    })
}

#[tauri::command]
pub fn ai_connections_list(app: AppHandle) -> Result<Vec<PublicAiConnection>, String> {
    let secrets = read_secrets(&app)?;
    Ok(read_connections(&app)?
        .iter()
        .map(|connection| public_connection(connection, &secrets))
        .collect())
}

#[tauri::command]
pub fn ai_connection_save(
    app: AppHandle,
    input: AiConnectionInput,
) -> Result<PublicAiConnection, String> {
    let mut connections = read_connections(&app)?;
    let mut secrets = read_secrets(&app)?;
    let name = input.name.trim();
    let model = input.model.trim();
    if name.is_empty() {
        return Err("请填写连接名称".to_string());
    }
    if model.is_empty() {
        return Err("请填写模型名称".to_string());
    }
    let base_url = normalize_base_url(&input.base_url)?;
    let id = input
        .id
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let existing = connections.iter().position(|item| item.id == id);
    if existing.is_none() && input.api_key.as_deref().unwrap_or("").trim().is_empty() {
        return Err("新连接必须填写 API Key".to_string());
    }
    if let Some(key) = input
        .api_key
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        secrets.keys.insert(id.clone(), protect_secret(key.trim())?);
    }
    let now = now_ms();
    if let Some(index) = existing {
        let mut record = connections[index].clone();
        record.name = name.to_string();
        record.base_url = base_url;
        record.model = model.to_string();
        if let Some(tokens) = input.max_output_tokens {
            record.max_output_tokens = tokens.clamp(64, 32768);
        }
        record.updated_at = now;
        connections[index] = record;
    } else {
        connections.push(AiConnectionRecord {
            id: id.clone(),
            name: name.to_string(),
            base_url,
            model: model.to_string(),
            max_output_tokens: input.max_output_tokens.unwrap_or(1024).clamp(64, 32768),
            is_default: false,
            created_at: now,
            updated_at: now,
        });
    }
    if input.make_default || !connections.iter().any(|item| item.is_default) {
        for connection in &mut connections {
            connection.is_default = connection.id == id;
        }
    }
    let saved = connections
        .iter()
        .find(|item| item.id == id)
        .cloned()
        .ok_or_else(|| "保存 AI 连接失败".to_string())?;
    write_secrets(&app, &secrets)?;
    write_connections(&app, &connections)?;
    Ok(public_connection(&saved, &secrets))
}

#[tauri::command]
pub fn ai_connection_delete(app: AppHandle, id: String) -> Result<(), String> {
    let mut connections = read_connections(&app)?;
    let mut secrets = read_secrets(&app)?;
    let was_default = connections
        .iter()
        .any(|item| item.id == id && item.is_default);
    connections.retain(|item| item.id != id);
    secrets.keys.remove(&id);
    if was_default {
        if let Some(first) = connections.first_mut() {
            first.is_default = true;
        }
    }
    write_secrets(&app, &secrets)?;
    write_connections(&app, &connections)
}

#[tauri::command]
pub fn ai_connection_set_default(app: AppHandle, id: String) -> Result<(), String> {
    let mut connections = read_connections(&app)?;
    if !connections.iter().any(|item| item.id == id) {
        return Err("找不到该 AI 连接".to_string());
    }
    for connection in &mut connections {
        connection.is_default = connection.id == id;
    }
    write_connections(&app, &connections)
}

#[tauri::command]
pub async fn ai_connection_test(
    app: AppHandle,
    connection_id: String,
) -> Result<AiConnectionTestResult, String> {
    test_connection(app, connection_id).await
}

#[tauri::command]
pub async fn ai_chat_start(
    app: AppHandle,
    runtime: State<'_, AiRuntime>,
    request: AiChatRequest,
) -> Result<(), String> {
    if request.request_id.trim().is_empty() {
        return Err("缺少请求 ID".to_string());
    }
    if request.messages.is_empty() {
        return Err("消息不能为空".to_string());
    }
    let cancels = runtime.cancels.clone();
    let request_id = request.request_id.clone();
    let cleanup_id = request_id.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = stream_chat(app.clone(), cancels.clone(), request).await {
            emit_stream(
                &app,
                AiStreamEvent::Error {
                    request_id,
                    message: error,
                    code: Some("internal".into()),
                },
            );
        }
        if let Ok(mut map) = cancels.lock() {
            map.remove(&cleanup_id);
        }
    });
    Ok(())
}

#[tauri::command]
pub fn ai_chat_cancel(runtime: State<'_, AiRuntime>, request_id: String) -> Result<(), String> {
    if let Some(cancel) = runtime
        .cancels
        .lock()
        .map_err(|_| "AI 请求状态锁失败".to_string())?
        .get(&request_id)
    {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_openai_delta_and_done() {
        let chunk = r#"{"choices":[{"delta":{"content":"你好"}}]}"#;
        assert_eq!(parse_openai_delta(chunk).unwrap().as_deref(), Some("你好"));
        assert_eq!(parse_openai_delta("[DONE]").unwrap(), None);
        assert!(parse_openai_delta("{broken").is_err());
    }

    #[test]
    fn parses_usage_when_provider_returns_it() {
        let usage = parse_openai_usage(
            r#"{"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":8,"total_tokens":20}}"#,
        )
        .unwrap()
        .expect("usage");
        assert_eq!(usage.prompt_tokens, Some(12));
        assert_eq!(usage.completion_tokens, Some(8));
        assert_eq!(usage.total_tokens, Some(20));
        assert!(parse_openai_usage(r#"{"choices":[]}"#).unwrap().is_none());
    }

    #[test]
    fn buffers_split_sse_frames() {
        let mut buffer = SseBuffer::default();
        assert!(buffer
            .push("data: {\"choices\":[{\"delta\":{\"content\":\"你")
            .is_empty());
        let frames = buffer.push("好\"}}]}\n\n");
        assert_eq!(frames.len(), 1);
        assert!(frames[0].contains("你好"));
        assert!(buffer.finish().is_none());
    }

    #[test]
    fn handles_multiple_frames_and_done() {
        let mut buffer = SseBuffer::default();
        let frames = buffer.push("event: message\ndata: first\n\ndata: [DONE]\n\n");
        assert_eq!(frames, vec!["first".to_string(), "[DONE]".to_string()]);
    }

    #[test]
    fn normalizes_compatible_base_urls() {
        assert_eq!(
            normalize_base_url("https://api.openai.com").unwrap(),
            "https://api.openai.com/v1"
        );
        assert_eq!(
            normalize_base_url("https://api.openai.com/v1/chat/completions").unwrap(),
            "https://api.openai.com/v1"
        );
        assert_eq!(
            normalize_base_url("http://127.0.0.1:11434/v1").unwrap(),
            "http://127.0.0.1:11434/v1"
        );
        assert!(normalize_base_url("file:///tmp/key").is_err());
    }

    #[test]
    fn classifies_standard_errors() {
        assert_eq!(status_error(401, "").0, "auth");
        assert_eq!(status_error(404, "").0, "model");
        assert_eq!(status_error(429, "").0, "quota");
        assert_eq!(status_error(503, "").0, "unavailable");
        assert_eq!(
            status_error(500, "{\"error\":{\"message\":\"bad\"}}").1,
            "服务不可用（500）：bad"
        );
    }

    #[test]
    fn public_connection_does_not_include_key() {
        let record = AiConnectionRecord {
            id: "one".into(),
            name: "本地".into(),
            base_url: "http://127.0.0.1:11434/v1".into(),
            model: "qwen".into(),
            max_output_tokens: 1024,
            is_default: true,
            created_at: 1,
            updated_at: 2,
        };
        let mut secrets = SecretFile::default();
        secrets.keys.insert("one".into(), "ciphertext".into());
        let public = public_connection(&record, &secrets);
        let json = serde_json::to_string(&public).unwrap();
        assert!(!json.contains("ciphertext"));
        assert!(!json.contains("apiKey"));
    }

    #[test]
    fn redacts_secret_from_provider_errors() {
        assert_eq!(
            redact_secret("bad key sk-test-secret", "sk-test-secret"),
            "bad key [redacted]"
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dpapi_round_trip() {
        let encrypted = protect_secret("sk-test-secret").unwrap();
        assert_ne!(encrypted, "sk-test-secret");
        assert_eq!(unprotect_secret(&encrypted).unwrap(), "sk-test-secret");
    }
}
