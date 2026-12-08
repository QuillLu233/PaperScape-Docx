import { describe, expect, it } from 'vitest';
import { evaluateApplyGuard } from './applyGuard';

const snapshot = {
  documentKey: 'doc-a',
  editableRange: true,
  sourceText: '原文',
  version: 2,
  documentHash: 'abc',
};

describe('AI apply guard', () => {
  it('accepts an unchanged target', () => {
    expect(
      evaluateApplyGuard(snapshot, {
        documentKey: 'doc-a',
        currentText: '原文',
        version: 2,
        documentHash: 'abc',
      }),
    ).toBe('ok');
  });

  it('rejects another document and manual text', () => {
    expect(
      evaluateApplyGuard(snapshot, {
        documentKey: 'doc-b',
        currentText: '原文',
        version: 3,
        documentHash: 'def',
      }),
    ).toBe('other-document');
    expect(
      evaluateApplyGuard(
        { ...snapshot, editableRange: false },
        {
          documentKey: 'doc-a',
          currentText: '原文',
          version: 2,
          documentHash: 'abc',
        },
      ),
    ).toBe('manual-source');
  });

  it('rejects changed source text and confirms unrelated edits', () => {
    expect(
      evaluateApplyGuard(snapshot, {
        documentKey: 'doc-a',
        currentText: '改过的原文',
        version: 3,
        documentHash: 'def',
      }),
    ).toBe('source-changed');
    expect(
      evaluateApplyGuard(snapshot, {
        documentKey: 'doc-a',
        currentText: '原文',
        version: 3,
        documentHash: 'def',
      }),
    ).toBe('requires-confirmation');
  });
});
