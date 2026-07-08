import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { ProjectSummary, RuntimeSummary, ToolSummary } from "../../api";
import type { Command } from "../../commands";
import { openDesktopDevtools, setDeveloperModeEnabled } from "../../lib/developerMode";
import { settingsTabGroups, type SettingsTab } from "./settingsTabs";
import { defaultSettingsPreferences, settingsPreferenceKeys, writeLocalPreference, type SettingsPreferences } from "./preferences";
import { useAppUpdateUi } from "../updates/appUpdateUi";
import { SettingsPersistenceBar } from "./SettingsPersistenceBar";
import { useSettingsPersistence } from "./useSettingsPersistence";
import { useSettingsPreferences } from "./useSettingsPreferences";
import { useWindowMinimumSizePreference } from "./useWindowMinimumSizePreference";
import { useMakerProjectsRootSettings } from "./useMakerProjectsRootSettings";
import { useSettingsDiagnostics } from "./useSettingsDiagnostics";
import { useResetInitialStateAction } from "./useResetInitialStateAction";
import { useDeveloperModeState } from "./useDeveloperModeState";
import { AdvancedDeveloperSettingsSection } from "./sections/AdvancedDeveloperSettingsSection";
import { AppearanceSettingsSection } from "./sections/AppearanceSettingsSection";
import { CanvasAssetsSettingsSection } from "./sections/CanvasAssetsSettingsSection";
import { GeneralSettingsSection } from "./sections/GeneralSettingsSection";
import { GenerationDefaultsSettingsSection } from "./sections/GenerationDefaultsSettingsSection";
import { ProjectWorkspaceSettingsSection } from "./sections/ProjectWorkspaceSettingsSection";
import { RuntimeSettingsSection } from "./sections/RuntimeSettingsSection";
import { ShortcutsSettingsSection } from "./sections/ShortcutsSettingsSection";
import { SoftwareUpdateSettingsSection } from "./sections/SoftwareUpdateSettingsSection";
import { TasksNotificationsSettingsSection } from "./sections/TasksNotificationsSettingsSection";

type Props = {
  project?: ProjectSummary;
  runtime?: RuntimeSummary;
  tools: ToolSummary[];
  busy: boolean;
  activeTab: SettingsTab;
  sidebarCollapsed: boolean;
  onActiveTabChange: (tab: SettingsTab) => void;
  onExitSettings: () => void;
  onStartRuntime: () => void;
  onStopRuntime: () => void;
  onRefreshTools: () => void;
  onStatusLite: () => void;
  onProjectsRootChanged?: (projects: ProjectSummary[], selectedProjectId?: string) => void;
  onResetInitialState?: () => void;
  onThemePreferenceChange?: (themePreference: SettingsPreferences["themePreference"]) => void;
  onOpenAgentSettings?: () => void;
  commands: Command[];
};

