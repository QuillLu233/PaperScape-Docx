import type {
  AiDocumentContext,
  AiMessage,
  AiPromptAction,
  AiWritingPreferences,
} from './types';
import { DEFAULT_AI_PREFERENCES } from './preferences';

export interface PromptDefinition {
  action: AiPromptAction;
  label: string;
  description: string;
  system: string;
  instruction: string;
  version: number;
}

export interface PromptContext {
  document: AiDocumentContext;
  instruction?: string;
  preferences?: AiWritingPreferences;
}

export interface PromptParts {
  baseSystem: string;
  taskSystem: string;
  preferenceSystem: string;
  userInstruction: string;
  selectedText: string;
  contextText: string;
}

const BASE_SYSTEM =
  '你是 PaperScape 的中文写作助手。只输出可以直接放回正文的文字，不解释修改过程，不使用 Markdown 代码围栏。保留原文的语气、人称、时态和叙事距离。';

const PROMPTS: Record<AiPromptAction, PromptDefinition> = {
  rewrite: {
    action: 'rewrite',
    label: '自定义改写',
    description: '按用户要求改写，保留事实与叙述视角。',
    system: `${BASE_SYSTEM} 重写时保留事实与人物关系，避免扩写。`,
    instruction: '按照补充要求重写下面这段文字，保留事实、人物关系和叙述视角。',
    version: 1,
  },
  polish: {
    action: 'polish',
    label: '润色选中内容',
    description: '修正语病、标点和节奏，不改动情节。',
    system: `${BASE_SYSTEM} 润色只处理语言问题，不增加新情节或新信息。`,
    instruction: '润色下面这段文字，修正语病、重复和不自然的节奏，保留原意。',
    version: 1,
  },
  continue: {
    action: 'continue',
    label: '续写',
    description: '从光标处接着写，延续当前语气。',
    system: `${BASE_SYSTEM} 续写要延续上下文，不总结，不跳出当前场景。`,
    instruction: '从光标处继续写下去，约 150 到 300 字，延续当前场景和语气。',
    version: 1,
  },
  proofread: {
    action: 'proofread',
    label: '纠错校对',
    description: '修正错别字、语病、标点和明显的搭配问题。',
    system: `${BASE_SYSTEM} 校对只修正确定的错误，不润色风格，不新增信息。`,
    instruction: '校对下面这段文字，修正错别字、语病、标点和搭配问题；输出修正后的完整文字，不要解释。',
    version: 1,
  },
  analysis: {
    action: 'analysis',
    label: '文本分析',
    description: '分析结构、逻辑、语言和节奏，给出具体问题与修改建议。',
    system: `${BASE_SYSTEM} 文本分析只输出分析结果，不直接改写原文。`,
    instruction: `分析下面这段文字的结构、逻辑、语言和节奏。请严格按以下格式输出，每个问题都要有建议：
问题：具体问题
建议：对应修改建议`,
    version: 1,
  },
  summarize: {
    action: 'summarize',
    label: '文本精简',
    description: '压缩冗余表达，保留人物、动作和关键信息。',
    system: `${BASE_SYSTEM} 精简要短，不加入评价。`,
    instruction: '精简下面这段文字，保留人物、动作、因果和关键信息，长度约为原文的一半。',
    version: 1,
  },
  expand: {
    action: 'expand',
    label: '文本扩写',
    description: '补充动作、感官和环境细节。',
    system: `${BASE_SYSTEM} 扩写只补细节，不改变事件顺序和人物动机。`,
    instruction: '扩写下面这段文字，补充动作、感官和环境细节，长度约为原文的两倍。',
    version: 1,
  },
  chat: {
    action: 'chat',
    label: '自由对话',
    description: '围绕当前文稿提问，不直接改写正文。',
    system: `${BASE_SYSTEM} 这是对话模式：回答用户的写作问题，不直接把正文改写成新版本。`,
    instruction: '',
    version: 1,
  },
  custom: {
    action: 'custom',
    label: '自定义指令',
    description: '用一句话描述你希望怎么改。',
    system: BASE_SYSTEM,
    instruction: '',
    version: 1,
  },
};

export const BUILTIN_PROMPTS: readonly PromptDefinition[] = Object.values(PROMPTS);

export function promptDefinition(action: AiPromptAction): PromptDefinition {
  return PROMPTS[action];
}

function preferenceBlock(preferences: AiWritingPreferences): string {
  const intensity = {
    light: '修改强度：轻度。只做必要的语句修正，尽量保留原句结构。',
    balanced: '修改强度：平衡。在不改变原意的前提下改善表达和节奏。',
    strong: '修改强度：较强。允许重组句子和段落，但必须保留事实、人物和语气。',
  }[preferences.intensity];
  const style = {
    preserve: '写作风格：贴近原文，保留作者的用词和叙述距离。',
    concise: '写作风格：简洁，减少冗余，但不删掉必要信息。',
    literary: '写作风格：偏文学，重视意象、节奏和留白，避免堆砌辞藻。',
    plain: '写作风格：平实清楚，使用自然的现代汉语。',
  }[preferences.style];
  const requirement = preferences.customRequirement.trim();
  return ['写作偏好：', intensity, style, requirement ? `额外要求：${requirement}` : '']
    .filter(Boolean)
    .join('\n');
}

export function buildPromptParts(action: AiPromptAction, context: PromptContext): PromptParts {
  const definition = PROMPTS[action];
  const preferences = context.preferences ?? DEFAULT_AI_PREFERENCES;
  const extraInstruction = (context.instruction ?? '').trim();
  const instruction =
    action === 'custom' || action === 'chat'
      ? extraInstruction
      : [definition.instruction, extraInstruction ? `补充要求：${extraInstruction}` : '']
          .filter(Boolean)
          .join('\n');
  if (!instruction) throw new Error('请填写自定义指令');
  if (
    !context.document.selection &&
    action !== 'continue' &&
    action !== 'chat'
  ) {
    throw new Error('请先选中一段文字，或填写手动输入内容');
  }
  return {
    baseSystem: BASE_SYSTEM,
    taskSystem: definition.system,
    preferenceSystem: preferenceBlock(preferences),
    userInstruction: instruction,
    selectedText: context.document.selection,
    contextText: contextBlock(context.document),
  };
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
  const parts = buildPromptParts(action, context);
  return [
    {
      role: 'system',
      content: `${parts.baseSystem}\n${parts.taskSystem}\n${parts.preferenceSystem}`,
    },
    { role: 'user', content: `${parts.userInstruction}\n\n${parts.contextText}` },
  ];
}
