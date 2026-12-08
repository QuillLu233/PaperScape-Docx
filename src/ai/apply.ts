import type { Editor } from '@tiptap/core';
import type {
  AiApplyMode,
  AiApplyPlan,
  AiSuggestion,
  AiSuggestionRange,
} from './types';

export function isValidRange(range: AiSuggestionRange, docSize: number): boolean {
  return (
    Number.isInteger(range.from) &&
    Number.isInteger(range.to) &&
    range.from >= 0 &&
    range.to >= range.from &&
    range.to <= docSize
  );
}

/**
 * Build a side-effect-free plan before touching the document. The UI can show
 * the target range and let the user choose replace / insert / copy.
 */
export function planApply(
  suggestion: AiSuggestion,
  mode: AiApplyMode,
  docSize: number,
): AiApplyPlan {
  const text = suggestion.text.trim();
  if (!text) throw new Error('AI 返回内容为空');
  if (!isValidRange(suggestion.range, docSize)) {
    throw new Error('原选区已失效，请重新生成');
  }

  return {
    mode,
    text,
    range: mode === 'copy' ? null : suggestion.range,
  };
}

export function applyPlan(editor: Editor, plan: AiApplyPlan): boolean {
  if (plan.mode === 'copy') return true;
  if (!editor || editor.isDestroyed || !plan.range) return false;
  const { from, to } = plan.range;
  const size = editor.state.doc.content.size;
  if (!isValidRange(plan.range, size)) return false;

  if (plan.mode === 'replace-selection') {
    return editor.chain().focus().insertContentAt({ from, to }, plan.text).run();
  }
  return editor.chain().focus().insertContentAt(to, plan.text).run();
}
