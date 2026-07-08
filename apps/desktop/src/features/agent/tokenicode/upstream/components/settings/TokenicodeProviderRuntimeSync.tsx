import { useEffect, useMemo, useState } from 'react';
import { saveAgentRuntimeSettings, type AgentRuntimeApiProtocol } from '../../../../api';
import type { AgentRuntimeProvider } from '../../../../contracts';
import { resolveModelForProvider } from '../../lib/api-provider';
import { useProviderStore, type ApiProvider } from '../../stores/providerStore';
import { useSettingsStore } from '../../stores/settingsStore';

function runtimeProviderFor(provider: ApiProvider): AgentRuntimeProvider {
  return provider.apiFormat === 'anthropic' ? 'anthropic' : 'openai-compatible';
}

function runtimeProtocolFor(provider: ApiProvider): AgentRuntimeApiProtocol {
  return provider.apiFormat === 'anthropic' ? 'chat-completions' : 'chat-completions';
}

export function TokenicodeProviderRuntimeSync() {
  const providers = useProviderStore((s) => s.providers);
  const activeProviderId = useProviderStore((s) => s.activeProviderId);
  const loaded = useProviderStore((s) => s.loaded);
  const selectedModel = useSettingsStore((s) => s.selectedModel);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'skipped' | 'failed'>('idle');
  const [syncMessage, setSyncMessage] = useState('');

  const activeProvider = useMemo(
    () => providers.find((provider) => provider.id === activeProviderId) ?? null,
    [activeProviderId, providers],
  );

  const syncKey = useMemo(() => {
    if (!activeProvider) return '';
    return JSON.stringify({
      id: activeProvider.id,
      updatedAt: activeProvider.updatedAt,
      selectedModel,
    });
  }, [activeProvider, selectedModel]);

  useEffect(() => {
    if (!loaded) return;
    if (!activeProvider) {
      setSyncState('skipped');
      setSyncMessage('当前使用“继承系统配置”，不会覆盖 TapTap Maker Agent Runtime 设置。');
      return;
    }

    const timer = window.setTimeout(() => {
      setSyncState('syncing');
      setSyncMessage('正在同步到 TapTap Maker Agent Runtime...');
      saveAgentRuntimeSettings({
        provider: runtimeProviderFor(activeProvider),
        apiProtocol: runtimeProtocolFor(activeProvider),
        baseUrl: activeProvider.baseUrl,
        modelId: resolveModelForProvider(selectedModel),
        apiKey: activeProvider.apiKey?.trim() || undefined,
        clearApiKey: !activeProvider.apiKey?.trim(),
      }).then(() => {
        setSyncState('synced');
        setSyncMessage('已同步到 TapTap Maker Agent Runtime，聊天会使用当前供应商配置。');
      }).catch((error) => {
        setSyncState('failed');
        setSyncMessage(error instanceof Error ? error.message : String(error));
      });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [activeProvider, loaded, selectedModel, syncKey]);

  return (
    <div className="flex items-center justify-between gap-3 text-[11px] text-text-tertiary">
      <span>Provider 配置会同步给 TapTap Maker Agent Runtime。</span>
      <span
        className={`shrink-0 rounded-full border px-2 py-0.5 ${
          syncState === 'failed'
            ? 'border-red-500/25 bg-red-500/10 text-red-400'
            : syncState === 'synced'
              ? 'border-green-500/20 bg-green-500/10 text-green-500'
              : syncState === 'syncing'
                ? 'border-accent/25 bg-accent/10 text-accent'
                : 'border-border-subtle bg-bg-secondary/45 text-text-tertiary'
        }`}
        title={syncMessage || undefined}
      >
        {syncState === 'syncing' ? '同步中' : syncState === 'synced' ? '已同步' : syncState === 'failed' ? '同步失败' : '待同步'}
      </span>
    </div>
  );
}
