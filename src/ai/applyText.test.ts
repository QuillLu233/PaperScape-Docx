import { describe, expect, it } from 'vitest';
import { toPlainSuggestion } from './applyText';

describe('plain-text suggestion conversion', () => {
  it('removes a leading result label and markdown decoration', () => {
    expect(
      toPlainSuggestion('**润色结果**\n\n**风**从窗子吹进来，`纸页`翻过一页。'),
    ).toBe('风从窗子吹进来，纸页翻过一页。');
  });

  it('keeps paragraph breaks and removes list markers', () => {
    expect(toPlainSuggestion('## 续写\n\n- 第一句\n- 第二句')).toBe(
      '续写\n\n第一句\n第二句',
    );
  });
});
