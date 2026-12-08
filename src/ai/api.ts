import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AiChatRequest,
  AiConnection,
  AiConnectionDraft,
  AiConnectionTestResult,
  AiStreamEvent,
} from './types';

export const AI_STREAM_EVENT = 'ai:stream';

export function listAiConnections(): Promise<AiConnection[]> {
  return invoke<AiConnection[]>('ai_connections_list');
}

export function saveAiConnection(draft: AiConnectionDraft): Promise<AiConnection> {
  return invoke<AiConnection>('ai_connection_save', {
    input: {
      id: draft.id ?? null,
      name: draft.name,
      baseUrl: draft.baseUrl,
      model: draft.model,
      maxOutputTokens: draft.maxOutputTokens,
      apiKey: draft.apiKey.trim() || null,
      makeDefault: draft.makeDefault,
    },
  });
}

export function deleteAiConnection(id: string): Promise<void> {
  return invoke<void>('ai_connection_delete', { id });
}

export function setDefaultAiConnection(id: string): Promise<void> {
  return invoke<void>('ai_connection_set_default', { id });
}

export function testAiConnection(connectionId: string): Promise<AiConnectionTestResult> {
  return invoke<AiConnectionTestResult>('ai_connection_test', { connectionId });
}

export function startAiChat(request: AiChatRequest): Promise<void> {
  return invoke<void>('ai_chat_start', { request });
}

export function cancelAiChat(requestId: string): Promise<void> {
  return invoke<void>('ai_chat_cancel', { requestId });
}

export function listenAiStream(
  handler: (event: AiStreamEvent) => void,
): Promise<UnlistenFn> {
  return listen<AiStreamEvent>(AI_STREAM_EVENT, (event) => handler(event.payload));
}
