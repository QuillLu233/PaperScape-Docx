import { describe, expect, it } from 'vitest';
import { createDocumentContext, trimContext, trimFollowingContext } from './documentContext';

describe('AI document context', () => {
  it('trims leading and trailing context independently', () => {
    expect(trimContext('0123456789', 4)).toBe('…6789');
    expect(trimFollowingContext('0123456789', 4)).toBe('0123…');
  });

  it('normalizes title and selection metadata', () => {
    const context = createDocumentContext({
      title: '  ',
      selection: '  一段文字  ',
      before: '前文',
      after: '后文',
      paragraph: ' 一段文字 ',
    });
    expect(context.title).toBe('未命名文稿');
    expect(context.selection).toBe('一段文字');
    expect(context.hasSelection).toBe(true);
    expect(context.characterCount).toBe(4);
    expect(context.paragraph).toBe('一段文字');
  });

  it('marks an empty selection and applies the context limit', () => {
    const context = createDocumentContext(
      {
        title: '示例',
        selection: '',
        before: 'a'.repeat(20),
        after: 'b'.repeat(20),
        paragraph: '',
      },
      8,
    );
    expect(context.hasSelection).toBe(false);
    expect(context.before.startsWith('…')).toBe(true);
    expect(context.after.endsWith('…')).toBe(true);
  });
});
