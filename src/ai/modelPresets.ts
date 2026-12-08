export interface ModelSuggestion {
  id: string;
  label: string;
  provider: string;
}

export const MODEL_SUGGESTIONS: ModelSuggestion[] = [
  { id: 'deepseek-chat', label: 'DeepSeek Chat', provider: 'DeepSeek' },
  { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner', provider: 'DeepSeek' },
  { id: 'gpt-4o-mini', label: 'GPT-4o mini', provider: 'OpenAI' },
  { id: 'gpt-4o', label: 'GPT-4o', provider: 'OpenAI' },
  { id: 'qwen-plus', label: 'Qwen Plus', provider: '通义千问' },
  { id: 'qwen3', label: 'Qwen 3', provider: '通义千问' },
  { id: 'glm-4-plus', label: 'GLM-4 Plus', provider: '智谱' },
];

export function suggestModelForBaseUrl(baseUrl: string): string {
  const value = baseUrl.toLowerCase();
  if (value.includes('deepseek')) return 'deepseek-chat';
  if (value.includes('openrouter')) return 'openai/gpt-4o-mini';
  if (value.includes('openai')) return 'gpt-4o-mini';
  return '';
}

export function modelPlaceholder(): string {
  return '例如 deepseek-chat / gpt-4o-mini / qwen-plus';
}
