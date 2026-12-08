import type { AiDocumentContext, AiMessage, AiPromptAction } from './types';

export interface PromptDefinition {
  action: AiPromptAction;
  label: string;
  description: string;
  system: string;
  instruction: string;
}

export interface PromptContext {
  document: AiDocumentContext;
  instruction?: string;
}

const BASE_SYSTEM =
  '你是 PaperScape 的中文写作助手。只输出可以直接放回正文的文字，不解释修改过程，不使用 Markdown 代码围栏。保留原文的语气、人称、时态和叙事距离。';

const PROMPTS: Record<AiPromptAction, PromptDefinition> = {
  rewrite: {
    action: 'rewrite',
    label: '重写选中内容',
    description: '保持原意，换一种更清楚的表达。',
    system: `${BASE_SYSTEM} 重写时保留事实与人物关系，避免扩写。`,
    instruction: '重写下面这段文字，使表达更清楚、自然，长度接近原文。',
  },
  polish: {
    action: 'polish',
    label: '润色选中内容',
    description: '修正语病、标点和节奏，不改动情节。',
    system: `${BASE_SYSTEM} 润色只处理语言问题，不增加新情节或新信息。`,
    instruction: '润色下面这段文字，修正语病、重复和不自然的节奏，保留原意。',
  },
  continue: {
    action: 'continue',
    label: '续写',
    description: '从光标处接着写，延续当前语气。',
    system: `${BASE_SYSTEM} 续写要延续上下文，不总结，不跳出当前场景。`,
    instruction: '从光标处继续写下去，约 150 到 300 字，延续当前场景和语气。',
  },
  summarize: {
    action: 'summarize',
    label: '总结',
    description: '压缩选中内容，保留关键信息。',
    system: `${BASE_SYSTEM} 总结要短，不加入评价。`,
    instruction: '用简洁的中文总结选中内容，保留人物、动作和结果。',
  },
  expand: {
    action: 'expand',
    label: '扩写',
    description: '补充动作、感官和环境细节。',
    system: `${BASE_SYSTEM} 扩写只补细节，不改变事件顺序和人物动机。`,
    instruction: '扩写下面这段文字，补充动作、感官和环境细节，长度约为原文的两倍。',
  },
  custom: {
    action: 'custom',
    label: '自定义指令',
    description: '用一句话描述你希望怎么改。',
    system: BASE_SYSTEM,
    instruction: '',
  },
};

export const BUILTIN_PROMPTS: readonly PromptDefinition[] = Object.values(PROMPTS);

export function promptDefinition(action: AiPromptAction): PromptDefinition {
  return PROMPTS[action];
}

function contextBlock(document: AiDocumentContext): string {
  const parts = [
    `作品：${document.title || '未命名文稿'}`,
    document.selection ? `选中内容：\n${document.selection}` : '',
    document.before ? `选中前文：\n${document.before}` : '',
    document.after ? `选中后文：\n${document.after}` : '',
  ];
  return parts.filter(Boolean).join('\n\n');
}

export function buildPrompt(action: AiPromptAction, context: PromptContext): AiMessage[] {
  const definition = PROMPTS[action];
  const instruction =
    action === 'custom' ? (context.instruction ?? '').trim() : definition.instruction;
  if (!instruction) throw new Error('请填写自定义指令');
  if (!context.document.selection && action !== 'continue') {
    throw new Error('请先选中一段文字');
  }

  return [
    { role: 'system', content: definition.system },
    {
      role: 'user',
      content: `${instruction}\n\n${contextBlock(context.document)}`,
    },
  ];
}
