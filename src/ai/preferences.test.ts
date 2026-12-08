import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_PREFERENCES,
  loadAiPreferences,
  sanitizeAiPreferences,
  saveAiPreferences,
} from './preferences';

describe('AI writing preferences', () => {
  it('sanitizes unknown values', () => {
    const preferences = sanitizeAiPreferences({
      intensity: 'extreme',
      style: 'concise',
      defaultContext: 'whole-book',
      customRequirement: '保留第一人称',
    });
    expect(preferences.intensity).toBe(DEFAULT_AI_PREFERENCES.intensity);
    expect(preferences.style).toBe('concise');
    expect(preferences.defaultContext).toBe(DEFAULT_AI_PREFERENCES.defaultContext);
    expect(preferences.customRequirement).toBe('保留第一人称');
  });

  it('round-trips through local storage', () => {
    saveAiPreferences({
      intensity: 'strong',
      style: 'literary',
      defaultContext: 'paragraph',
      customRequirement: '少用形容词',
    });
    expect(loadAiPreferences()).toMatchObject({
      intensity: 'strong',
      style: 'literary',
      defaultContext: 'paragraph',
      customRequirement: '少用形容词',
    });
  });
});
