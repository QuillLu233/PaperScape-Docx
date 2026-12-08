import { describe, expect, it } from 'vitest';
import {
  createPromptPreset,
  loadPromptInstructions,
  loadPromptPresets,
  savePromptInstructions,
  savePromptPresets,
} from './promptPresets';

describe('prompt presets', () => {
  it('round-trips custom prompt presets', () => {
    const preset = createPromptPreset('克制叙述', 'polish', '少用形容词');
    savePromptPresets([preset]);
    expect(loadPromptPresets()).toMatchObject([
      { name: '克制叙述', action: 'polish', instruction: '少用形容词' },
    ]);
  });

  it('round-trips per-task additional instructions', () => {
    savePromptInstructions({ expand: '补声音，不补心理', chat: '   ' });
    expect(loadPromptInstructions()).toEqual({ expand: '补声音，不补心理' });
  });
});