export function SettingsView({
  project,
  runtime,
  tools,
  busy,
  activeTab,
  sidebarCollapsed,
  onActiveTabChange,
  onExitSettings,
  onStartRuntime,
  onStopRuntime,
  onRefreshTools,
  onStatusLite,
  onProjectsRootChanged,
  onResetInitialState,
  onThemePreferenceChange,
  onOpenAgentSettings,
  commands,
}: Props) {
  const [prefs, setPref] = useSettingsPreferences();
  void tools;
  void sidebarCollapsed;
  void onExitSettings;
  void onStatusLite;
  const developerMode = useDeveloperModeState();
  const [developerOptionsUnlocked, setDeveloperOptionsUnlocked] = useState(false);
  const updateState = useAppUpdateUi(developerMode);
  const settingsPersistence = useSettingsPersistence();
  const pageScrollRef = useRef<HTMLDivElement | null>(null);
  const activeTabChangeSourceRef = useRef<"scroll" | null>(null);
  const activeGroup = useMemo(
    () => settingsTabGroups.find((group) => group.tabs.includes(activeTab)) ?? settingsTabGroups[0],
    [activeTab],
  );

  useEffect(() => {
    if (activeTabChangeSourceRef.current === "scroll") {
      activeTabChangeSourceRef.current = null;
      return;
    }

    const container = pageScrollRef.current;
    if (!container) return;
    window.requestAnimationFrame(() => {
      const element = document.getElementById(`settings-${activeTab}`);
      if (!element) {
        container.scrollTo({ top: 0, behavior: "auto" });
        return;
      }
      const containerRect = container.getBoundingClientRect();
      const sectionRect = element.getBoundingClientRect();
      const top = container.scrollTop + sectionRect.top - containerRect.top - 24;
      container.scrollTo({ top: Math.max(0, top), behavior: "auto" });
    });
  }, [activeGroup.id, activeTab]);

  const handleSettingsScroll = useCallback(() => {
    const container = pageScrollRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const anchorY = containerRect.top + Math.min(180, containerRect.height * 0.3);
    let nextTab: SettingsTab | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (const tabId of activeGroup.tabs) {
      const section = document.getElementById(`settings-${tabId}`);
      if (!section) continue;

      const sectionRect = section.getBoundingClientRect();
      if (sectionRect.top <= anchorY && sectionRect.bottom > anchorY) {
        nextTab = tabId;
        break;
      }

      if (sectionRect.bottom < containerRect.top || sectionRect.top > containerRect.bottom) {
        continue;
      }

      const distance = Math.abs(sectionRect.top - anchorY);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nextTab = tabId;
      }
    }

    if (nextTab && nextTab !== activeTab) {
      activeTabChangeSourceRef.current = "scroll";
      onActiveTabChange(nextTab);
    }
  }, [activeGroup.tabs, activeTab, onActiveTabChange]);
  const {
    windowMinimumDraft,
    setWindowMinimumDraft,
    applyWindowMinimumSizePreset,
    commitWindowMinimumSize,
  } = useWindowMinimumSizePreference({ prefs, setPref });
  const {
    makerRootSettings,
    makerRootDraft,
    makerRootNotice,
    setMakerRootDraft,
    saveMakerRoot,
  } = useMakerProjectsRootSettings({ onProjectsRootChanged });
  const {
    diagnosticExportState,
    developerLogCount,
    clearLogs,
    exportLogs,
    checkDesktopResources,
  } = useSettingsDiagnostics({ projectId: project?.id, logRetention: prefs.logRetention });
  const {
    resetInitialStateText,
    resetInitialStateNotice,
    setResetInitialStateText,
    resetInitialState,
  } = useResetInitialStateAction({ onResetInitialState });

  const handleSaveSettingsNow = async () => {
    try {
      await settingsPersistence.saveNow();
    } catch (error) {
      settingsPersistence.setState({
        status: "failed",
        message: "已临时应用，配置服务未连接：" + (error instanceof Error ? error.message : String(error)),
      });
    }
  };

  const handleResetSettingsDefaults = async () => {
    const confirmed = window.confirm("确定要把已接入的设置项恢复为默认值吗？");
    if (!confirmed) return;

    settingsPersistence.setState({ status: "saving-local", message: "正在写入本地配置..." });
    for (const key of Object.keys(defaultSettingsPreferences) as Array<keyof SettingsPreferences>) {
      writeLocalPreference(settingsPreferenceKeys[key], defaultSettingsPreferences[key]);
    }
    try {
      await settingsPersistence.saveNow();
    } catch (error) {
      settingsPersistence.setState({
        status: "failed",
        message: "已恢复前端默认值，配置服务未连接：" + (error instanceof Error ? error.message : String(error)),
      });
    }
  };


  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden bg-transparent">
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <SettingsPersistenceBar
            state={settingsPersistence.state}
            label={settingsPersistence.label}
            onResetDefaults={() => void handleResetSettingsDefaults()}
            onSaveNow={() => void handleSaveSettingsNow()}
          />
          <div className="min-h-0 flex-1 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeGroup.id}
                initial={{ opacity: 0, x: 18, filter: "blur(6px)" }}
                animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, x: -18, filter: "blur(6px)" }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                ref={pageScrollRef}
                onScroll={handleSettingsScroll}
                className="h-full min-h-0 overflow-y-auto px-12 pb-32 pt-12 scrollbar-thin"
              >
                <div className="mx-auto flex w-full max-w-4xl flex-col gap-12">
                  <div className="rounded-[22px] border border-border bg-surface-panel/65 px-5 py-4 shadow-sm">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                        <activeGroup.icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[18px] font-bold text-text">{activeGroup.label}</div>
                        <div className="mt-1 text-[13px] leading-relaxed text-text-muted">{activeGroup.description}</div>
                      </div>
                    </div>
                  </div>
                  {activeGroup.id === "foundation" ? (
                    <>
                      <GeneralSettingsSection
                        prefs={prefs}
                        setPref={setPref}
                        windowMinimumDraft={windowMinimumDraft}
                        setWindowMinimumDraft={setWindowMinimumDraft}
                        applyWindowMinimumSizePreset={applyWindowMinimumSizePreset}
                        commitWindowMinimumSize={commitWindowMinimumSize}
                      />
                      <ProjectWorkspaceSettingsSection
                        makerRootSettings={makerRootSettings}
                        makerRootDraft={makerRootDraft}
                        makerRootNotice={makerRootNotice}
                        setMakerRootDraft={setMakerRootDraft}
                        onSaveMakerRoot={() => void saveMakerRoot()}
                      />
                      <AppearanceSettingsSection
                        prefs={prefs}
                        setPref={setPref}
                        onThemePreferenceChange={onThemePreferenceChange}
                      />
                    </>
                  ) : null}
                  {activeGroup.id === "resource-generation" ? (
                    <>
                      <GenerationDefaultsSettingsSection prefs={prefs} setPref={setPref} />
                      <CanvasAssetsSettingsSection prefs={prefs} setPref={setPref} />
                      <TasksNotificationsSettingsSection prefs={prefs} setPref={setPref} />
                    </>
                  ) : null}
                  {activeGroup.id === "game-development" ? (
                    <>
                      <RuntimeSettingsSection
                        prefs={prefs}
                        setPref={setPref}
                        runtime={runtime}
                        busy={busy}
                        onStartRuntime={onStartRuntime}
                        onStopRuntime={onStopRuntime}
                        onRefreshTools={onRefreshTools}
                        onDeveloperUnlock={() => setDeveloperOptionsUnlocked(true)}
                      />
                    </>
                  ) : null}
                  {activeGroup.id === "system" ? (
                    <>
                      <SoftwareUpdateSettingsSection updateState={updateState} />
                      <ShortcutsSettingsSection commands={commands} />
                      <AdvancedDeveloperSettingsSection
                        prefs={prefs}
                        setPref={setPref}
                        developerOptionsUnlocked={developerOptionsUnlocked}
                        developerMode={developerMode}
                        developerLogCount={developerLogCount}
                        diagnosticExportState={diagnosticExportState}
                        resetInitialStateText={resetInitialStateText}
                        resetInitialStateNotice={resetInitialStateNotice}
                        setResetInitialStateText={setResetInitialStateText}
                        setDeveloperModeEnabled={setDeveloperModeEnabled}
                        onCheckDesktopResources={() => void checkDesktopResources()}
                        onExportLogs={() => void exportLogs()}
                        onClearLogs={() => void clearLogs()}
                        onOpenDesktopDevtools={() => void openDesktopDevtools()}
                        onResetInitialState={() => void resetInitialState()}
                      />
                    </>
                  ) : null}
                  {onOpenAgentSettings ? (
                    <div className="rounded-[18px] border border-brand/20 bg-brand/5 px-5 py-4 shadow-sm">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-text">Agent 设置</div>
                          <div className="mt-1 text-[12px] leading-relaxed text-text-muted">
                            打开独立 Agent UI 的通用、API 供应商、CLI 与 MCP 设置。
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenAgentSettings}
                          className="inline-flex shrink-0 items-center justify-center rounded-control border border-brand/25 bg-brand px-4 py-2 text-[12px] font-bold text-white shadow-sm transition-colors hover:bg-brand-strong"
                        >
                          打开 Agent 设置
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}



