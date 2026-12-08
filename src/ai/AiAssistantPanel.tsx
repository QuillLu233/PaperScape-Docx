import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Icon } from '../components/Icon';
import {
  cancelAiChat,
  listAiConnections,
  listenAiStream,
  startAiChat,
} from './api';
import { parseAnalysis } from './analysis';
import { applyPlan, planApply } from './apply';
import { evaluateApplyGuard } from './applyGuard';
import { canApplyPlainText } from './editorSafety';
import { toPlainSuggestion } from './applyText';
import { createDocumentContext, readDocumentContext } from './documentContext';
import { DiffView } from './DiffView';
import { MarkdownView } from './MarkdownView';
import { AI_MODEL_DATALIST_ID, ModelSuggestionsDatalist } from './ModelSuggestions';
import { BUILTIN_PROMPTS, buildPrompt, promptDefinition } from './promptEngine';
import {
  createPromptPreset,
  loadPromptInstructions,
  loadPromptPresets,
  savePromptInstructions,
  savePromptPresets,
} from './promptPresets';
import { loadAiPreferences, saveAiPreferences } from './preferences';
import type {
  AiAssistantTask,
  AiConnection,
  AiMessage,
  AiStreamEvent,
  AiUsage,
  AiWritingPreferences,
} from './types';

type PanelTask = AiAssistantTask;
type ContextSource = 'selection' | 'manual';

interface AiTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  task?: PanelTask;
  error?: boolean;
  snapshot?: RequestSnapshot;
  resolved?: 'accepted' | 'kept' | 'discarded';
}

interface RequestSnapshot {
  messages: AiMessage[];
  connectionId: string;
  model: string;
  task: PanelTask;
  documentKey: string;
  from: number;
  to: number;
  sourceText: string;
  version: number;
  documentHash: string;
  editableRange: boolean;
  plainSafe: boolean;
}

const TASKS: Array<{ id: PanelTask; label: string; hint: string }> = [
  { id: 'polish', label: '智能润色', hint: '改善表达，保留原意' },
  { id: 'proofread', label: '纠错校对', hint: '修正错字与语病' },
  { id: 'rewrite', label: '自定义改写', hint: '按附加要求改写' },
  { id: 'expand', label: '文本扩写', hint: '补充动作与细节' },
  { id: 'summarize', label: '文本精简', hint: '压缩冗余表达' },
  { id: 'analysis', label: '文本分析', hint: '结构、逻辑与节奏' },
  { id: 'continue', label: '智能续写', hint: '延续当前文本' },
  { id: 'chat', label: '自由对话', hint: '围绕文稿提问' },
];

const TASK_LABELS: Record<PanelTask, string> = {
  polish: '智能润色',
  proofread: '纠错校对',
  rewrite: '自定义改写',
  expand: '文本扩写',
  summarize: '文本精简',
  analysis: '文本分析',
  continue: '智能续写',
  chat: '自由对话',
};

