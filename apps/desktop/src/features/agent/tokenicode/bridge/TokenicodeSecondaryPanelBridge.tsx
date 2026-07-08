import { useSyncExternalStore, type ReactNode } from "react";
import type { SecondaryPanelTab } from "../upstream/stores/settingsStore";

type TokenicodeSecondaryPanelExtension = {
  tab: {
    id: SecondaryPanelTab;
    labelKey: string;
    vb: string;
    d: string[];
  };
  content: ReactNode;
  actions?: ReactNode;
};

let activeExtension: TokenicodeSecondaryPanelExtension | null = null;
const listeners = new Set<() => void>();
type TokenicodeSecondaryPanelExtensionSnapshot = {
  extension: TokenicodeSecondaryPanelExtension | null;
  revision: number;
};

let activeSnapshot: TokenicodeSecondaryPanelExtensionSnapshot = {
  extension: activeExtension,
  revision: 0,
};

function emitTokenicodeSecondaryPanelExtensionChange() {
  activeSnapshot = {
    extension: activeExtension,
    revision: activeSnapshot.revision + 1,
  };
  for (const listener of listeners) listener();
}

export function registerTokenicodeSecondaryPanelExtension(extension: TokenicodeSecondaryPanelExtension | null) {
  activeExtension = extension;
  emitTokenicodeSecondaryPanelExtensionChange();
  return () => {
    if (activeExtension === extension) {
      activeExtension = null;
      emitTokenicodeSecondaryPanelExtensionChange();
    }
  };
}

export function getTokenicodeSecondaryPanelExtension() {
  return activeExtension;
}

function getTokenicodeSecondaryPanelExtensionSnapshot() {
  return activeSnapshot;
}

export function notifyTokenicodeSecondaryPanelExtensionChanged() {
  emitTokenicodeSecondaryPanelExtensionChange();
}

export function subscribeTokenicodeSecondaryPanelExtension(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTokenicodeSecondaryPanelExtension() {
  return useSyncExternalStore(
    subscribeTokenicodeSecondaryPanelExtension,
    getTokenicodeSecondaryPanelExtensionSnapshot,
    getTokenicodeSecondaryPanelExtensionSnapshot,
  ).extension;
}
