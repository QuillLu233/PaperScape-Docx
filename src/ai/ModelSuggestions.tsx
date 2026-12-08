import { MODEL_SUGGESTIONS } from './modelPresets';

export const AI_MODEL_DATALIST_ID = 'ai-model-suggestions';

export function ModelSuggestionsDatalist() {
  return (
    <datalist id={AI_MODEL_DATALIST_ID}>
      {MODEL_SUGGESTIONS.map((model) => (
        <option key={model.id} value={model.id}>
          {model.provider} · {model.label}
        </option>
      ))}
    </datalist>
  );
}
