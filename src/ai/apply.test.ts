import { describe, expect, it } from 'vitest';
import { isValidRange, planApply } from './apply';

describe('AI suggestion application', () => {
  it('validates suggestion ranges', () => {
    expect(isValidRange({ from: 1, to: 4 }, 10)).toBe(true);
    expect(isValidRange({ from: 4, to: 1 }, 10)).toBe(false);
    expect(isValidRange({ from: 0, to: 11 }, 10)).toBe(false);
  });

  it('plans replace, insert and copy without touching the editor', () => {
    const suggestion = { requestId: 'r1', text: '  改好的句子。 ', range: { from: 2, to: 5 } };
    expect(planApply(suggestion, 'replace-selection', 10)).toEqual({
      mode: 'replace-selection',
      text: '改好的句子。',
      range: { from: 2, to: 5 },
    });
    expect(planApply(suggestion, 'insert-after', 10).range).toEqual({ from: 2, to: 5 });
    expect(planApply(suggestion, 'copy', 10).range).toBeNull();
  });

  it('rejects empty text and stale ranges', () => {
    expect(() =>
      planApply({ requestId: 'r', text: ' ', range: { from: 0, to: 1 } }, 'copy', 10),
    ).toThrow('为空');
    expect(() =>
      planApply({ requestId: 'r', text: '句子', range: { from: 0, to: 20 } }, 'copy', 10),
    ).toThrow('失效');
  });
});
