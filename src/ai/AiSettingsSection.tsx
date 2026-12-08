import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  deleteAiConnection,
  listAiConnections,
  saveAiConnection,
  setDefaultAiConnection,
  testAiConnection,
} from './api';
import { createDraft, validateConnection } from './connections';
import type { AiConnection, AiConnectionDraft, AiConnectionTestResult } from './types';
import { isTauriRuntime } from '../project/api';
import { Icon } from '../components/Icon';
import { AiDevConsole } from './AiDevConsole';
import { AI_MODEL_DATALIST_ID, ModelSuggestionsDatalist } from './ModelSuggestions';
import { suggestModelForBaseUrl } from './modelPresets';

const STATUS_LABELS: Record<AiConnectionTestResult['status'], string> = {
  success: '连接成功',
  auth: '密钥无效',
  permission: '权限不足',
  model: '模型不存在',
  quota: '额度或频率限制',
  timeout: '请求超时',
  network: '网络错误',
  unavailable: '服务不可用',
  invalid: '请求无效',
  invalid_response: '响应格式错误',
  config: '配置错误',
  internal: '内部错误',
};

interface AiSettingsSectionProps {
  enabled?: boolean;
  onEnabledChange?: (value: boolean) => void;
}

export function AiSettingsSection({ enabled = true, onEnabledChange }: AiSettingsSectionProps) {
  const [connections, setConnections] = useState<AiConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<AiConnectionDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState('');
  const [testResult, setTestResult] = useState<{
    id: string;
    result: AiConnectionTestResult;
  } | null>(null);

  const desktop = isTauriRuntime();
  const defaultConnection = useMemo(
    () => connections.find((connection) => connection.isDefault) ?? connections[0],
    [connections],
  );

  const load = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    if (!desktop) {
      setLoading(false);
      setError('AI 设置需要在 PaperScape 桌面应用中使用。');
      return;
    }
    setLoading(true);
    setError('');
    try {
      setConnections(await listAiConnections());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '读取 AI 连接失败');
    } finally {
      setLoading(false);
    }
  }, [desktop, enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const beginNew = () => {
    setEditing(createDraft());
    setTestResult(null);
    setError('');
  };

  const beginEdit = (connection: AiConnection) => {
    setEditing(createDraft(connection));
    setTestResult(null);
    setError('');
  };

  const save = async () => {
    if (!editing) return;
    const validation = validateConnection(editing);
    if (!validation.ok) {
      setError(Object.values(validation.errors).filter(Boolean).join('；'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await saveAiConnection({
        ...editing,
        baseUrl: validation.normalizedBaseUrl,
      });
      setConnections(await listAiConnections());
      setEditing(null);
      setNotice(`已保存连接「${saved.name}」`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存 AI 连接失败');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (connection: AiConnection) => {
    if (!window.confirm(`删除 AI 连接「${connection.name}」？`)) return;
    setError('');
    try {
      await deleteAiConnection(connection.id);
      setConnections(await listAiConnections());
      if (testResult?.id === connection.id) setTestResult(null);
      setNotice('连接已删除');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : '删除连接失败');
    }
  };

  const makeDefault = async (connection: AiConnection) => {
    setError('');
    try {
      await setDefaultAiConnection(connection.id);
      setConnections(await listAiConnections());
      setNotice(`默认连接已切换为「${connection.name}」`);
    } catch (defaultError) {
      setError(defaultError instanceof Error ? defaultError.message : '切换默认连接失败');
    }
  };

  const test = async (connection: AiConnection) => {
    setTestingId(connection.id);
    setError('');
    setTestResult(null);
    try {
      const result = await testAiConnection(connection.id);
      setTestResult({ id: connection.id, result });
    } catch (testError) {
      setError(testError instanceof Error ? testError.message : '测试连接失败');
    } finally {
      setTestingId('');
    }
  };

  if (!enabled) {
    return (
      <section className="settings-section ai-settings" aria-labelledby="ai-settings-heading">
        <div className="settings-label-row">
          <h3 id="ai-settings-heading" className="settings-label">
            AI 与模型
          </h3>
          <span className="ai-enable-state">已关闭</span>
        </div>
        <label className="toggle-row ai-enable-row">
          <input
            type="checkbox"
            checked={false}
            onChange={() => onEnabledChange?.(true)}
          />
          <span>启用 AI 助手</span>
        </label>
        <p className="settings-note">
          开启后显示编辑器 AI 入口、选区快捷操作和连接配置。现有连接会保留。
        </p>
      </section>
    );
  }

  return (
    <section className="settings-section ai-settings" aria-labelledby="ai-settings-heading">
      <div className="settings-label-row">
        <h3 id="ai-settings-heading" className="settings-label">
          AI 与模型
        </h3>
        <button type="button" className="text-button" onClick={beginNew} disabled={!desktop}>
          <Icon name="plus" size={13} />
          新建连接
        </button>
      </div>
      <label className="toggle-row ai-enable-row">
        <input
          type="checkbox"
          checked
          onChange={(event) => onEnabledChange?.(event.target.checked)}
        />
        <span>启用 AI 助手</span>
        <span className="ai-enable-state">已开启</span>
      </label>
      <p className="settings-note">
        使用 OpenAI-compatible Chat Completions。API Key 由 Rust 使用 Windows DPAPI 保护，不会回传到界面。
      </p>

      {loading ? <p className="settings-note">正在读取连接…</p> : null}
      {error ? (
        <div className="ai-settings-error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? <div className="ai-settings-notice">{notice}</div> : null}

      {!loading && connections.length === 0 && !editing ? (
        <div className="ai-empty">
          <p>还没有 AI 连接。</p>
          <button type="button" className="secondary-button" onClick={beginNew} disabled={!desktop}>
            添加第一个连接
          </button>
        </div>
      ) : null}

      {connections.length > 0 ? (
        <div className="ai-connection-list">
          {connections.map((connection) => (
            <article
              className={`ai-connection-card${connection.isDefault ? ' is-default' : ''}`}
              key={connection.id}
            >
              <div className="ai-connection-head">
                <strong>{connection.name}</strong>
                {connection.isDefault ? <span className="ai-default-badge">默认</span> : null}
              </div>
              <div className="ai-connection-model">
                {connection.model} · 最多 {connection.maxOutputTokens} tokens
              </div>
              <div className="ai-connection-url" title={connection.baseUrl}>
                {connection.baseUrl}
              </div>
              <div className="ai-connection-key">
                {connection.hasKey ? '密钥已保存' : '缺少密钥'}
              </div>
              <div className="ai-connection-actions">
                {!connection.isDefault ? (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void makeDefault(connection)}
                  >
                    设为默认
                  </button>
                ) : null}
                <button
                  type="button"
                  className="secondary-button"
                  disabled={testingId === connection.id}
                  onClick={() => void test(connection)}
                >
                  {testingId === connection.id ? '测试中…' : '测试连接'}
                </button>
                <button type="button" className="text-button" onClick={() => beginEdit(connection)}>
                  编辑
                </button>
                <button
                  type="button"
                  className="text-button is-danger"
                  onClick={() => void remove(connection)}
                >
                  删除
                </button>
              </div>
              {testResult?.id === connection.id ? (
                <div
                  className={`ai-test-result${testResult.result.ok ? ' is-success' : ' is-error'}`}
                  role="status"
                >
                  <strong>
                    {testResult.result.ok ? '连接成功' : STATUS_LABELS[testResult.result.status]}
                  </strong>
                  <span>{testResult.result.message}</span>
                  {testResult.result.ok && testResult.result.model ? (
                    <span>模型：{testResult.result.model}</span>
                  ) : null}
                  <span>{testResult.result.latencyMs} ms</span>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {editing ? (
        <form
          className="ai-connection-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="ai-form-title">{editing.id ? '编辑连接' : '新建连接'}</div>
          <label className="ai-field">
            <span>配置名称</span>
            <input
              value={editing.name}
              onChange={(event) => setEditing({ ...editing, name: event.target.value })}
              placeholder="例如：OpenAI / 本地 Ollama"
              autoFocus
            />
          </label>
          <label className="ai-field">
            <span>API Base URL</span>
            <input
              value={editing.baseUrl}
              onChange={(event) => setEditing({ ...editing, baseUrl: event.target.value })}
              placeholder="https://api.openai.com/v1"
              spellCheck={false}
            />
          </label>
          <div className="ai-provider-row">
            {[
              ['DeepSeek', 'https://api.deepseek.com'],
              ['OpenAI', 'https://api.openai.com/v1'],
              ['OpenRouter', 'https://openrouter.ai/api/v1'],
              ['本地', 'http://127.0.0.1:11434/v1'],
            ].map(([label, url]) => (
              <button
                key={label}
                type="button"
                className="text-button"
                onClick={() =>
                  setEditing({
                    ...editing,
                    baseUrl: url,
                    model: editing.model || suggestModelForBaseUrl(url),
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>
          <label className="ai-field">
            <span>API Key</span>
            <input
              type="password"
              value={editing.apiKey}
              onChange={(event) => setEditing({ ...editing, apiKey: event.target.value })}
              placeholder={editing.id ? '留空则保留已保存的密钥' : 'sk-…'}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label className="ai-field">
            <span>Model ID</span>
            <input
              value={editing.model}
              onChange={(event) => setEditing({ ...editing, model: event.target.value })}
              placeholder="deepseek-chat / gpt-4o-mini / qwen-plus"
              list={AI_MODEL_DATALIST_ID}
              spellCheck={false}
            />
          </label>
          <label className="ai-field">
            <span>输出上限（tokens）</span>
            <input
              type="number"
              min={64}
              max={32768}
              step={64}
              value={editing.maxOutputTokens}
              onChange={(event) =>
                setEditing({
                  ...editing,
                  maxOutputTokens: Math.min(32768, Math.max(64, Number(event.target.value) || 64)),
                })
              }
            />
          </label>
          <ModelSuggestionsDatalist />
          <p className="settings-note">模型 ID 需要与平台一致；带版本号的完整 ID 也可以直接填写。</p>
          <label className="settings-check-row">
            <input
              type="checkbox"
              checked={editing.makeDefault}
              onChange={(event) => setEditing({ ...editing, makeDefault: event.target.checked })}
            />
            <span>设为默认连接</span>
          </label>
          <p className="settings-note">
            API Key 使用 Windows DPAPI 绑定当前用户。换电脑或换 Windows 用户后需要重新填写；连接名称、地址和模型会随配置保留。
          </p>
          <div className="ai-form-actions">
            <button type="button" className="secondary-button" onClick={() => setEditing(null)}>
              取消
            </button>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? '保存中…' : '保存连接'}
            </button>
          </div>
        </form>
      ) : null}

      {connections.length > 0 ? (
        <>
          <p className="ai-cost-note">测试连接会用当前模型发送一次最小请求，可能产生少量 API 费用。</p>
          <AiDevConsole connections={connections} />
        </>
      ) : null}
      {defaultConnection ? (
        <p className="settings-note">默认连接：{defaultConnection.name}</p>
      ) : null}
    </section>
  );
}
