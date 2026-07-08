import { useEffect, useMemo, useState } from 'react';
import {
  checkAgentRuntime,
  getAgentRuntimeSettings,
  listAgentRuntimeModels,
  saveAgentRuntimeSettings,
  setupAgentCodexRuntime,
  testAgentRuntimeFirstByte,
  type AgentFirstByteTestResult,
  type AgentModelListResult,
  type AgentRuntimeApiProtocol,
  type AgentRuntimeSettings,
  type AgentRuntimeStatus,
} from '../../../../api';
import type { AgentRuntimeProvider } from '../../../../contracts';
import { PROVIDER_PRESETS, type PresetProvider } from '../../lib/provider-presets';

type RuntimePreset = {
  id: string;
  label: string;
  description: string;
  provider: AgentRuntimeProvider;
  apiProtocol: AgentRuntimeApiProtocol;
  baseUrl: string;
  modelId: string;
};

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/\/responses$/, '');
}

function defaultModelForPreset(preset: PresetProvider) {
  return preset.defaultModels?.sonnet
    || preset.defaultModel
    || (preset.apiFormat === 'anthropic' ? 'claude-sonnet-4-6' : 'gpt-5.5');
}

function runtimeProviderForPreset(preset: PresetProvider): AgentRuntimeProvider {
  return preset.apiFormat === 'anthropic' ? 'anthropic' : 'openai-compatible';
}

function runtimeProtocolForPreset(preset: PresetProvider): AgentRuntimeApiProtocol {
  if (preset.id === 'openai-responses') return 'responses';
  return 'chat-completions';
}

const RUNTIME_PRESETS: RuntimePreset[] = PROVIDER_PRESETS.map((preset) => ({
  id: preset.id,
  label: preset.name,
  description: preset.apiFormat === 'anthropic'
    ? 'Anthropic Messages 兼容端点。'
    : preset.id === 'openai-responses'
      ? 'OpenAI Responses API 端点。'
      : 'OpenAI Chat Completions 兼容端点。',
  provider: runtimeProviderForPreset(preset),
  apiProtocol: runtimeProtocolForPreset(preset),
  baseUrl: preset.baseUrl,
  modelId: defaultModelForPreset(preset),
}));

const INPUT_CLASS = 'h-10 w-full rounded-lg border border-border-subtle bg-bg-secondary/70 px-3 font-mono text-[12px] text-text-primary outline-none placeholder:text-text-tertiary transition-smooth focus:border-accent focus:bg-bg-secondary';
const BUTTON_CLASS = 'h-10 rounded-lg border border-border-subtle px-3 text-[12px] font-medium text-text-muted transition-smooth hover:bg-bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-45';

