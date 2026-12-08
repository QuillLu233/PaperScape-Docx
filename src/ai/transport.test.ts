import { describe, expect, it } from 'vitest';
import { isAiStreamEvent } from './transport';

describe('AI stream protocol', () => {
  it('accepts delta, done and error events', () => {
    expect(isAiStreamEvent({ type: 'delta', requestId: 'r', delta: '文字' })).toBe(true);
    expect(
      isAiStreamEvent({
        type: 'usage',
        requestId: 'r',
        usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 },
      }),
    ).toBe(true);
    expect(isAiStreamEvent({ type: 'done', requestId: 'r' })).toBe(true);
    expect(isAiStreamEvent({ type: 'error', requestId: 'r', message: '失败' })).toBe(true);
  });

  it('rejects malformed events', () => {
    expect(isAiStreamEvent(null)).toBe(false);
    expect(isAiStreamEvent({ type: 'delta', requestId: 'r' })).toBe(false);
    expect(isAiStreamEvent({ type: 'other', requestId: 'r' })).toBe(false);
    expect(isAiStreamEvent({ type: 'error', requestId: 'r' })).toBe(false);
  });
});
