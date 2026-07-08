import { useRef, useCallback, useState } from 'react';
import { useSettingsStore, ColorTheme } from '../../stores/settingsStore';
import { useT } from '../../lib/i18n';
import { AiAvatar } from '../shared/AiAvatar';
import { UserAvatar } from '../shared/UserAvatar';
import { AvatarCropModal } from './AvatarCropModal';
import { useSettingsPreferences } from '../../../../../settings/useSettingsPreferences';
import { listAgentRuntimeModels, saveAgentRuntimeSettings } from '../../../../api';

const COLOR_THEMES: { id: ColorTheme; labelKey: string; preview: string; previewDark: string }[] = [
  {
    id: 'black',
    labelKey: 'settings.appBrand',
    preview: 'var(--color-brand)',
    previewDark: 'var(--color-brand)',
  },
  {
    id: 'blue',
    labelKey: 'settings.blue',
    preview: '#4E80F7',
    previewDark: '#6B9AFF',
  },
  {
    id: 'purple',
    labelKey: 'settings.purple',
    preview: '#9169BF',
    previewDark: '#A684CC',
  },
  {
    id: 'green',
    labelKey: 'settings.green',
    preview: '#57A64B',
    previewDark: '#6DBF62',
  },
];

/* Mini app preview — simplified chat interface thumbnail */
function ThemePreview({ color }: { color: string }) {
  return (
    <div className="w-full aspect-[5/3] rounded-lg overflow-hidden border border-black/[0.06] bg-[#f5f5f5] dark:bg-[#1a1a1a] dark:border-white/[0.06] flex">
      {/* Sidebar */}
      <div className="w-[22%] border-r border-black/[0.06] dark:border-white/[0.06] p-2 flex flex-col gap-1.5">
        <div className="w-full h-2 rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
        <div className="w-[80%] h-2 rounded-full" style={{ background: color, opacity: 0.3 }} />
        <div className="w-[60%] h-2 rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
      </div>
      {/* Main content */}
      <div className="flex-1 flex flex-col p-2.5 gap-2">
        {/* Messages */}
        <div className="flex-1 flex flex-col gap-1.5 justify-center">
          <div className="w-[65%] h-2.5 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          <div className="w-[45%] h-2.5 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          <div className="w-[75%] h-2.5 rounded bg-black/[0.04] dark:bg-white/[0.05] self-end" />
        </div>
        {/* Input bar */}
        <div className="flex items-center gap-1">
          <div className="flex-1 h-3.5 rounded bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08]" />
          <div className="w-3.5 h-3.5 rounded flex-shrink-0" style={{ background: color }} />
        </div>
      </div>
    </div>
  );
}



