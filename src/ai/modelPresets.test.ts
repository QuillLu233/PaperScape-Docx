import { describe, expect, it } from 'vitest';
import { MODEL_SUGGESTIONS, suggestModelForBaseUrl } from './modelPresets';

describe('AI model suggestions', () => {
  it('suggests provider defaults without blocking custom model ids', () => {
    expect(suggestModelForBaseUrl('https://api.deepseek.com')).toBe('deepseek-chat');
    expect(suggestModelForBaseUrl('https://api.openai.com/v1')).toBe('gpt-4o-mini');
    expect(suggestModelForBaseUrl('https://example.com/v1')).toBe('');
    expect(MODEL_SUGGESTIONS.some((model) => model.id === 'deepseek-reasoner')).toBe(true);
  });
});
