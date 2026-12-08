import type { AiPromptAction } from './types';

export interface PromptPreset {
  id: string;
  name: string;
  action: AiPromptAction;
  instruction: string;
  createdAt: number;
}

const PRESETS_KEY = 'paperscape.ai.promptPresets.v1';
const INSTRUCTIONS_KEY = 'paperscape.ai.promptInstructions.v1';
const ACTIONS: AiPromptAction[] = [
  'rewrite',
  'polish',
  'proofread',
  'analysis',
  'continue',
  'summarize',
  'expand',
  'chat',
  'custom',
];

function isAction(value: unknown): value is AiPromptAction {
  return typeof value === 'string' && ACTIONS.includes(value as AiPromptAction);
}

function sanitizePreset(value: unknown): PromptPreset | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    typeof record.name !== 'string' ||
    !isAction(record.action) ||
    typeof record.instruction !== 'string'
  ) {
    return null;
  }
  return {
    id: record.id,
    name: record.name.trim() || '未命名预设',
    action: record.action,
    instruction: record.instruction.slice(0, 4000),
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : Date.now(),
  };
}

export function loadPromptPresets(): PromptPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PRESETS_KEY) || '[]');
    return Array.isArray(parsed)
      ? parsed.map(sanitizePreset).filter((preset): preset is PromptPreset => Boolean(preset))
      : [];
  } catch {
    return [];
  }
}

export function savePromptPresets(presets: PromptPreset[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
}

export function createPromptPreset(
  name: string,
  action: AiPromptAction,
  instruction: string,
): PromptPreset {
  return {
    id: `preset-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name: name.trim() || '未命名预设',
    action,
    instruction: instruction.slice(0, 4000),
    createdAt: Date.now(),
  };
}

export function loadPromptInstructions(): Partial<Record<AiPromptAction, string>> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(INSTRUCTIONS_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Partial<Record<AiPromptAction, string>> = {};
    for (const action of ACTIONS) {
      const value = (parsed as Record<string, unknown>)[action];
      if (typeof value === 'string' && value.trim()) result[action] = value.slice(0, 4000);
    }
    return result;
  } catch {
    return {};
  }
}

export function savePromptInstructions(
  instructions: Partial<Record<AiPromptAction, string>>,
): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(INSTRUCTIONS_KEY, JSON.stringify(instructions));
}
