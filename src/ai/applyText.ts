/**
 * The editor receives plain prose, even when the provider decorates the answer
 * with Markdown headings, bold markers or list bullets. Preview stays Markdown;
 * application uses this conservative plain-text conversion.
 */
export function toPlainSuggestion(markdown: string): string {
  return markdown
    .replace(/\r\n/g, '\n')
    .replace(/```[^\n]*\n?/g, '')
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*#{1,6}\s*/, '')
        .replace(/^\s*[-*+]\s+/, '')
        .replace(/^\s*\d+[.)]\s+/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'),
    )
    .join('\n')
    .replace(/^\s*(润色结果|续写结果|修改建议|建议版本|AI\s*建议)\s*[：:]?\s*\n+/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
