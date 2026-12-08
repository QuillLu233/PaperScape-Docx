export type DiffKind = 'equal' | 'delete' | 'insert';

export interface DiffPart {
  type: DiffKind;
  text: string;
}

export interface TextDiff {
  parts: DiffPart[];
  coarse: boolean;
}

const MAX_CELLS = 4_000_000;

function tokenize(text: string): string[] {
  return text.match(/\p{Script=Han}|[\p{L}\p{N}_]+|\s+|[^\s]/gu) ?? [];
}

function push(parts: DiffPart[], type: DiffKind, text: string) {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last && last.type === type) last.text += text;
  else parts.push({ type, text });
}

function sentenceTokens(text: string): string[] {
  return text.match(/[^。！？!?；;\n]+[。！？!?；;]?|\n+/g) ?? [text];
}

function lcsParts(left: string[], right: string[]): TextDiff {
  const rows = left.length + 1;
  const cols = right.length + 1;
  const dp = new Uint32Array(rows * cols);
  for (let i = left.length - 1; i >= 0; i -= 1) {
    const row = i * cols;
    const nextRow = (i + 1) * cols;
    for (let j = right.length - 1; j >= 0; j -= 1) {
      dp[row + j] =
        left[i] === right[j]
          ? dp[nextRow + j + 1] + 1
          : Math.max(dp[nextRow + j], dp[row + j + 1]);
    }
  }

  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      push(parts, 'equal', left[i]);
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
      push(parts, 'delete', left[i]);
      i += 1;
    } else {
      push(parts, 'insert', right[j]);
      j += 1;
    }
  }
  while (i < left.length) {
    push(parts, 'delete', left[i]);
    i += 1;
  }
  while (j < right.length) {
    push(parts, 'insert', right[j]);
    j += 1;
  }
  return { parts, coarse: false };
}

/**
 * Reliable token-level diff for normal prose. If the edit region exceeds the
 * LCS budget, fall back to a sentence-level diff rather than freezing the UI.
 */
export function diffText(original: string, next: string): TextDiff {
  if (original === next) return { parts: original ? [{ type: 'equal', text: original }] : [], coarse: false };
  const left = tokenize(original);
  const right = tokenize(next);
  if (left.length * right.length <= MAX_CELLS) {
    return lcsParts(left, right);
  }
  return { ...lcsParts(sentenceTokens(original), sentenceTokens(next)), coarse: true };
}
