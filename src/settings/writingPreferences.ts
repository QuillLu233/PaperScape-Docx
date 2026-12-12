import { DEFAULT_SETTINGS, EDITOR_WIDTH_MAX, EDITOR_WIDTH_MIN } from '../types';
import type { WritingSettings } from '../types';

const STORAGE_KEY = 'paperscape.writingPreferences.v1';

export function sanitizeWritingSettings(value: unknown): WritingSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_SETTINGS };
  const settings = value as Partial<WritingSettings>;
  const fontSize =
    typeof settings.fontSize === 'number' && Number.isFinite(settings.fontSize)
      ? Math.min(24, Math.max(14, settings.fontSize))
      : DEFAULT_SETTINGS.fontSize;
  const lineHeight =
    typeof settings.lineHeight === 'number' && Number.isFinite(settings.lineHeight)
      ? Math.min(2.4, Math.max(1.4, settings.lineHeight))
      : DEFAULT_SETTINGS.lineHeight;
  const editorWidth =
    typeof settings.editorWidth === 'number' && Number.isFinite(settings.editorWidth)
      ? Math.min(EDITOR_WIDTH_MAX, Math.max(EDITOR_WIDTH_MIN, settings.editorWidth))
      : DEFAULT_SETTINGS.editorWidth;
  return { fontSize, lineHeight, editorWidth };
}

export function loadWritingPreferences(): WritingSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    return sanitizeWritingSettings(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null'),
    );
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveWritingPreferences(settings: WritingSettings): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeWritingSettings(settings)));
}

/** Editor sizes are CSS pixels; DOCX sizes are points. */
export function editorPxToDocxPt(px: number): number {
  const points = Math.max(9, Math.min(36, Math.round(px * 0.75 * 2) / 2));
  return points;
}
