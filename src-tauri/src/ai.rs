#![allow(dead_code)]

//! Phase 0 AI protocol skeleton.
//!
//! This module intentionally has no Tauri commands and performs no network
//! requests yet. It defines the data exchanged with the future Rust transport:
//! connections, Chat Completions messages, stream events and SSE framing.

use serde::{Deserialize, Serialize};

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

/// Stored only in Rust-owned configuration. Never expose `api_key` to the UI.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionRecord {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub model: String,
    pub api_key: String,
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
    pub created_at: u64,
    pub updated_at: u64,
}

impl AiConnectionRecord {
    pub fn public(&self) -> PublicAiConnection {
        PublicAiConnection {
            id: self.id.clone(),
            name: self.name.clone(),
            base_url: self.base_url.clone(),
            model: self.model.clone(),
            created_at: self.created_at,
            updated_at: self.updated_at,
        }
    }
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
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AiStreamEvent {
    Delta {
        #[serde(rename = "requestId")]
        request_id: String,
        delta: String,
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

#[derive(Debug, Deserialize)]
pub struct ChatCompletionChunk {
    #[serde(default)]
    pub choices: Vec<ChatCompletionChoice>,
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

/// Parse one OpenAI-compatible SSE frame and return its delta text.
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

/// Extract and concatenate all `data:` lines from one SSE frame.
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
    fn public_connection_does_not_include_key() {
        let record = AiConnectionRecord {
            id: "one".into(),
            name: "本地".into(),
            base_url: "http://127.0.0.1:11434/v1".into(),
            model: "qwen".into(),
            api_key: "secret".into(),
            created_at: 1,
            updated_at: 2,
        };
        let public = record.public();
        let json = serde_json::to_string(&public).unwrap();
        assert!(!json.contains("secret"));
        assert!(!json.contains("apiKey"));
    }
}
