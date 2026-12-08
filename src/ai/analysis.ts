export interface AnalysisSection {
  title: string;
  detail: string;
  suggestion: string;
}

/**
 * The analysis prompt asks for repeated "问题：… / 建议：…" blocks. This parser
 * is deliberately tolerant of Markdown bullets and blank lines so a provider
 * that wraps the answer in a list still renders correctly.
 */
export function parseAnalysis(text: string): AnalysisSection[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const sections: AnalysisSection[] = [];
  let current: AnalysisSection | null = null;
  let mode: 'detail' | 'suggestion' = 'detail';

  const push = () => {
    if (!current) return;
    current.title = current.title.trim();
    current.detail = current.detail.trim();
    current.suggestion = current.suggestion.trim();
    sections.push(current);
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const issue = line.match(/^(?:[-*]\s*)?(?:问题|Issue)\s*[一二三四五六七八九十\d]*\s*[：:]\s*(.*)$/i);
    if (issue) {
      push();
      current = { title: issue[1] || '问题', detail: '', suggestion: '' };
      mode = 'detail';
      continue;
    }
    if (!current) {
      current = { title: '文本分析', detail: '', suggestion: '' };
    }
    const suggestion = line.match(/^(?:[-*]\s*)?(?:建议|修改建议|Suggestion)\s*[：:]\s*(.*)$/i);
    if (suggestion) {
      current.suggestion = suggestion[1];
      mode = 'suggestion';
      continue;
    }
    if (line.match(/^(?:[-*]\s*)?(?:原因|分析|问题说明)\s*[：:]/)) {
      current.detail += `${line.replace(/^[^：:]*[：:]\s*/, '')}\n`;
      mode = 'detail';
      continue;
    }
    if (mode === 'suggestion') current.suggestion += `${current.suggestion ? '\n' : ''}${line}`;
    else current.detail += `${current.detail ? '\n' : ''}${line}`;
  }
  push();

  return sections.length > 0
    ? sections
    : [{ title: '文本分析', detail: text.trim(), suggestion: '' }];
}