export function TokenicodeAgentRuntimeSettings() {
  const [runtimeSettings, setRuntimeSettings] = useState<AgentRuntimeSettings>();
  const [runtimeStatus, setRuntimeStatus] = useState<AgentRuntimeStatus>();
  const [baseUrl, setBaseUrl] = useState('');
  const [modelId, setModelId] = useState('');
  const [apiProtocol, setApiProtocol] = useState<AgentRuntimeApiProtocol>('responses');
  const [provider, setProvider] = useState<AgentRuntimeProvider>('openai-compatible');
  const [apiKey, setApiKey] = useState('');
  const [presetsExpanded, setPresetsExpanded] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [modelList, setModelList] = useState<AgentModelListResult>();
  const [firstByte, setFirstByte] = useState<AgentFirstByteTestResult>();

  useEffect(() => {
    void refreshRuntime();
  }, []);

  const selectedPresetId = useMemo(() => {
    const normalized = normalizeBaseUrl(baseUrl);
    return RUNTIME_PRESETS.find((preset) => (
      preset.provider === provider
      && normalizeBaseUrl(preset.baseUrl) === normalized
      && preset.apiProtocol === apiProtocol
    ))?.id ?? 'custom';
  }, [apiProtocol, baseUrl, provider]);

  const activePreset = RUNTIME_PRESETS.find((preset) => preset.id === selectedPresetId);
  const visiblePresets = presetsExpanded ? RUNTIME_PRESETS : RUNTIME_PRESETS.slice(0, 8);
  const configured = firstByte?.ok || runtimeStatus?.openaiCompatible.configured;
  const footerMessage = notice || (firstByte?.ok ? `首字节 ${firstByte.firstByteMs}ms` : firstByte?.error ? firstByte.error : '保存后可进行首字节测试，也可以检测内置执行引擎。');
  const footerTone = notice.includes('成功') || notice.includes('可用') || firstByte?.ok
    ? 'border-green-500/25 bg-green-500/10 text-green-600 dark:text-green-400'
    : notice.includes('失败') || notice.includes('不可用') || Boolean(firstByte?.error)
      ? 'border-red-500/25 bg-red-500/10 text-red-500'
      : notice
        ? 'border-blue-500/25 bg-blue-500/10 text-blue-500'
        : 'border-border-subtle bg-bg-secondary/50 text-text-muted';
  const apiKeyPlaceholder = runtimeSettings?.apiKeyConfigured
    ? '已配置，留空不修改'
    : provider === 'anthropic'
      ? 'sk-ant-...'
      : 'sk-...';

  async function refreshRuntime() {
    setBusy(true);
    setNotice('');
    try {
      const [settings, status] = await Promise.all([getAgentRuntimeSettings(), checkAgentRuntime()]);
      setRuntimeSettings(settings);
      setRuntimeStatus(status);
      setProvider(settings.provider);
      setApiProtocol(settings.apiProtocol);
      setBaseUrl(settings.baseUrl);
      setModelId(settings.modelId);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveRuntime() {
    setBusy(true);
    setNotice('');
    try {
      const result = await saveAgentRuntimeSettings({
        provider,
        apiProtocol,
        baseUrl,
        modelId,
        apiKey: apiKey.trim() || undefined,
      });
      setRuntimeSettings(result.settings);
      setRuntimeStatus(result.status);
      setProvider(result.settings.provider);
      setApiProtocol(result.settings.apiProtocol);
      setBaseUrl(result.settings.baseUrl);
      setModelId(result.settings.modelId);
      setNotice('保存成功');
      window.setTimeout(() => setNotice(''), 3000);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function fetchModels() {
    setBusy(true);
    setNotice('');
    try {
      const saved = await saveAgentRuntimeSettings({ provider, apiProtocol, baseUrl, modelId, apiKey: apiKey.trim() || undefined });
      setRuntimeSettings(saved.settings);
      setRuntimeStatus(saved.status);
      setProvider(saved.settings.provider);
      setApiProtocol(saved.settings.apiProtocol);
      setBaseUrl(saved.settings.baseUrl);
      setModelId(saved.settings.modelId);
      const result = await listAgentRuntimeModels();
      setModelList(result);
      if (!result.ok) setNotice(`获取失败: ${result.error ?? '未知错误'}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function testFirstByte() {
    setBusy(true);
    setNotice('');
    try {
      const saved = await saveAgentRuntimeSettings({ provider, apiProtocol, baseUrl, modelId, apiKey: apiKey.trim() || undefined });
      setRuntimeSettings(saved.settings);
      setRuntimeStatus(saved.status);
      setProvider(saved.settings.provider);
      setApiProtocol(saved.settings.apiProtocol);
      setBaseUrl(saved.settings.baseUrl);
      setModelId(saved.settings.modelId);
      setFirstByte(await testAgentRuntimeFirstByte());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function checkBundledRuntime() {
    setBusy(true);
    setNotice('正在检测内置执行引擎...');
    try {
      const result = await setupAgentCodexRuntime();
      setRuntimeStatus(result.status);
      setNotice(result.result.ok ? '内置执行引擎可用' : `内置执行引擎不可用: ${result.result.stderr || result.result.stdout}`);
      window.setTimeout(() => setNotice(''), 3000);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function applyPreset(presetId: string) {
    const preset = RUNTIME_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setProvider(preset.provider);
    setApiProtocol(preset.apiProtocol);
    setBaseUrl(preset.baseUrl);
    setModelId(preset.modelId);
    setModelList(undefined);
    setFirstByte(undefined);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[13px] font-medium text-text-primary mb-1">Agent Runtime 连接</h3>
          <p className="text-xs leading-relaxed text-text-muted">
            这里直接写入 TapTap Maker Agent Runtime 后端；供应商预设已融合到 TapTap Maker Plus。
          </p>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
          firstByte?.ok
            ? 'border-green-500/20 bg-green-500/10 text-green-500'
            : configured
              ? 'border-blue-500/20 bg-blue-500/10 text-blue-500'
              : 'border-red-500/20 bg-red-500/10 text-red-500'
        }`}>
          {firstByte?.ok ? '已连接' : configured ? '已配置' : '未配置'}
        </span>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-[13px] font-medium text-text-primary">供应商预设</h3>
          <button
            onClick={() => setPresetsExpanded((value) => !value)}
            className="text-[11px] font-medium text-text-tertiary transition-smooth hover:text-text-primary"
          >
            {presetsExpanded ? '收起' : `展开全部 ${RUNTIME_PRESETS.length}`}
          </button>
        </div>
        <div className={`flex flex-wrap gap-2 overflow-hidden transition-smooth ${presetsExpanded ? 'max-h-none' : 'max-h-[96px]'}`}>
          {visiblePresets.map((preset) => (
            <button
              key={preset.id}
              onClick={() => applyPreset(preset.id)}
              title={preset.description}
              className={`h-10 rounded-lg border px-3 text-[13px] font-medium transition-smooth ${
                selectedPresetId === preset.id
                  ? 'border-accent/30 bg-accent/10 text-accent'
                  : 'border-border-subtle text-text-muted hover:bg-bg-secondary hover:text-text-primary'
              }`}
            >
              {preset.label}
            </button>
          ))}
          <span className={`flex h-10 items-center rounded-lg border px-3 text-[13px] font-medium ${
            selectedPresetId === 'custom'
              ? 'border-accent/30 bg-accent/10 text-accent'
              : 'border-border-subtle text-text-tertiary'
          }`}>
            自定义连接
          </span>
        </div>
        {activePreset ? <p className="mt-2 text-[11px] text-text-tertiary">{activePreset.description}</p> : null}
      </div>

      <div className="grid grid-cols-[minmax(120px,0.85fr)_minmax(260px,1.15fr)] items-start gap-x-8 gap-y-4">
        <Field label="API 标准协议">
          <div className="inline-flex h-10 overflow-hidden rounded-lg border border-border-subtle">
            <button
              disabled={provider === 'anthropic'}
              onClick={() => setApiProtocol('responses')}
              className={`border-r border-border-subtle px-3 text-[13px] font-medium transition-smooth disabled:cursor-not-allowed disabled:opacity-45 ${
                provider !== 'anthropic' && apiProtocol === 'responses'
                  ? 'bg-accent/10 text-accent'
                  : 'text-text-muted hover:bg-bg-secondary'
              }`}
            >
              Responses
            </button>
            <button
              disabled={provider === 'anthropic'}
              onClick={() => setApiProtocol('chat-completions')}
              className={`px-3 text-[13px] font-medium transition-smooth disabled:cursor-not-allowed disabled:opacity-45 ${
                provider === 'anthropic' || apiProtocol === 'chat-completions'
                  ? 'bg-accent/10 text-accent'
                  : 'text-text-muted hover:bg-bg-secondary'
              }`}
            >
              {provider === 'anthropic' ? 'Messages' : 'Chat'}
            </button>
          </div>
        </Field>

        <Field label="Base URL">
          <input className={INPUT_CLASS} value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} spellCheck={false} placeholder="https://api.example.com/v1" />
        </Field>

        <Field label="API Key" hint={runtimeSettings?.apiKeyConfigured && !apiKey ? '已保存密钥，留空保存不会覆盖。' : undefined}>
          <input className={INPUT_CLASS} value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" spellCheck={false} placeholder={apiKeyPlaceholder} />
        </Field>

        <Field label="模型 ID">
          <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-2">
            {modelList?.ok && modelList.models.length > 0 ? (
              <select className={INPUT_CLASS} value={modelId} onChange={(event) => setModelId(event.target.value)}>
                {(modelList.models.includes(modelId) ? modelList.models : (modelId ? [modelId, ...modelList.models] : modelList.models)).map((model) => (
                  <option key={model} value={model}>{model}</option>
                ))}
              </select>
            ) : (
              <input className={INPUT_CLASS} value={modelId} onChange={(event) => setModelId(event.target.value)} spellCheck={false} placeholder="gpt-5.5" />
            )}
            <button className={`${BUTTON_CLASS} w-[88px]`} onClick={() => void fetchModels()} disabled={busy}>拉取模型</button>
          </div>
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
        <div className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${footerTone}`}>
          {footerMessage}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button className={BUTTON_CLASS} onClick={() => void testFirstByte()} disabled={busy}>测试首字节</button>
          <button className={BUTTON_CLASS} onClick={() => void checkBundledRuntime()} disabled={busy}>检测内置引擎</button>
          <button
            onClick={() => void saveRuntime()}
            disabled={busy}
            className="rounded-lg bg-accent px-4 py-2 text-[12px] font-semibold text-text-inverse transition-smooth hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-medium text-text-primary mb-2">{label}</h3>
      {children}
      {hint ? <p className="mt-1 text-[11px] text-text-tertiary">{hint}</p> : null}
    </div>
  );
}
