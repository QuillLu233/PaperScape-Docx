import { describe, expect, it } from 'vitest';
import { diffText } from './diff';

describe('text diff', () => {
  it('marks retained, deleted and inserted text', () => {
    const result = diffText('风从窗子吹进来。', '风从窗子轻轻吹进来。');
    const types = result.parts.map((part) => part.type);
    expect(types).toContain('equal');
    expect(types).toContain('insert');
    expect(result.parts.some((part) => part.type === 'insert' && part.text.includes('轻轻'))).toBe(true);
  });

  it('returns a single equal part for identical text', () => {
    expect(diffText('同一句。', '同一句。')).toEqual({
      parts: [{ type: 'equal', text: '同一句。' }],
      coarse: false,
    });
  });

  it('handles deletion-only changes', () => {
    const result = diffText('这是一个很长的句子。', '这是一个句子。');
    expect(result.parts.some((part) => part.type === 'delete' && part.text.includes('很长'))).toBe(true);
  });
});
