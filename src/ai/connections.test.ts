import { describe, expect, it } from 'vitest';
import {
  chatCompletionsUrl,
  connectionTitle,
  createDraft,
  maskApiKey,
  normalizeBaseUrl,
  validateConnection,
} from './connections';

describe('AI connection helpers', () => {
  it('normalizes OpenAI-compatible base URLs', () => {
    expect(normalizeBaseUrl('https://api.openai.com')).toBe('https://api.openai.com/v1');
    expect(normalizeBaseUrl('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1');
    expect(normalizeBaseUrl('https://openrouter.ai/api/v1/chat/completions')).toBe(
      'https://openrouter.ai/api/v1',
    );
    expect(normalizeBaseUrl('http://127.0.0.1:11434/v1')).toBe('http://127.0.0.1:11434/v1');
  });

  it('builds the chat completions URL', () => {
    expect(chatCompletionsUrl('https://api.openai.com/v1')).toBe(
      'https://api.openai.com/v1/chat/completions',
    );
  });

  it('rejects unsupported or credential-bearing URLs', () => {
    expect(() => normalizeBaseUrl('ftp://example.com')).toThrow('http');
    expect(() => normalizeBaseUrl('https://user:secret@example.com/v1')).toThrow('用户名');
  });

  it('validates required fields', () => {
    const result = validateConnection({
      name: ' ',
      baseUrl: 'not a url',
      model: '',
      maxOutputTokens: 1024,
      apiKey: '',
      makeDefault: false,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.name).toBeTruthy();
    expect(result.errors.baseUrl).toBeTruthy();
    expect(result.errors.model).toBeTruthy();
  });

  it('masks keys and builds editable drafts', () => {
    expect(maskApiKey('sk-1234567890abcdef')).toBe('sk-••••cdef');
    expect(maskApiKey('short')).toBe('••••');
    const draft = createDraft({
      id: 'one',
      name: '本地',
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'qwen',
      maxOutputTokens: 1024,
      isDefault: true,
      hasKey: true,
      createdAt: 1,
      updatedAt: 2,
    });
    expect(draft.id).toBe('one');
    expect(draft.apiKey).toBe('');
    expect(connectionTitle({ name: '本地', model: 'qwen' })).toBe('本地 · qwen');
  });
});
