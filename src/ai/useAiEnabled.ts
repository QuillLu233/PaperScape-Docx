import { useCallback, useEffect, useState } from 'react';

const AI_ENABLED_KEY = 'paperscape.ai.enabled';

function readAiEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const stored = window.localStorage.getItem(AI_ENABLED_KEY);
  return stored === null ? true : stored === 'true';
}

export function useAiEnabled() {
  const [aiEnabled, setAiEnabledState] = useState(readAiEnabled);

  useEffect(() => {
    window.localStorage.setItem(AI_ENABLED_KEY, String(aiEnabled));
  }, [aiEnabled]);

  const setAiEnabled = useCallback((value: boolean) => {
    setAiEnabledState(value);
  }, []);

  return { aiEnabled, setAiEnabled };
}
