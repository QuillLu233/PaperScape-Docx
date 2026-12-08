import type { AiConnection, AiConnectionDraft, AiConnectionValidation } from './types';

const HTTP_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Normalize the URL a user enters for an OpenAI-compatible endpoint.
 *
 * Accepted examples:
 *   https://api.openai.com
 *   https://api.openai.com/v1
 *   http://127.0.0.1:11434/v1
 *   https://openrouter.ai/api/v1/chat/completions
 */
export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请填写 API Base URL');

  const url = new URL(trimmed);
  if (!HTTP_PROTOCOLS.has(url.protocol)) {
    throw new Error('API Base URL 只能使用 http 或 https');
  }
  if (url.username || url.password) {
    throw new Error('API Base URL 不能包含用户名或密码');
  }

  let path = url.pathname.replace(/\/+$/, '');
  if (path.toLowerCase().endsWith('/chat/completions')) {
    path = path.slice(0, -'/chat/completions'.length).replace(/\/+$/, '');
  }
  if (!path) path = '/v1';

  return `${url.origin}${path}`;
}

export function chatCompletionsUrl(baseUrl: string): string {
  return `${normalizeBaseUrl(baseUrl)}/chat/completions`;
}

export function validateConnection(draft: AiConnectionDraft): AiConnectionValidation {
  const errors: AiConnectionValidation['errors'] = {};
  const name = draft.name.trim();
  const model = draft.model.trim();
  let normalizedBaseUrl = '';

  if (!name) errors.name = '请填写连接名称';
  if (!model) errors.model = '请填写模型名称';

  try {
    normalizedBaseUrl = normalizeBaseUrl(draft.baseUrl);
  } catch (error) {
    errors.baseUrl = error instanceof Error ? error.message : 'API Base URL 无效';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalizedBaseUrl,
  };
}

export function maskApiKey(apiKey: string): string {
  const value = apiKey.trim();
  if (!value) return '';
  if (value.length <= 8) return '••••';
  return `${value.slice(0, 3)}••••${value.slice(-4)}`;
}

export function connectionTitle(connection: Pick<AiConnection, 'name' | 'model'>): string {
  return `${connection.name} · ${connection.model}`;
}

export function createDraft(connection?: AiConnection): AiConnectionDraft {
  return {
    id: connection?.id,
    name: connection?.name ?? '',
    baseUrl: connection?.baseUrl ?? 'https://api.openai.com/v1',
    model: connection?.model ?? '',
    maxOutputTokens: connection?.maxOutputTokens ?? 1024,
    apiKey: '',
    makeDefault: connection?.isDefault ?? false,
  };
}
