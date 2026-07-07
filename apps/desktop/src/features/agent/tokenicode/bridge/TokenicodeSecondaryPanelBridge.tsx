import type { ReactNode } from "react";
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

export function registerTokenicodeSecondaryPanelExtension(extension: TokenicodeSecondaryPanelExtension | null) {
  activeExtension = extension;
  return () => {
    if (activeExtension === extension) activeExtension = null;
  };
}

export function getTokenicodeSecondaryPanelExtension() {
  return activeExtension;
}
