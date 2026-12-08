import { describe, expect, it } from 'vitest';
import { parseAnalysis } from './analysis';

describe('analysis result parser', () => {
  it('splits problem and suggestion blocks', () => {
    const sections = parseAnalysis(
      '问题：前半句过长\n建议：拆成两个短句。\n\n问题：第二段逻辑跳跃\n建议：补一句过渡。',
    );
    expect(sections).toHaveLength(2);
    expect(sections[0].title).toBe('前半句过长');
    expect(sections[0].suggestion).toContain('拆成两个短句');
    expect(sections[1].title).toContain('逻辑跳跃');
  });

  it('accepts markdown bullets and keeps detail lines', () => {
    const sections = parseAnalysis('- 问题：节奏偏快\n  建议：放慢动作描写。');
    expect(sections).toHaveLength(1);
    expect(sections[0].title).toContain('节奏偏快');
    expect(sections[0].suggestion).toContain('放慢');
  });

  it('falls back to a single section for unstructured output', () => {
    const sections = parseAnalysis('整体语言清楚，但结尾略仓促。');
    expect(sections).toHaveLength(1);
    expect(sections[0].title).toBe('文本分析');
    expect(sections[0].detail).toContain('结尾略仓促');
  });
});
