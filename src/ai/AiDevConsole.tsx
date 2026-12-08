import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelAiChat, listenAiStream, startAiChat } from './api';
import { isTauriRuntime } from '../project/api';
import type { AiConnection, AiStreamEvent } from './types';

interface AiDevConsoleProps {
  connections: AiConnection[];
}

function requestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ai-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function AiDevConsole({ connections }: AiDevConsoleProps) {
  const [connectionId, setConnectionId] = useState('');
  const [message, setMessage] = useState('用一句话介绍一下你自己。');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [streaming, setStreaming] = useState(false);
  const activeRequestRef = useRef('');
  const unlistenRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const preferred = connections.find((connection) => connection.isDefault) ?? connections[0];
    setConnectionId((current) =>
      current && connections.some((connection) => connection.id === current)
        ? current
        : preferred?.id ?? '',
    );
  }, [connections]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void listenAiStream((event: AiStreamEvent) => {
      if (event.requestId !== activeRequestRef.current) return;
      if (event.type === 'delta') {
        setOutput((current) => current + event.delta);
        return;
      }
      if (event.type === 'usage') return;
      if (event.type === 'error') {
        setError(event.message);
        setStatus('');
        setStreaming(false);
        activeRequestRef.current = '';
        return;
      }
      setStatus(event.finishReason === 'cancelled' ? '已停止' : '已完成');
      setStreaming(false);
      activeRequestRef.current = '';
    }).then((unlisten) => {
      if (active) unlistenRef.current = unlisten;
      else unlisten();
    });
    return () => {
      active = false;
      unlistenRef.current?.();
      unlistenRef.current = null;
    };
  }, []);

  const send = useCallback(async () => {
    setError('');
    setStatus('');
    setOutput('');
    if (!connectionId) {
      setError('请先在 AI 与模型设置中保存一个连接');
      return;
    }
    if (!message.trim()) {
      setError('请输入一条消息');
      return;
    }
    const selected = connections.find((connection) => connection.id === connectionId);
    const id = requestId();
    activeRequestRef.current = id;
    setStreaming(true);
    try {
      await startAiChat({
        requestId: id,
        connectionId,
        messages: [{ role: 'user', content: message.trim() }],
        temperature: 0.7,
        maxTokens: selected?.maxOutputTokens ?? 1024,
        timeoutSecs: 120,
      });
    } catch (sendError) {
      activeRequestRef.current = '';
      setStreaming(false);
      setError(sendError instanceof Error ? sendError.message : '发送失败');
    }
  }, [connectionId, connections, message]);

  const stop = useCallback(async () => {
    const id = activeRequestRef.current;
    if (!id) return;
    setStatus('正在停止…');
    try {
      await cancelAiChat(id);
    } catch (stopError) {
      setError(stopError instanceof Error ? stopError.message : '停止失败');
      setStreaming(false);
      activeRequestRef.current = '';
    }
  }, []);

  const clear = useCallback(() => {
    if (streaming && activeRequestRef.current) void cancelAiChat(activeRequestRef.current);
    activeRequestRef.current = '';
    setStreaming(false);
    setOutput('');
    setError('');
    setStatus('');
  }, [streaming]);

  return (
    <details className="ai-dev-console">
      <summary>
        <span>流式响应测试（开发）</span>
        <span className="ai-dev-badge">DEV</span>
      </summary>
      <p className="ai-dev-note">
        这里只测试模型连接和流式输出，不会修改文稿。发送消息会产生一次真实 API 请求。
      </p>
      <div className="ai-dev-controls">
        <select
          aria-label="测试连接"
          value={connectionId}
          onChange={(event) => setConnectionId(event.target.value)}
          disabled={streaming || connections.length === 0}
        >
          {connections.length === 0 ? <option value="">暂无连接</option> : null}
          {connections.map((connection) => (
            <option key={connection.id} value={connection.id}>
              {connection.name} · {connection.model}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="primary-button"
          onClick={() => void send()}
          disabled={streaming || connections.length === 0}
        >
          {streaming ? '生成中…' : '发送'}
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => void stop()}
          disabled={!streaming}
        >
          停止
        </button>
        <button type="button" className="secondary-button" onClick={clear}>
          清空
        </button>
      </div>
      <textarea
        className="ai-dev-input"
        aria-label="测试消息"
        value={message}
        rows={3}
        onChange={(event) => setMessage(event.target.value)}
        disabled={streaming}
      />
      {error ? <div className="ai-dev-error" role="alert">{error}</div> : null}
      {status ? <div className="ai-dev-status">{status}</div> : null}
      <pre className="ai-dev-output" aria-live="polite">
        {output || '流式回复会显示在这里。'}
      </pre>
    </details>
  );
}
