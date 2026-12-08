import { describe, expect, it } from 'vitest';
import { BUILTIN_PROMPTS, buildPrompt, promptDefinition } from './promptEngine';
import type { AiDocumentContext } from './types';

const document: AiDocumentContext = {
  title: '示例文稿',
  selection: '风从窗子吹进来。',
  before: '下午很安静。',
  after: '纸页翻过一页。',
  paragraph: '风从窗子吹进来。',
  characterCount: 8,
  hasSelection: true,
};

describe('AI prompt engine', () => {
  it('exposes built-in actions independently of API clients', () => {
    expect(BUILTIN_PROMPTS.map((prompt) => prompt.action)).toEqual([
      'rewrite',
      'polish',
      'continue',
      'proofread',
      'analysis',
      'summarize',
      'expand',
      'chat',
      'custom',
    ]);
    expect(promptDefinition('polish').label).toBe('润色选中内容');
  });

  it('builds system and user messages with document context', () => {
    const messages = buildPrompt('polish', { document });
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('system');
    expect(messages[1].content).toContain('示例文稿');
    expect(messages[1].content).toContain('风从窗子吹进来。');
    expect(messages[1].content).toContain('下午很安静。');
    expect(messages[0].content).toContain('修改强度');
  });

  it('requires a selection except for continuation and chat', () => {
    expect(() =>
      buildPrompt('rewrite', {
        document: { ...document, selection: '', hasSelection: false },
      }),
    ).toThrow('选中');
    expect(() =>
      buildPrompt('continue', {
        document: { ...document, selection: '', hasSelection: false },
      }),
    ).not.toThrow();
    expect(() =>
      buildPrompt('chat', {
        document: { ...document, selection: '', hasSelection: false },
        instruction: '这一段的节奏怎么样？',
      }),
    ).not.toThrow();
  });

  it('uses a custom instruction', () => {
    const messages = buildPrompt('custom', {
      document,
      instruction: '改成更克制的叙述。',
    });
    expect(messages[1].content).toContain('更克制');
    expect(() => buildPrompt('custom', { document, instruction: ' ' })).toThrow('自定义指令');
  });
});
