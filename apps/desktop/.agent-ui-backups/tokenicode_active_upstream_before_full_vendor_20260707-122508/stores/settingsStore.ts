export type SessionMode = "ask" | "plan" | "code" | "bypass";
export type ThinkingLevel = "off" | "low" | "medium" | "high" | "max";
export type SecondaryPanelTab = "files" | "agents" | "settings" | "skills";
export type PermissionMode = "acceptEdits" | "default" | "plan" | "bypassPermissions";
export type Locale = "zh" | "en";

export const MODEL_OPTIONS = [
  { id: "gpt-5.5", short: "GPT-5.5" },
  { id: "codex", short: "Codex" },
];

export function mapSessionModeToPermissionMode(mode: SessionMode): PermissionMode {
  if (mode === "plan") return "plan";
  if (mode === "bypass") return "bypassPermissions";
  if (mode === "code") return "acceptEdits";
  return "default";
}

export function setSessionModeLocal(mode: SessionMode) {
  settingsSnapshot.sessionMode = mode;
}

interface SettingsState {
  sidebarOpen: boolean;
  secondaryPanelOpen: boolean;
  secondaryPanelWidth: number;
  sidebarWidth: number;
  agentPanelOpen: boolean;
  sessionMode: SessionMode;
  workingDirectory: string;
  directoryMissing: boolean;
  selectedModel: string;
  thinkingLevel: ThinkingLevel;
  setupCompleted: boolean;
  aiAvatarUrl: string;
  userAvatarUrl: string;
  userDisplayName: string;
  locale: Locale;
  toggleSidebar: () => void;
  toggleSecondaryPanel: () => void;
  toggleAgentPanel: () => void;
  setSecondaryTab: (tab: SecondaryPanelTab) => void;
  setWorkingDirectory: (path: string) => void;
  setSessionMode: (mode: SessionMode) => void;
}

let settingsSnapshot: SettingsState = {
  sidebarOpen: true,
  secondaryPanelOpen: true,
  secondaryPanelWidth: 420,
  sidebarWidth: 260,
  agentPanelOpen: false,
  sessionMode: "code",
  workingDirectory: "",
  directoryMissing: false,
  selectedModel: "gpt-5.5",
  thinkingLevel: "high",
  setupCompleted: true,
  aiAvatarUrl: "",
  userAvatarUrl: "",
  userDisplayName: "你",
  locale: "zh",
  toggleSidebar: () => undefined,
  toggleSecondaryPanel: () => undefined,
  toggleAgentPanel: () => undefined,
  setSecondaryTab: () => undefined,
  setWorkingDirectory: (path) => {
    settingsSnapshot.workingDirectory = path;
  },
  setSessionMode: (mode) => {
    settingsSnapshot.sessionMode = mode;
  },
};

export function installSettingsStoreBridge(nextSnapshot: Partial<SettingsState>) {
  settingsSnapshot = { ...settingsSnapshot, ...nextSnapshot };
}

export const useSettingsStore = Object.assign(
  function useSettingsStore<T>(selector: (state: SettingsState) => T): T {
    return selector(settingsSnapshot);
  },
  {
    getState(): SettingsState {
      return settingsSnapshot;
    },
  },
);
