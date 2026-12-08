import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAiEnabled } from './useAiEnabled';

describe('AI assistant switch', () => {
  it('defaults on and persists an explicit off state', () => {
    const { result } = renderHook(() => useAiEnabled());
    expect(result.current.aiEnabled).toBe(true);
    act(() => result.current.setAiEnabled(false));
    expect(result.current.aiEnabled).toBe(false);
    expect(window.localStorage.getItem('paperscape.ai.enabled')).toBe('false');
  });
});
