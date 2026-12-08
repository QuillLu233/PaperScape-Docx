import type { Editor } from '@tiptap/core';
import type { AiDocumentContext } from './types';

export interface DocumentContextInput {
  title: string;
  selection: string;
  before: string;
  after: string;
  paragraph: string;
}

const DEFAULT_CONTEXT_LIMIT = 4000;

export function trimContext(text: string, limit = DEFAULT_CONTEXT_LIMIT): string {
  const value = text.trim();
  if (value.length <= limit) return value;
  return `…${value.slice(-limit)}`;
}

export function trimFollowingContext(text: string, limit = DEFAULT_CONTEXT_LIMIT): string {
  const value = text.trim();
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}…`;
}

export function createDocumentContext(
  input: DocumentContextInput,
  limit = DEFAULT_CONTEXT_LIMIT,
): AiDocumentContext {
  const selection = input.selection.trim();
  return {
    title: input.title.trim() || '未命名文稿',
    selection,
    before: trimContext(input.before, limit),
    after: trimFollowingContext(input.after, limit),
    paragraph: input.paragraph.trim(),
    characterCount: selection.length,
    hasSelection: selection.length > 0,
  };
}

export function readDocumentContext(
  editor: Editor | null,
  title: string,
  limit = DEFAULT_CONTEXT_LIMIT,
): AiDocumentContext | null {
  if (!editor || editor.isDestroyed) return null;
  const { state } = editor;
  const { from, to } = state.selection;
  const docSize = state.doc.content.size;
  const $from = state.doc.resolve(from);

  return createDocumentContext(
    {
      title,
      selection: state.doc.textBetween(from, to, '\n', '\n'),
      before: state.doc.textBetween(Math.max(0, from - limit * 2), from, '\n', '\n'),
      after: state.doc.textBetween(to, Math.min(docSize, to + limit * 2), '\n', '\n'),
      paragraph: $from.parent.textContent,
    },
    limit,
  );
}
