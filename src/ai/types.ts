export type AiRole = 'system' | 'user' | 'assistant';

export interface AiMessage {
  role: AiRole;
  content: string;
}

/** A connection as exposed to the UI. API keys never live in this object. */
export interface AiConnection {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  maxOutputTokens: number;
  isDefault: boolean;
  hasKey: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Draft used when creating or editing a connection in Rust-owned storage. */
export interface AiConnectionDraft {
  id?: string;
  name: string;
  baseUrl: string;
  model: string;
  maxOutputTokens: number;
  apiKey: string;
  makeDefault: boolean;
}

export interface AiConnectionTestResult {
  ok: boolean;
  status:
    | 'success'
    | 'auth'
    | 'permission'
    | 'model'
    | 'quota'
    | 'timeout'
    | 'network'
    | 'unavailable'
    | 'invalid'
    | 'invalid_response'
    | 'config'
    | 'internal';
  message: string;
  model?: string | null;
  latencyMs: number;
}

export interface AiConnectionValidation {
  ok: boolean;
  errors: Partial<Record<'name' | 'baseUrl' | 'model', string>>;
  normalizedBaseUrl: string;
}

export interface AiChatRequest {
  requestId: string;
  connectionId: string;
  model?: string;
  messages: AiMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutSecs?: number;
}

export interface AiUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export type AiStreamEvent =
  | { type: 'delta'; requestId: string; delta: string }
  | { type: 'usage'; requestId: string; usage: AiUsage }
  | { type: 'done'; requestId: string; finishReason?: string }
  | { type: 'error'; requestId: string; message: string; code?: string };

export type AiPromptAction =
  | 'rewrite'
  | 'polish'
  | 'proofread'
  | 'analysis'
  | 'continue'
  | 'summarize'
  | 'expand'
  | 'chat'
  | 'custom';

export type AiAssistantTask =
  | 'polish'
  | 'proofread'
  | 'rewrite'
  | 'expand'
  | 'summarize'
  | 'analysis'
  | 'continue'
  | 'chat';

export type AiRewriteIntensity = 'light' | 'balanced' | 'strong';
export type AiWritingStyle = 'preserve' | 'concise' | 'literary' | 'plain';
export type AiContextRange = 'selection' | 'paragraph' | 'window';

export interface AiWritingPreferences {
  intensity: AiRewriteIntensity;
  style: AiWritingStyle;
  defaultContext: AiContextRange;
  customRequirement: string;
}

export interface AiDocumentContext {
  title: string;
  selection: string;
  before: string;
  after: string;
  paragraph: string;
  characterCount: number;
  hasSelection: boolean;
}

export interface AiSuggestionRange {
  from: number;
  to: number;
}

export interface AiSuggestion {
  requestId: string;
  text: string;
  range: AiSuggestionRange;
}

export type AiApplyMode = 'replace-selection' | 'insert-after' | 'copy';

export interface AiApplyPlan {
  mode: AiApplyMode;
  text: string;
  range: AiSuggestionRange | null;
}
