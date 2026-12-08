import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { AiAssistantTask } from './types';

interface AiSelectionMenuProps {
  editor: Editor | null;
  enabled: boolean;
  onAction: (task: AiAssistantTask) => void;
  onMore: () => void;
}

export function AiSelectionMenu({ editor, enabled, onAction, onMore }: AiSelectionMenuProps) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!editor || !enabled) {
      setPosition(null);
      return;
    }
    let frame = 0;
    const update = () => {
      if (editor.isDestroyed) return;
      const { from, to } = editor.state.selection;
      if (from === to) {
        setPosition(null);
        return;
      }
      try {
        const start = editor.view.coordsAtPos(from);
        const end = editor.view.coordsAtPos(to);
        if (!start || !end) {
          setPosition(null);
          return;
        }
        const width = 238;
        const left = Math.min(
          Math.max(8, (start.left + end.right) / 2 - width / 2),
          window.innerWidth - width - 8,
        );
        const above = Math.min(start.top, end.top) - 44;
        const top = above >= 8 ? above : Math.max(start.bottom, end.bottom) + 8;
        setPosition({ left, top });
      } catch {
        setPosition(null);
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    editor.on('selectionUpdate', schedule);
    editor.on('transaction', schedule);
    const scroll = editor.view.dom.closest<HTMLElement>('.editor-scroll');
    scroll?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      editor.off('selectionUpdate', schedule);
      editor.off('transaction', schedule);
      scroll?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [editor, enabled]);

  if (!position) return null;

  return (
    <div
      className="ai-selection-menu"
      style={{ left: position.left, top: position.top }}
      role="toolbar"
      aria-label="AI 选区操作"
      onMouseDown={(event) => event.preventDefault()}
    >
      <span className="ai-selection-label">AI</span>
      <button type="button" onClick={() => onAction('polish')}>
        润色
      </button>
      <button type="button" onClick={() => onAction('analysis')}>
        分析
      </button>
      <button type="button" onClick={() => onAction('continue')}>
        续写
      </button>
      <button type="button" className="ai-selection-more" onClick={onMore}>
        更多
      </button>
    </div>
  );
}
