import type {
  AiContextRange,
  AiRewriteIntensity,
  AiWritingPreferences,
  AiWritingStyle,
} from './types';

const STORAGE_KEY = 'paperscape.ai.preferences.v1';

export const DEFAULT_AI_PREFERENCES: AiWritingPreferences = {
  intensity: 'balanced',
  style: 'preserve',
  defaultContext: 'window',
  customRequirement: '',
};

const INTENSITIES: AiRewriteIntensity[] = ['light', 'balanced', 'strong'];
const STYLES: AiWritingStyle[] = ['preserve', 'concise', 'literary', 'plain'];
const CONTEXT_RANGES: AiContextRange[] = ['selection', 'paragraph', 'window'];

function oneOf<T extends string>(value: unknown, values: T[], fallback: T): T {
  return typeof value === 'string' && values.includes(value as T) ? (value as T) : fallback;
}

export function sanitizeAiPreferences(value: unknown): AiWritingPreferences {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    intensity: oneOf(record.intensity, INTENSITIES, DEFAULT_AI_PREFERENCES.intensity),
    style: oneOf(record.style, STYLES, DEFAULT_AI_PREFERENCES.style),
    defaultContext: oneOf(
      record.defaultContext,
      CONTEXT_RANGES,
      DEFAULT_AI_PREFERENCES.defaultContext,
    ),
    customRequirement:
      typeof record.customRequirement === 'string' ? record.customRequirement.slice(0, 500) : '',
  };
}

export function loadAiPreferences(): AiWritingPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_AI_PREFERENCES };
  try {
    return sanitizeAiPreferences(JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null'));
  } catch {
    return { ...DEFAULT_AI_PREFERENCES };
  }
}

export function saveAiPreferences(preferences: AiWritingPreferences): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeAiPreferences(preferences)));
}
