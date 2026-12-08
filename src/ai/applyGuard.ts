export type ApplyGuardResult =
  | 'ok'
  | 'other-document'
  | 'manual-source'
  | 'source-changed'
  | 'requires-confirmation';

export interface ApplyGuardSnapshot {
  documentKey: string;
  editableRange: boolean;
  sourceText: string;
  version: number;
  documentHash: string;
}

export interface ApplyGuardCurrent {
  documentKey: string;
  currentText: string;
  version: number;
  documentHash: string;
}

/**
 * Decide whether an asynchronous AI result can still be applied. A changed
 * source text is never overwritten automatically; unrelated edits require a
 * confirmation, and a different document is always rejected.
 */
export function evaluateApplyGuard(
  snapshot: ApplyGuardSnapshot,
  current: ApplyGuardCurrent,
): ApplyGuardResult {
  if (snapshot.documentKey !== current.documentKey) return 'other-document';
  if (!snapshot.editableRange) return 'manual-source';
  if (
    snapshot.sourceText.length > 0 &&
    current.currentText.trim() !== snapshot.sourceText.trim()
  ) {
    return 'source-changed';
  }
  if (snapshot.version !== current.version || snapshot.documentHash !== current.documentHash) {
    return 'requires-confirmation';
  }
  return 'ok';
}
