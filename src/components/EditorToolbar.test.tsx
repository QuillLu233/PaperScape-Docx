import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { createEditorExtensions } from '../editor/editorConfig';
import { EditorToolbar } from './EditorToolbar';

const editors: Editor[] = [];

function createEditor(): Editor {
  const element = document.createElement('div');
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: createEditorExtensions(),
    content: '<p>字体偏好</p>',
  });
  editors.push(editor);
  return editor;
}

afterEach(() => {
  while (editors.length) editors.pop()?.destroy();
  document.body.innerHTML = '';
});

describe('EditorToolbar writing preferences', () => {
  it('reports font, size and line-height changes to the preference store', () => {
    const editor = createEditor();
    const onFontFamilyChange = vi.fn();
    const onFontSizeChange = vi.fn();
    const onLineHeightChange = vi.fn();
    const onWritingFontChange = vi.fn();
    render(
      <EditorToolbar
        editor={editor}
        onFind={() => undefined}
        onFontFamilyChange={onFontFamilyChange}
        onFontSizeChange={onFontSizeChange}
        onLineHeightChange={onLineHeightChange}
        writingFontName="SimSun"
        onWritingFontChange={onWritingFontChange}
      />,
    );

    fireEvent.change(screen.getByLabelText('字体'), {
      target: { value: 'KaiTi, STKaiti, serif' },
    });
    fireEvent.change(screen.getByLabelText('字号'), { target: { value: '24px' } });
    fireEvent.change(screen.getByLabelText('段落行距'), { target: { value: '2.1' } });
    fireEvent.change(screen.getByLabelText('写作字体'), { target: { value: 'KaiTi' } });

    expect(onFontFamilyChange).toHaveBeenCalledWith('KaiTi, STKaiti, serif');
    expect(onFontSizeChange).toHaveBeenCalledWith('24px');
    expect(onLineHeightChange).toHaveBeenCalledWith('2.1');
    expect(onWritingFontChange).toHaveBeenCalledWith('KaiTi');
  });
});
