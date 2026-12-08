import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from './MarkdownView';

describe('AI markdown blocks', () => {
  it('parses headings, paragraphs, lists and code', () => {
    const blocks = parseMarkdownBlocks(
      '# 标题\n\n一段**重点**文字。\n\n- 第一项\n- 第二项\n\n1. 步骤\n\n```\ncode\n```',
    );
    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'bullets',
      'numbers',
      'code',
    ]);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 });
    expect(blocks[2]).toMatchObject({ type: 'bullets', items: ['第一项', '第二项'] });
  });
});