function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-[12px] text-text-muted transition-smooth hover:bg-bg-secondary"
    >
      <span className="whitespace-nowrap">{label}</span>
      <span className={`relative h-5 w-9 rounded-full border transition-smooth ${
        checked ? 'border-accent/40 bg-accent/25' : 'border-border-subtle bg-bg-tertiary'
      }`}>
        <span className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full shadow-sm transition-smooth ${
          checked ? 'left-[17px] bg-accent' : 'left-0.5 bg-text-tertiary/70'
        }`} />
      </span>
    </button>
  );
}

function SegmentedControl({
  value,
  options,
  onChange,
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border-subtle overflow-hidden">
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          className={`py-1.5 px-3 text-[13px] font-medium transition-smooth border-r border-border-subtle last:border-r-0 whitespace-nowrap ${
            option.value === value
              ? 'bg-accent/10 text-accent'
              : 'text-text-muted hover:bg-bg-secondary'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function GeneralTab() {
  const t = useT();
  const theme = useSettingsStore((s) => s.theme);
  const colorTheme = useSettingsStore((s) => s.colorTheme);
  const locale = useSettingsStore((s) => s.locale);
  const selectedModel = useSettingsStore((s) => s.selectedModel);
  const runtimeModelCache = useSettingsStore((s) => s.runtimeModelCache);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const showAiAvatar = useSettingsStore((s) => s.showAiAvatar);
  const showUserAvatar = useSettingsStore((s) => s.showUserAvatar);
  const showAiName = useSettingsStore((s) => s.showAiName);
  const showUserName = useSettingsStore((s) => s.showUserName);
  const aiDisplayName = useSettingsStore((s) => s.aiDisplayName);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const setColorTheme = useSettingsStore((s) => s.setColorTheme);
  const setLocale = useSettingsStore((s) => s.setLocale);
  const setSelectedModel = useSettingsStore((s) => s.setSelectedModel);
  const setRuntimeModelCache = useSettingsStore((s) => s.setRuntimeModelCache);
  const setFontSize = useSettingsStore((s) => s.setFontSize);
  const setShowAiAvatar = useSettingsStore((s) => s.setShowAiAvatar);
  const setShowUserAvatar = useSettingsStore((s) => s.setShowUserAvatar);
  const setShowAiName = useSettingsStore((s) => s.setShowAiName);
  const setShowUserName = useSettingsStore((s) => s.setShowUserName);
  const setAiDisplayName = useSettingsStore((s) => s.setAiDisplayName);
  const aiAvatarUrl = useSettingsStore((s) => s.aiAvatarUrl);
  const setAiAvatarUrl = useSettingsStore((s) => s.setAiAvatarUrl);
  const userAvatarUrl = useSettingsStore((s) => s.userAvatarUrl);
  const setUserAvatarUrl = useSettingsStore((s) => s.setUserAvatarUrl);
  const userDisplayName = useSettingsStore((s) => s.userDisplayName);
  const setUserDisplayName = useSettingsStore((s) => s.setUserDisplayName);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const userFileInputRef = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropTarget, setCropTarget] = useState<'ai' | 'user'>('ai');
  const [modelBusy, setModelBusy] = useState(false);
  const [modelNotice, setModelNotice] = useState('');
  const [appPrefs, setAppPref] = useSettingsPreferences();
  const modelOptions = runtimeModelCache.map((model) => ({ id: model, label: model, short: model }));
  const selectedModelOptionId = selectedModel;



  const fetchRuntimeModels = useCallback(async () => {
    setModelBusy(true);
    setModelNotice('');
    try {
      const result = await listAgentRuntimeModels({ forceRefresh: true });
      if (!result.ok) {
        setModelNotice(result.error ? `获取失败：${result.error}` : '获取失败');
        return;
      }
      setRuntimeModelCache(result.models, result.cacheUpdatedAt ?? result.checkedAt);
      setModelNotice(result.models.length > 0 ? `已获取 ${result.models.length} 个模型` : '没有返回模型');
      window.setTimeout(() => setModelNotice(''), 3000);
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setModelBusy(false);
    }
  }, [setRuntimeModelCache]);

  const chooseModel = useCallback(async (model: string) => {
    setSelectedModel(model);
    setModelNotice('');
    try {
      await saveAgentRuntimeSettings({ modelId: model });
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
  }, [setSelectedModel]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>, target: 'ai' | 'user') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropTarget(target);
    setCropFile(file);
    e.target.value = '';
  }, []);

  return (
    <div className="space-y-6">
      {/* Avatars — AI & User side by side */}
      <div>
        <h3 className="text-[13px] font-medium text-text-primary mb-3">{t('settings.aiAvatar')} / {t('settings.userAvatar')}</h3>
        <div className="grid grid-cols-[minmax(220px,1fr)_minmax(260px,1fr)] gap-4 rounded-xl border border-border-subtle bg-bg-secondary/30 p-3">
          {/* AI Avatar */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="group relative cursor-pointer flex-shrink-0"
              title={t('settings.aiAvatarChange')}
            >
              <AiAvatar size="w-14 h-14" rounded="rounded-2xl" />
              <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100
                transition-smooth flex items-center justify-center">
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M12 9v4H4V9M8 3v7M5 6l3-3 3 3" />
                </svg>
              </div>
            </button>
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-[12px] font-medium text-text-primary">AI</span>
                {aiAvatarUrl && (
                  <button
                    onClick={() => setAiAvatarUrl('')}
                    className="text-[11px] text-text-muted hover:text-red-500 transition-smooth"
                  >
                    {t('settings.aiAvatarReset')}
                  </button>
                )}
              </div>
              <input
                type="text"
                value={aiDisplayName}
                onChange={(e) => setAiDisplayName(e.target.value)}
                placeholder="TapTap Maker Plus"
                className="mb-2 h-8 w-full rounded-lg border border-border-subtle bg-bg-card px-2 text-[12px]
                  text-text-primary placeholder-text-tertiary focus:outline-none focus:border-accent/50 transition-smooth"
                maxLength={24}
              />
              <div className="grid grid-cols-2 gap-1">
                <Switch checked={showAiAvatar} onChange={setShowAiAvatar} label="显示头像" />
                <Switch checked={showAiName} onChange={setShowAiName} label="显示名称" />
              </div>
            </div>
          </div>

          {/* User Avatar + Name */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => userFileInputRef.current?.click()}
              className="group relative cursor-pointer flex-shrink-0"
              title={t('settings.userAvatarChange')}
            >
              <UserAvatar size="w-14 h-14" rounded="rounded-2xl" />
              <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100
                transition-smooth flex items-center justify-center">
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M12 9v4H4V9M8 3v7M5 6l3-3 3 3" />
                </svg>
              </div>
            </button>
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-[12px] font-medium text-text-primary">用户</span>
                {userAvatarUrl && (
                  <button
                    onClick={() => setUserAvatarUrl('')}
                    className="text-[11px] text-text-muted hover:text-red-500 transition-smooth"
                  >
                    {t('settings.userAvatarReset')}
                  </button>
                )}
              </div>
              <input
                type="text"
                value={userDisplayName}
                onChange={(e) => setUserDisplayName(e.target.value)}
                placeholder={t('settings.userNamePlaceholder')}
                className="mb-2 h-8 w-full rounded-lg border border-border-subtle bg-bg-card px-2 text-[12px]
                  text-text-primary placeholder-text-tertiary focus:outline-none focus:border-accent/50 transition-smooth"
                maxLength={20}
              />
              <div className="grid grid-cols-2 gap-1">
                <Switch checked={showUserAvatar} onChange={setShowUserAvatar} label="显示头像" />
                <Switch checked={showUserName} onChange={setShowUserName} label="显示名称" />
              </div>
            </div>
          </div>

          <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => handleFileSelect(e, 'ai')} />
          <input ref={userFileInputRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => handleFileSelect(e, 'user')} />
        </div>
      </div>

      {/* Avatar crop modal */}
      {cropFile && (
        <AvatarCropModal
          imageFile={cropFile}
          onSave={(dataUrl) => {
            if (cropTarget === 'ai') setAiAvatarUrl(dataUrl);
            else setUserAvatarUrl(dataUrl);
            setCropFile(null);
          }}
          onCancel={() => setCropFile(null)}
        />
      )}

      {/* Theme Color — single row of 4 */}
      <div>
        <h3 className="text-[13px] font-medium text-text-primary mb-3">{t('settings.colorTheme')}</h3>
        <div className="grid grid-cols-4 gap-3">
          {COLOR_THEMES.map((ct) => (
            <button
              key={ct.id}
              onClick={() => setColorTheme(ct.id)}
              title={t(ct.labelKey)}
              className={`group relative rounded-xl p-2 transition-smooth text-left
                ${colorTheme === ct.id
                  ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg-card bg-accent/[0.03]'
                  : 'hover:scale-[1.02] border border-border-subtle hover:border-black/10 dark:hover:border-white/10'
                }`}
            >
              <ThemePreview color={ct.preview} />
            </button>
          ))}
        </div>
      </div>


      {/* Settings row */}
      <div className="flex items-start gap-8 flex-wrap">
        {/* Maker preview */}
        <div>
          <h3 className="text-[13px] font-medium text-text-primary mb-2">游戏开发</h3>
          <div className="flex flex-wrap gap-3">
            <div>
              <div className="text-[11px] text-text-tertiary mb-1.5">切走游戏开发页</div>
              <SegmentedControl
                value={appPrefs.makerPreviewBackground}
                options={[
                  { value: 'hide', label: '切走即关闭' },
                  { value: 'keep', label: '后台保留' },
                ]}
                onChange={(value) => setAppPref('makerPreviewBackground', value as typeof appPrefs.makerPreviewBackground)}
              />
            </div>
            <div>
              <div className="text-[11px] text-text-tertiary mb-1.5">后台声音</div>
              <SegmentedControl
                value={appPrefs.makerPreviewBackgroundAudio}
                options={[
                  { value: 'mute', label: '后台静音' },
                  { value: 'keep', label: '保持声音' },
                ]}
                onChange={(value) => setAppPref('makerPreviewBackgroundAudio', value as typeof appPrefs.makerPreviewBackgroundAudio)}
              />
            </div>
            <div>
              <div className="text-[11px] text-text-tertiary mb-1.5">窗口模式</div>
              <SegmentedControl
                value={appPrefs.makerPreviewWindowMode}
                options={[
                  { value: 'embedded', label: '嵌入工作台' },
                  { value: 'separate', label: '独立窗口' },
                ]}
                onChange={(value) => setAppPref('makerPreviewWindowMode', value as typeof appPrefs.makerPreviewWindowMode)}
              />
            </div>
            <div>
              <div className="text-[11px] text-text-tertiary mb-1.5">登录态保存</div>
              <SegmentedControl
                value={appPrefs.makerPreviewSession}
                options={[
                  { value: 'keep', label: '保存登录态' },
                  { value: 'clear-on-exit', label: '退出时清空' },
                ]}
                onChange={(value) => setAppPref('makerPreviewSession', value as typeof appPrefs.makerPreviewSession)}
              />
            </div>
          </div>
        </div>

        {/* Appearance */}
        <div>
          <h3 className="text-[13px] font-medium text-text-primary mb-2">{t('settings.appearance')}</h3>
          <div className="inline-flex rounded-lg border border-border-subtle overflow-hidden">
            {(['light', 'dark', 'system'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setTheme(m)}
                className={`py-1.5 px-3 text-[13px] font-medium transition-smooth
                  border-r border-border-subtle last:border-r-0 whitespace-nowrap
                  ${theme === m
                    ? 'bg-accent/10 text-accent'
                    : 'text-text-muted hover:bg-bg-secondary'
                  }`}
              >
                {t(`settings.${m}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Language */}
        <div>
          <h3 className="text-[13px] font-medium text-text-primary mb-2">{t('settings.language')}</h3>
          <div className="inline-flex rounded-lg border border-border-subtle overflow-hidden">
            {(['zh', 'en'] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLocale(l)}
                className={`py-1.5 px-3 text-[13px] font-medium transition-smooth
                  border-r border-border-subtle last:border-r-0
                  ${locale === l
                    ? 'bg-accent/10 text-accent'
                    : 'text-text-muted hover:bg-bg-secondary'
                  }`}
              >
                {l === 'zh' ? '中文' : 'EN'}
              </button>
            ))}
          </div>
        </div>

        {/* Font Size */}
        <div>
          <h3 className="text-[13px] font-medium text-text-primary mb-2">{t('settings.fontSize')}</h3>
          <div className="inline-flex items-center rounded-lg border border-border-subtle
            overflow-hidden">
            <button
              onClick={() => setFontSize(fontSize - 1)}
              disabled={fontSize <= 10}
              className="w-8 h-8 text-[13px] font-bold text-text-primary
                hover:bg-bg-secondary transition-smooth
                disabled:opacity-30 disabled:cursor-not-allowed
                flex items-center justify-center border-r border-border-subtle"
            >-</button>
            <span className="w-12 text-center text-[13px] font-semibold text-text-primary">
              {fontSize}px
            </span>
            <button
              onClick={() => setFontSize(fontSize + 1)}
              disabled={fontSize >= 24}
              className="w-8 h-8 text-[13px] font-bold text-text-primary
                hover:bg-bg-secondary transition-smooth
                disabled:opacity-30 disabled:cursor-not-allowed
                flex items-center justify-center border-l border-border-subtle"
            >+</button>
          </div>
        </div>

        {/* Default Model */}
        <div className="min-w-[260px] max-w-full">
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-[13px] font-medium text-text-primary">{t('settings.defaultModel')}</h3>
            <button
              onClick={() => void fetchRuntimeModels()}
              disabled={modelBusy}
              className="h-7 rounded-lg border border-border-subtle px-2.5 text-[11px] font-medium text-text-muted
                transition-smooth hover:bg-bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-45"
            >
              {modelBusy ? '获取中...' : '获取模型'}
            </button>
          </div>
          {modelNotice ? <div className="mb-2 text-[11px] text-text-tertiary">{modelNotice}</div> : null}
          {modelOptions.length === 0 ? (
            <div className="rounded-lg border border-border-subtle bg-bg-secondary/40 px-3 py-2 text-[12px] text-text-tertiary">
              请先点击“获取模型”加载模型列表。
            </div>
          ) : (
            <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto pr-1 no-scrollbar">
              {modelOptions.map((model) => (
              <button
                key={model.id}
                onClick={() => void chooseModel(model.id)}
                title={model.label}
                className={`inline-flex max-w-[220px] items-center gap-1.5 px-3 py-2
                  rounded-lg text-[13px] font-medium transition-smooth
                  ${selectedModelOptionId === model.id
                    ? 'bg-accent/10 text-accent border border-accent/30'
                    : 'text-text-muted hover:bg-bg-secondary border border-border-subtle'
                  }`}
              >
                {selectedModelOptionId === model.id && (
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
                    stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="flex-shrink-0">
                    <path d="M3 8l4 4 6-7" />
                  </svg>
                )}
                <span className="truncate">{model.label}</span>
              </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
