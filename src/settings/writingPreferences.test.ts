import { describe, expect, it } from 'vitest';
import {
  editorPxToDocxPt,
  loadWritingPreferences,
  sanitizeWritingSettings,
  saveWritingPreferences,
} from './writingPreferences';

describe('writing preferences', () => {
  it('sanitizes persisted editing preferences', () => {
    expect(sanitizeWritingSettings({ fontSize: 99, lineHeight: 0.2, editorWidth: 9999 })).toEqual({
      fontSize: 24,
      lineHeight: 1.4,
      editorWidth: 980,
    });
  });

  it('round-trips global preferences and maps editor px to DOCX points', () => {
    saveWritingPreferences({ fontSize: 20, lineHeight: 1.8, editorWidth: 760 });
    expect(loadWritingPreferences()).toEqual({
      fontSize: 20,
      lineHeight: 1.8,
      editorWidth: 760,
    });
    expect(editorPxToDocxPt(18)).toBe(13.5);
    expect(editorPxToDocxPt(20)).toBe(15);
  });
});
