import { useState, useRef, useEffect, useMemo, Fragment, useCallback } from 'react';
import { useSettingsStore } from '../../stores/settingsStore';
import { useChatStore, generateMessageId } from '../../stores/chatStore';
import { useSessionStore } from '../../stores/sessionStore';
import { listAgentRuntimeModels, saveAgentRuntimeSettings } from '../../../../api';

export function ModelSelector({ disabled = false }: { disabled?: boolean }) {
  const selectedModel = useSettingsStore((s) => s.selectedModel);
  const setSelectedModel = useSettingsStore((s) => s.setSelectedModel);
  const runtimeModelCache = useSettingsStore((s) => s.runtimeModelCache);
  const setRuntimeModelCache = useSettingsStore((s) => s.setRuntimeModelCache);
  const [open, setOpen] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelNotice, setModelNotice] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const fetchRuntimeModels = useCallback(async () => {
    setLoadingModels(true);
    setModelNotice('');
    try {
      const result = await listAgentRuntimeModels({ forceRefresh: true });
      if (!result.ok) {
        setModelNotice(result.error ? `获取失败：${result.error}` : '获取失败');
        return;
      }
      setRuntimeModelCache(result.models, result.cacheUpdatedAt ?? result.checkedAt);
      setModelNotice(result.models.length > 0 ? `已获取 ${result.models.length} 个模型` : '没有返回模型');
      window.setTimeout(() => setModelNotice(''), 2500);
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingModels(false);
    }
  }, [setRuntimeModelCache]);

  const displayOptions = useMemo(() => {
    const models = runtimeModelCache;
    return models.map((model) => ({
      id: model,
      label: model,
      short: model.split('/').pop() || model,
      isExtra: false,
    }));
  }, [runtimeModelCache]);
  const selectedOptionId = selectedModel;

  const current = displayOptions.find((m) => m.id === selectedOptionId)
    || { id: 'model', label: '选择模型', short: '选择模型', isExtra: false };

  const selectModel = useCallback(async (modelId: string, oldShort: string, newShort: string) => {
    setSelectedModel(modelId);
    try {
      await saveAgentRuntimeSettings({ modelId });
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
    const msTabId = useSessionStore.getState().selectedSessionId;
    if (msTabId) {
      useChatStore.getState().addMessage(msTabId, {
        id: generateMessageId(),
        role: 'system',
        type: 'text',
        content: `${oldShort} → ${newShort}`,
        commandType: 'model-switch',
        timestamp: Date.now(),
      });
    }
  }, [setSelectedModel]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => !disabled && setOpen(!open)}
        disabled={disabled}
        {...(import.meta.env.DEV && { 'data-testid': 'model-selector' })}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg
          text-xs text-text-muted hover:text-text-primary
          hover:bg-bg-secondary transition-smooth
          disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" className="flex-shrink-0">
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5v3l2 1.5" strokeLinecap="round" />
        </svg>
        <span className="max-w-[120px] truncate">{current.short}</span>
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>

      {open && (
        <div className="absolute bottom-full right-0 mb-1 w-64
          bg-bg-card border border-border-subtle rounded-xl shadow-lg
          py-1 z-50 animate-in fade-in slide-in-from-bottom-1 duration-150">
          <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-2 py-1.5">
            <span className="min-w-0 truncate text-[11px] text-text-tertiary">
              {modelNotice || (runtimeModelCache.length > 0 ? 'Agent Runtime 模型' : '请先获取模型列表')}
            </span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                void fetchRuntimeModels();
              }}
              disabled={loadingModels}
              className="shrink-0 rounded-md border border-border-subtle px-2 py-1 text-[11px] font-medium text-text-muted transition-smooth hover:bg-bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-45"
            >
              {loadingModels ? '获取中' : '获取模型'}
            </button>
          </div>
          {displayOptions.length === 0 ? (
            <div className="px-3 py-3 text-xs text-text-tertiary">
              请先点击“获取模型”加载模型列表。
            </div>
          ) : displayOptions.map((option, index) => (
            <Fragment key={option.id}>
              {option.isExtra && index > 0 && !displayOptions[index - 1].isExtra && (
                <div className="border-t border-border-subtle my-1" />
              )}
              <button
                {...(import.meta.env.DEV && { 'data-testid': `model-option-${option.id}` })}
                onClick={() => {
                  if (option.id !== selectedOptionId) {
                    void selectModel(option.id, current.short, option.short);
                  }
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs
                  transition-smooth flex items-center justify-between
                  ${option.id === selectedOptionId
                    ? 'text-accent bg-accent/5'
                    : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
                  }`}
              >
                <div className="min-w-0">
                  <div className="font-medium truncate font-mono">{option.label}</div>
                </div>
                {option.id === selectedOptionId && (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 ml-2">
                    <path d="M3 8l3.5 3.5L13 5" />
                  </svg>
                )}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
