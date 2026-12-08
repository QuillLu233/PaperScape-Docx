import { diffText } from './diff';
import { toPlainSuggestion } from './applyText';

interface DiffViewProps {
  original: string;
  suggestion: string;
}

export function DiffView({ original, suggestion }: DiffViewProps) {
  const diff = diffText(original, toPlainSuggestion(suggestion));
  return (
    <div className="ai-diff">
      <div className="ai-diff-body">
        {diff.parts.map((part, index) => {
          if (part.type === 'equal') {
            return (
              <span className="ai-diff-equal" key={index}>
                {part.text}
              </span>
            );
          }
          if (part.type === 'delete') {
            return (
              <del className="ai-diff-delete" key={index}>
                {part.text}
              </del>
            );
          }
          return (
            <ins className="ai-diff-insert" key={index}>
              {part.text}
            </ins>
          );
        })}
      </div>
      <div className="ai-diff-legend">
        <span><i className="legend-equal" />保留</span>
        <span><i className="legend-delete" />删除</span>
        <span><i className="legend-insert" />新增</span>
        {diff.coarse ? <em>长文本使用句级对比</em> : null}
      </div>
    </div>
  );
}
