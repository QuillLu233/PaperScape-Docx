import type { AiChatRequest, AiStreamEvent } from './types';

export interface AiStreamHandlers {
  onEvent: (event: AiStreamEvent) => void;
  onError?: (error: Error) => void;
}

/**
 * The frontend only knows this interface. Rust owns the HTTP request, SSE
 * parsing, cancellation and API key so the WebView never makes provider calls.
 */
export interface AiTransport {
  streamChat(
    request: AiChatRequest,
    handlers: AiStreamHandlers,
    signal?: AbortSignal,
  ): Promise<void>;
  cancel(requestId: string): Promise<void>;
}

const EVENT_TYPES = new Set(['delta', 'usage', 'done', 'error']);

export function isAiStreamEvent(value: unknown): value is AiStreamEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Record<string, unknown>;
  if (typeof event.requestId !== 'string' || !EVENT_TYPES.has(String(event.type))) {
    return false;
  }
  if (event.type === 'delta') return typeof event.delta === 'string';
  if (event.type === 'usage') return Boolean(event.usage) && typeof event.usage === 'object';
  if (event.type === 'error') return typeof event.message === 'string';
  return true;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