const PANEL_WIDTH_KEY = 'paperscape.ai.panelWidth.v2';
const CONNECTION_KEY = 'paperscape.ai.panelConnection';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ai-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function readPanelWidth(): number {
  if (typeof window === 'undefined') return 360;
  const raw = window.localStorage.getItem(PANEL_WIDTH_KEY);
  if (!raw) return 360;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(560, Math.max(320, value)) : 360;
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

interface AiAssistantPanelProps {
  editor: Editor | null;
  documentKey: string;
  documentTitle: string;
  initialTask?: PanelTask | null;
  onClose: () => void;
}

export function AiAssistantPanel({
  editor,
  documentKey,
  documentTitle,
  initialTask = null,
  onClose,
}: AiAssistantPanelProps) {
  const [connections, setConnections] = useState<AiConnection[]>([]);
  const [connectionId, setConnectionId] = useState('');
  const [model, setModel] = useState('');
  const [loading, setLoading] = useState(true);
  const [task, setTask] = useState<PanelTask>('polish');
  const [source, setSource] = useState<ContextSource>('selection');
  const [manualText, setManualText] = useState('');
  const initialPreferences = loadAiPreferences();
  const [attachContext, setAttachContext] = useState(
    initialPreferences.defaultContext !== 'selection',
  );
  const [contextRange, setContextRange] = useState<'paragraph' | 'window'>(
    initialPreferences.defaultContext === 'paragraph' ? 'paragraph' : 'window',
  );
  const [preferences, setPreferences] = useState<AiWritingPreferences>(initialPreferences);
  const [promptExtra, setPromptExtra] = useState(loadPromptInstructions);
  const [promptPresets, setPromptPresets] = useState(loadPromptPresets);
  const [presetName, setPresetName] = useState('');
  const [turns, setTurns] = useState<AiTurn[]>([]);
  const [message, setMessage] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [width, setWidth] = useState(readPanelWidth);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [editorRevision, setEditorRevision] = useState(0);
  const requestRef = useRef('');
  const lastRequestRef = useRef<RequestSnapshot | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId) ?? connections[0],
    [connectionId, connections],
  );

  useEffect(() => {
    if (initialTask) setTask(initialTask);
  }, [initialTask]);

  useEffect(() => {
    setEditorRevision(0);
    if (!editor) return;
    const bump = () => setEditorRevision((current) => current + 1);
    editor.on('update', bump);
    return () => {
      editor.off('update', bump);
    };
  }, [editor]);

  useEffect(() => {
    let active = true;
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      setLoading(false);
      return;
    }
    void listAiConnections()
      .then((items) => {
        if (!active) return;
        setConnections(items);
        const stored = window.localStorage.getItem(CONNECTION_KEY);
        const preferred =
          items.find((item) => item.id === stored) ??
          items.find((item) => item.isDefault) ??
          items[0];
        setConnectionId(preferred?.id ?? '');
        setModel(preferred?.model ?? '');
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : '读取 AI 连接失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedConnection) return;
    setConnectionId(selectedConnection.id);
    setModel(selectedConnection.model);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CONNECTION_KEY, selectedConnection.id);
    }
  }, [selectedConnection]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PANEL_WIDTH_KEY, String(width));
  }, [width]);

  useEffect(() => {
    if (!editor) return;
    const update = () => setSelectionVersion((current) => current + 1);
    editor.on('selectionUpdate', update);
    return () => {
      editor.off('selectionUpdate', update);
    };
  }, [editor]);

  useEffect(() => {
    if (!streaming) return;
    let timer: number | undefined;
    const frame = () => {
      const element = scrollRef.current;
      if (element) element.scrollTop = element.scrollHeight;
      timer = window.setTimeout(frame, 80);
    };
    frame();
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [streaming, turns]);

  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void listenAiStream((event: AiStreamEvent) => {
      if (event.requestId !== requestRef.current) return;
      if (event.type === 'delta') {
        setTurns((current) =>
          current.map((turn) =>
            turn.id === event.requestId
              ? { ...turn, content: turn.content + event.delta }
              : turn,
          ),
        );
        return;
      }
      if (event.type === 'usage') {
        setUsage(event.usage);
        return;
      }
      if (event.type === 'error') {
        setError(event.message);
        setStatus('');
        setStreaming(false);
        setTurns((current) =>
          current.map((turn) =>
            turn.id === event.requestId ? { ...turn, error: true } : turn,
          ),
        );
        requestRef.current = '';
        return;
      }
      setStreaming(false);
      setStatus(event.finishReason === 'cancelled' ? '已停止' : '已完成');
      requestRef.current = '';
    }).then((off) => {
      if (active) unlisten = off;
      else off();
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (requestRef.current) void cancelAiChat(requestRef.current);
    };
  }, []);

  const updatePreferences = useCallback((patch: Partial<AiWritingPreferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...patch };
      saveAiPreferences(next);
      return next;
    });
  }, []);

  const updatePromptExtra = useCallback(
    (value: string) => {
      setPromptExtra((current) => {
        const next = { ...current, [task]: value };
        savePromptInstructions(next);
        return next;
      });
    },
    [task],
  );

  const applyPreset = (instruction: string) => {
    updatePromptExtra(instruction);
    setStatus('已应用提示词预设');
  };

  const savePreset = () => {
    const instruction = (promptExtra[task] ?? '').trim();
    if (!instruction) {
      setError('请先填写附加指令，再保存为预设');
      return;
    }
    const next = [createPromptPreset(presetName, task, instruction), ...promptPresets];
    setPromptPresets(next);
    savePromptPresets(next);
    setPresetName('');
    setStatus('提示词预设已保存');
  };

  const deletePreset = (id: string) => {
    const next = promptPresets.filter((preset) => preset.id !== id);
    setPromptPresets(next);
    savePromptPresets(next);
  };

  const restorePromptDefault = () => {
    updatePromptExtra('');
    setStatus('已恢复默认任务模板');
  };

  const context = useMemo(() => {
    const raw = editor ? readDocumentContext(editor, documentTitle, 4000) : null;
    const selection = source === 'manual' ? manualText.trim() : raw?.selection ?? '';
    const before = attachContext
      ? contextRange === 'paragraph'
        ? raw?.paragraph ?? ''
        : raw?.before ?? ''
      : '';
    const after = attachContext && contextRange === 'window' ? raw?.after ?? '' : '';
    return createDocumentContext(
      {
        title: documentTitle,
        selection,
        before,
        after,
        paragraph: raw?.paragraph ?? '',
      },
      4000,
    );
  }, [attachContext, contextRange, documentTitle, editor, manualText, selectionVersion, source]);

  const scopeLabel = useMemo(() => {
    const pieces: string[] = [];
    pieces.push(
      source === 'manual'
        ? `手动输入 ${context.selection.length} 字`
        : context.hasSelection
          ? `选中 ${context.selection.length} 字`
          : '未选中文字',
    );
    if (attachContext) {
      pieces.push(
        contextRange === 'paragraph'
          ? `当前段落 ${context.paragraph.length} 字`
          : `前文 ${context.before.length} 字 · 后文 ${context.after.length} 字`,
      );
    }
    return pieces.join(' · ');
  }, [attachContext, context, contextRange, source]);

  const contextLength =
    context.selection.length + context.before.length + context.after.length;

  const resetConversation = () => {
    if (streaming) void cancelAiChat(requestRef.current);
    requestRef.current = '';
    lastRequestRef.current = null;
    setTurns([]);
    setStatus('');
    setError('');
  };

  const startRequest = useCallback(
    async (
      snapshot: RequestSnapshot,
      displayTask: PanelTask,
      userLabel: string,
      addUserTurn = true,
    ) => {
      const requestId = createId();
      requestRef.current = requestId;
      setStreaming(true);
      setError('');
      setUsage(null);
      setStatus('生成中…');
      setTurns((current) => [
        ...current,
        ...(addUserTurn
          ? [
              {
                id: `user-${requestId}`,
                role: 'user' as const,
                content: userLabel,
                task: displayTask,
              },
            ]
          : []),
        { id: requestId, role: 'assistant', content: '', task: displayTask, snapshot },
      ]);
      try {
        await startAiChat({
          requestId,
          connectionId: snapshot.connectionId,
          model: snapshot.model,
          messages: snapshot.messages,
          maxTokens: selectedConnection?.maxOutputTokens ?? 1024,
          timeoutSecs: 120,
        });
      } catch (sendError) {
        requestRef.current = '';
        setStreaming(false);
        setStatus('');
        setError(sendError instanceof Error ? sendError.message : '发送失败');
      }
    },
    [selectedConnection],
  );

  const send = async () => {
    setError('');
    if (!selectedConnection) {
      setError('请先在设置 → AI 与模型中添加连接');
      return;
    }
    const promptMessage = message.trim();
    if (task === 'chat' && !promptMessage) {
      setError('自由对话需要输入一条消息');
      return;
    }
    if (task !== 'chat' && task !== 'continue' && !context.hasSelection) {
      setError('请先选中文字，或切换为手动输入');
      return;
    }
    if (
      contextLength > 6000 &&
      !window.confirm(
        `本次将发送约 ${contextLength} 字上下文，可能产生更高费用并增加等待时间。继续发送吗？`,
      )
    ) {
      return;
    }
    let messages: AiMessage[];
    try {
      const prompt = buildPrompt(task, {
        document: context,
        preferences,
        instruction: [promptExtra[task] ?? '', promptMessage].filter(Boolean).join('\n') || undefined,
      });
      const system = prompt[0];
      const currentUser = prompt[1];
      if (task === 'chat') {
        const previous = turns
          .filter((turn) => !turn.error)
          .map((turn) => ({ role: turn.role, content: turn.content }));
        messages = [system, ...previous, currentUser];
      } else {
        messages = prompt;
      }
    } catch (promptError) {
      setError(promptError instanceof Error ? promptError.message : '无法构建提示词');
      return;
    }
    const selection = editor?.state.selection;
    const from = selection?.from ?? 0;
    const to = selection?.to ?? from;
    const snapshot: RequestSnapshot = {
      messages,
      connectionId: selectedConnection.id,
      model: model.trim() || selectedConnection.model,
      task,
      documentKey,
      from,
      to,
      sourceText: context.selection,
      version: editorRevision,
      documentHash: editor ? hashText(editor.state.doc.textContent) : '',
      editableRange:
        Boolean(editor) && (source === 'selection' ? from < to || task === 'continue' : false),
      plainSafe: editor ? canApplyPlainText(editor, from, to) : false,
    };
    lastRequestRef.current = snapshot;
    await startRequest(
      snapshot,
      task,
      task === 'chat' ? promptMessage : TASK_LABELS[task],
    );
    setMessage('');
  };

  const regenerate = async () => {
    const snapshot = lastRequestRef.current;
    if (!snapshot || streaming) return;
    setTurns((current) => {
      const next = [...current];
      for (let index = next.length - 1; index >= 0; index -= 1) {
        if (next[index].role === 'assistant') {
          next.splice(index, 1);
          break;
        }
      }
      return next;
    });
    await startRequest(snapshot, task, TASK_LABELS[task], false);
  };

  const stop = async () => {
    const id = requestRef.current;
    if (!id) return;
    setStatus('正在停止…');
    try {
      await cancelAiChat(id);
      setStreaming(false);
    } catch (stopError) {
      setError(stopError instanceof Error ? stopError.message : '停止失败');
    }
  };

  const copy = async (turn: AiTurn) => {
    try {
      await copyText(turn.content);
      setCopiedId(turn.id);
      window.setTimeout(() => setCopiedId(''), 1600);
    } catch {
      setError('复制失败');
    }
  };

  const applyTurn = async (turn: AiTurn, mode: 'replace-selection' | 'insert-after') => {
    const snapshot = turn.snapshot;
    if (!snapshot) return;
    if (!editor || editor.isDestroyed) {
      setError('当前没有可用的编辑器，结果已保留，可复制后手动使用');
      return;
    }
    const currentText = editor.state.doc.textBetween(
      snapshot.from,
      snapshot.to,
      '\n',
      '\n',
    );
    const guard = evaluateApplyGuard(snapshot, {
      documentKey,
      currentText,
      version: editorRevision,
      documentHash: hashText(editor.state.doc.textContent),
    });
    if (guard === 'other-document') {
      setError('这段结果绑定的是另一份文稿。请切回原文稿后再应用，或复制结果。');
      return;
    }
    if (guard === 'manual-source') {
      setError('这段结果来自手动输入，没有可替换的原文位置；请复制结果。');
      return;
    }
    if (!snapshot.plainSafe) {
      setError('选区跨段落、包含图片/表格或带有行内格式，已保护文稿结构；请复制结果。');
      return;
    }
    if (guard === 'source-changed') {
      setError('原文位置的内容已经改变，无法安全替换。请复制结果后手动调整。');
      return;
    }
    if (guard === 'requires-confirmation') {
      const confirmed = window.confirm(
        `原文在生成后发生过修改。仍要按原选区应用「${TASK_LABELS[turn.task ?? 'polish']}」结果吗？`,
      );
      if (!confirmed) return;
    }
    try {
      const plan = planApply(
        {
          requestId: turn.id,
          text: toPlainSuggestion(turn.content),
          range: { from: snapshot.from, to: snapshot.to },
        },
        mode,
        editor.state.doc.content.size,
      );
      if (!applyPlan(editor, plan)) throw new Error('编辑器拒绝了这次修改');
      setTurns((current) =>
        current.map((item) => (item.id === turn.id ? { ...item, resolved: 'accepted' } : item)),
      );
      setStatus('已应用到编辑器，可撤销');
      setError('');
    } catch (applyError) {
      setError(applyError instanceof Error ? applyError.message : '应用修改失败');
    }
  };

  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    const move = (moveEvent: PointerEvent) => {
      setWidth(Math.min(560, Math.max(320, startWidth + (startX - moveEvent.clientX))));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const togglePreference = <K extends keyof AiWritingPreferences>(
    key: K,
    value: AiWritingPreferences[K],
  ) => updatePreferences({ [key]: value } as Partial<AiWritingPreferences>);

  return (
    <aside className="ai-assistant-panel" style={{ width }} aria-label="AI 助手">
      <div
        className="ai-panel-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="调整 AI 面板宽度"
        onPointerDown={resize}
      />
      <header className="ai-panel-head">
        <div>
          <p className="panel-kicker">AI WRITING ASSISTANT</p>
          <h2>AI 助手</h2>
        </div>
        <button type="button" className="icon-button" aria-label="关闭 AI 助手" onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </header>

      <div className="ai-panel-scroll" ref={scrollRef}>
        <section className="ai-panel-section ai-panel-connection">
          <label className="ai-panel-field">
            <span>连接</span>
            <select
              value={selectedConnection?.id ?? ''}
              onChange={(event) => {
                const next = connections.find((item) => item.id === event.target.value);
                setConnectionId(event.target.value);
                if (next) setModel(next.model);
              }}
              disabled={loading || streaming || connections.length === 0}
            >
              {connections.length === 0 ? <option value="">未配置连接</option> : null}
              {connections.map((connection) => (
                <option key={connection.id} value={connection.id}>
                  {connection.name}
                </option>
              ))}
            </select>
          </label>
          <label className="ai-panel-field">
            <span>模型</span>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="deepseek-chat / gpt-4o-mini"
              list={AI_MODEL_DATALIST_ID}
              disabled={streaming || !selectedConnection}
              spellCheck={false}
            />
          </label>
          <ModelSuggestionsDatalist />
          <p className="ai-panel-status">
            {selectedConnection
              ? `${selectedConnection.isDefault ? '默认连接 · ' : ''}${selectedConnection.hasKey ? '密钥已保存' : '缺少密钥'}`
              : '未配置连接'}
          </p>
          <p className="ai-panel-meta">
            {selectedConnection
              ? `${selectedConnection.baseUrl} · 最多 ${selectedConnection.maxOutputTokens} tokens`
              : '请先在设置 → AI 与模型中添加连接'}
          </p>
        </section>

        <details className="ai-panel-section ai-preferences">
          <summary>写作偏好</summary>
          <div className="ai-preference-grid">
            <label className="ai-panel-field">
              <span>修改强度</span>
              <select
                value={preferences.intensity}
                onChange={(event) =>
                  togglePreference(
                    'intensity',
                    event.target.value as AiWritingPreferences['intensity'],
                  )
                }
              >
                <option value="light">轻度</option>
                <option value="balanced">平衡</option>
                <option value="strong">较强</option>
              </select>
            </label>
            <label className="ai-panel-field">
              <span>写作风格</span>
              <select
                value={preferences.style}
                onChange={(event) =>
                  togglePreference('style', event.target.value as AiWritingPreferences['style'])
                }
              >
                <option value="preserve">贴近原文</option>
                <option value="concise">简洁</option>
                <option value="literary">文学</option>
                <option value="plain">平实</option>
              </select>
            </label>
            <label className="ai-panel-field">
              <span>默认上下文</span>
              <select
                value={preferences.defaultContext}
                onChange={(event) => {
                  const value = event.target.value as AiWritingPreferences['defaultContext'];
                  togglePreference('defaultContext', value);
                  setAttachContext(value !== 'selection');
                  if (value === 'paragraph') setContextRange('paragraph');
                  else setContextRange('window');
                }}
              >
                <option value="selection">仅选中文字</option>
                <option value="paragraph">当前段落</option>
                <option value="window">前后文</option>
              </select>
            </label>
          </div>
          <label className="ai-panel-field">
            <span>自定义写作要求</span>
            <textarea
              rows={2}
              value={preferences.customRequirement}
              onChange={(event) => togglePreference('customRequirement', event.target.value)}
              placeholder="例如：克制、少形容词、保留第一人称"
            />
          </label>
        </details>

        <details className="ai-panel-section ai-prompt-manager">
          <summary>提示词管理</summary>
          <div className="ai-prompt-current">
            <div>
              <strong>{promptDefinition(task).label}</strong>
              <span>模板 v{promptDefinition(task).version}</span>
            </div>
            <p>{promptDefinition(task).description}</p>
          </div>
          <p className="ai-template-default">
            默认模板：{promptDefinition(task).instruction || '自由输入，无固定任务模板'}
          </p>
          <label className="ai-panel-field">
            <span>附加指令（只用于当前任务）</span>
            <textarea
              rows={2}
              value={promptExtra[task] ?? ''}
              onChange={(event) => updatePromptExtra(event.target.value)}
              placeholder="例如：保留第一人称，少用形容词"
              disabled={streaming}
            />
          </label>
          <div className="ai-prompt-actions">
            <button type="button" className="text-button" onClick={restorePromptDefault}>
              恢复默认模板
            </button>
            <span>{promptPresets.filter((preset) => preset.action === task).length} 个预设</span>
          </div>
          <div className="ai-preset-row">
            <input
              value={presetName}
              onChange={(event) => setPresetName(event.target.value)}
              placeholder="预设名称"
              disabled={streaming}
            />
            <button type="button" className="secondary-button" onClick={savePreset}>
              保存为预设
            </button>
          </div>
          <div className="ai-preset-list">
            {promptPresets
              .filter((preset) => preset.action === task)
              .map((preset) => (
                <div className="ai-preset" key={preset.id}>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => applyPreset(preset.instruction)}
                    title={preset.instruction}
                  >
                    {preset.name}
                  </button>
                  <button
                    type="button"
                    className="text-button is-danger"
                    aria-label={`删除预设 ${preset.name}`}
                    onClick={() => deletePreset(preset.id)}
                  >
                    删除
                  </button>
                </div>
              ))}
          </div>
          <details className="ai-template-list">
            <summary>查看全部功能模板</summary>
            {BUILTIN_PROMPTS.map((prompt) => (
              <div className="ai-template-row" key={prompt.action}>
                <strong>{prompt.label}</strong>
                <span>v{prompt.version}</span>
                <p>{prompt.description}</p>
              </div>
            ))}
          </details>
        </details>

        <section className="ai-panel-section">
          <div className="ai-section-label">功能</div>
          <div className="ai-task-grid">
            {TASKS.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`ai-task${task === item.id ? ' is-active' : ''}`}
                aria-pressed={task === item.id}
                onClick={() => setTask(item.id)}
                disabled={streaming}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="ai-panel-section">
          <div className="ai-section-label">上下文范围</div>
          <div className="ai-source-row">
            <select
              aria-label="输入来源"
              value={source}
              onChange={(event) => setSource(event.target.value as ContextSource)}
              disabled={streaming}
            >
              <option value="selection">当前选中文字</option>
              <option value="manual">手动输入</option>
            </select>
            <label className="ai-check">
              <input
                type="checkbox"
                checked={attachContext}
                onChange={(event) => setAttachContext(event.target.checked)}
                disabled={streaming}
              />
              附带文稿上下文
            </label>
            {attachContext ? (
              <select
                aria-label="上下文范围"
                value={contextRange}
                onChange={(event) => setContextRange(event.target.value as 'paragraph' | 'window')}
                disabled={streaming}
              >
                <option value="paragraph">当前段落</option>
                <option value="window">前后文</option>
              </select>
            ) : null}
          </div>
          {source === 'manual' ? (
            <textarea
              className="ai-manual-input"
              rows={4}
              value={manualText}
              onChange={(event) => setManualText(event.target.value)}
              placeholder="粘贴或输入要处理/分析的文本…"
              disabled={streaming}
            />
          ) : null}
          <div className="ai-scope" aria-live="polite">
            <span>本次发送</span>
            <strong>{scopeLabel}</strong>
          </div>
          {contextLength > 6000 ? (
            <div className="ai-long-context">
              长上下文：约 {contextLength} 字，发送前会再次确认。
            </div>
          ) : null}
        </section>

        <section className="ai-conversation" aria-live="polite">
          {turns.length === 0 ? (
            <div className="ai-conversation-empty">
              <span>选择功能，放入一段文字，然后开始。</span>
              <span>请求只会在你点击生成时发送。</span>
            </div>
          ) : null}
          {turns.map((turn) => {
            if (turn.role === 'user') {
              return (
                <div className="ai-turn ai-turn-user" key={turn.id}>
                  <span className="ai-turn-role">{turn.task ? TASK_LABELS[turn.task] : '你'}</span>
                  <p>{turn.content}</p>
                </div>
              );
            }
            const analysis =
              turn.task === 'analysis' && !streaming && turn.content.trim()
                ? parseAnalysis(turn.content)
                : null;
            const snapshot = turn.snapshot;
            const otherDocument = Boolean(snapshot && snapshot.documentKey !== documentKey);
            return (
              <div className={`ai-turn ai-turn-assistant${turn.error ? ' is-error' : ''}`} key={turn.id}>
                <div className="ai-turn-head">
                  <span className="ai-turn-role">AI</span>
                  <div className="ai-turn-actions">
                    {turn.content ? (
                      <button type="button" className="text-button" onClick={() => void copy(turn)}>
                        {copiedId === turn.id ? '已复制' : '复制'}
                      </button>
                    ) : null}
                    {!streaming && turn.error ? (
                      <button type="button" className="text-button" onClick={() => void regenerate()}>
                        重试
                      </button>
                    ) : null}
                    {!streaming && !turn.resolved && turn.content && turn.id === turns[turns.length - 1]?.id ? (
                      <>
                        <button type="button" className="text-button" onClick={() => void regenerate()}>
                          重新生成
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            setTask('chat');
                            setStatus('可以继续提问');
                            messageRef.current?.focus();
                          }}
                        >
                          继续提问
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
                {otherDocument ? (
                  <div className="ai-result-warning">
                    这段结果来自另一份文稿。切回原文稿后可应用，或直接复制。
                  </div>
                ) : null}
                {turn.content ? (
                  analysis ? (
                    <div className="ai-analysis">
                      {analysis.map((section, index) => (
                        <div className="ai-analysis-item" key={`${turn.id}-${index}`}>
                          <strong>{section.title}</strong>
                          {section.detail ? <p>{section.detail}</p> : null}
                          {section.suggestion ? (
                            <div className="ai-analysis-suggestion">
                              <span>建议</span>
                              <p>{section.suggestion}</p>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : turn.snapshot?.sourceText &&
                    (turn.task === 'polish' ||
                      turn.task === 'proofread' ||
                      turn.task === 'rewrite' ||
                      turn.task === 'expand' ||
                      turn.task === 'summarize') ? (
                    <div className="ai-diff-card">
                      <span>修改对比</span>
                      <DiffView original={turn.snapshot.sourceText} suggestion={turn.content} />
                    </div>
                  ) : (
                    <MarkdownView text={turn.content} />
                  )
                ) : (
                  <div className="ai-typing">正在生成<span>…</span></div>
                )}
                {!streaming && turn.content && !turn.resolved && snapshot ? (
                  <div className="ai-result-actions">
                    {turn.task === 'polish' && snapshot.editableRange && snapshot.plainSafe ? (
                      <>
                        <button
                          type="button"
                          className="primary-button"
                          disabled={otherDocument}
                          onClick={() => void applyTurn(turn, 'replace-selection')}
                        >
                          接受修改
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            setTurns((current) =>
                              current.map((item) =>
                                item.id === turn.id ? { ...item, resolved: 'kept' } : item,
                              ),
                            )
                          }
                        >
                          保留原文
                        </button>
                      </>
                    ) : null}
                    {turn.task === 'continue' ? (
                      <>
                        <button
                          type="button"
                          className="primary-button"
                          disabled={otherDocument}
                          onClick={() => void applyTurn(turn, 'insert-after')}
                        >
                          插入到光标位置
                        </button>
                        <button type="button" className="secondary-button" onClick={() => void copy(turn)}>
                          复制
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            setTurns((current) =>
                              current.map((item) =>
                                item.id === turn.id ? { ...item, resolved: 'discarded' } : item,
                              ),
                            )
                          }
                        >
                          放弃
                        </button>
                      </>
                    ) : null}
                    {turn.task === 'polish' && (!snapshot.editableRange || !snapshot.plainSafe) ? (
                      <span className="ai-result-note">手动输入、跨段或带格式的选区只支持复制。</span>
                    ) : null}
                  </div>
                ) : null}
                {turn.resolved ? (
                  <div className="ai-result-resolved">
                    {turn.resolved === 'accepted'
                      ? '已应用到编辑器'
                      : turn.resolved === 'kept'
                        ? '已保留原文'
                        : '已放弃这条结果'}
                  </div>
                ) : null}
              </div>
            );
          })}
          {error ? (
            <div className="ai-panel-error" role="alert">
              {error}
            </div>
          ) : null}
        </section>
      </div>

      <footer className="ai-composer">
        <textarea
          ref={messageRef}
          rows={3}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={task === 'chat' ? '输入问题，或围绕选中的文字提问…' : '补充要求（可选）'}
          disabled={streaming}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void send();
            }
          }}
        />
        <div className="ai-composer-actions">
          <span className="ai-composer-hint">
            {status || `${TASK_LABELS[task]} · Ctrl+Enter`}
            {usage?.totalTokens ? ` · ${usage.totalTokens} tokens` : ''}
          </span>
          {turns.length > 0 && !streaming ? (
            <button type="button" className="text-button" onClick={resetConversation}>
              清空
            </button>
          ) : null}
          {streaming ? (
            <button type="button" className="secondary-button" onClick={() => void stop()}>
              停止
            </button>
          ) : (
            <button
              type="button"
              className="primary-button"
              onClick={() => void send()}
              disabled={loading || !selectedConnection}
            >
              生成
            </button>
          )}
        </div>
      </footer>
    </aside>
  );
}
