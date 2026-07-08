import { useEffect, useMemo, useRef, useState } from "react";
import { Gamepad2 } from "lucide-react";
import type { RuntimeStatus } from "../../../../api";
import {
  notifyTokenicodeSecondaryPanelExtensionChanged,
  registerTokenicodeSecondaryPanelExtension,
} from "./TokenicodeSecondaryPanelBridge";
import { TokenicodeSecondaryPanel } from "./PreviewSecondaryPanel";
import { useSettingsStore } from "../upstream/stores/settingsStore";

export function TokenicodeGamePreviewSlot({
  projectName,
  projectId,
  makerProjectId,
  projectRoot,
  theme,
  runtimeStatus,
  pendingPreviewCount,
  onPreviewHiddenChange,
}: {
  projectName?: string;
  projectId?: string;
  makerProjectId?: string;
  projectRoot?: string;
  theme: "light" | "dark";
  runtimeStatus: RuntimeStatus;
  pendingPreviewCount: number;
  onPreviewHiddenChange?: (hidden: boolean) => void;
}) {
  const [registered, setRegistered] = useState(0);
  const [reloadSignal] = useState(0);
  const [hideSignal] = useState(0);
  const contentRef = useRef<React.ReactNode>(null);
  const content = useMemo(() => (
    <TokenicodeSecondaryPanel
      projectName={projectName}
      projectId={projectId}
      makerProjectId={makerProjectId}
      projectRoot={projectRoot}
      theme={theme}
      runtimeStatus={runtimeStatus}
      pendingPreviewCount={pendingPreviewCount}
      reloadSignal={reloadSignal}
      hideSignal={hideSignal}
      onPreviewHiddenChange={onPreviewHiddenChange}
    />
  ), [hideSignal, makerProjectId, onPreviewHiddenChange, pendingPreviewCount, projectId, projectName, projectRoot, reloadSignal, runtimeStatus, theme]);

  useEffect(() => {
    contentRef.current = content;
    if (registered > 0) notifyTokenicodeSecondaryPanelExtensionChanged();
  }, [content, registered]);

  useEffect(() => {
    contentRef.current = content;
    const unregister = registerTokenicodeSecondaryPanelExtension({
      tab: {
        id: "gamePreview",
        labelKey: "游戏预览",
        vb: "0 0 24 24",
        d: ["M6 9h12a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-1.5a2 2 0 0 1-1.6-.8L13.8 17h-3.6l-1.1 1.2a2 2 0 0 1-1.6.8H6a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Z", "M8 12v4M6 14h4M16.5 13.5h.01M18.5 15.5h.01"],
      },
      get content() {
        return contentRef.current;
      },
      actions: null,
    });
    setRegistered((value) => value + 1);
    return unregister;
  }, []);

  useEffect(() => {
    const settings = useSettingsStore.getState();
    if (!settings.secondaryPanelOpen) settings.toggleSecondaryPanel();
    if (settings.secondaryPanelTab !== "gamePreview") settings.setSecondaryTab("gamePreview");
  }, [registered]);

  return null;
}

export function GamePreviewTabIcon() {
  return <Gamepad2 className="h-3.5 w-3.5" />;
}
