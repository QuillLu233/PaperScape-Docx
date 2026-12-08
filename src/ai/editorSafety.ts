import type { Editor } from '@tiptap/core';

/**
 * Phase 4 format protection: automatic write-back is only allowed for a plain
 * text selection inside one paragraph/heading without inline marks, images or
 * nested structures. Anything more complex stays preview/copy-only so a text
 * replacement can never flatten or corrupt the document structure.
 */
export function canApplyPlainText(editor: Editor, from: number, to: number): boolean {
  if (!editor || editor.isDestroyed) return false;
  const size = editor.state.doc.content.size;
  if (from < 0 || to < from || to > size) return false;
  if (from === to) {
    const $caret = editor.state.doc.resolve(from);
    return Boolean($caret.parent.isTextblock);
  }

  const $from = editor.state.doc.resolve(from);
  const $to = editor.state.doc.resolve(to);
  if (!$from.parent.isTextblock || !$to.parent.isTextblock) return false;
  if ($from.parent !== $to.parent) return false;

  let safe = true;
  editor.state.doc.nodesBetween(from, to, (node) => {
    if (!safe) return false;
    if (!node.isText && !node.isTextblock) {
      safe = false;
      return false;
    }
    if (node.isText && node.marks.length > 0) {
      safe = false;
      return false;
    }
    return true;
  });
  return safe;
}
