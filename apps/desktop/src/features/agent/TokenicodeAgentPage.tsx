import { useEffect, useMemo, useState } from "react";
import type { AgentPageState, ProjectSummary } from "../../api";
import { AppShell as TokenicodeUpstreamAppShell } from "./tokenicode/upstream/components/layout/AppShell";
import { Sidebar as TokenicodeUpstreamSidebar } from "./tokenicode/upstream/components/layout/Sidebar";
import { ChatPanel as TokenicodeUpstreamChatPanel } from "./tokenicode/upstream/components/chat/ChatPanel";
import { SecondaryPanel as TokenicodeUpstreamSecondaryPanel } from "./tokenicode/upstream/components/layout/SecondaryPanel";
import { CommandPalette as TokenicodeCommandPalette } from "./tokenicode/upstream/components/commands/CommandPalette";
import { SettingsPanel as TokenicodeSettingsPanel } from "./tokenicode/upstream/components/settings/SettingsPanel";
import { ImageLightbox as TokenicodeImageLightbox } from "./tokenicode/upstream/components/shared/ImageLightbox";
import { Toast as TokenicodeToast } from "./tokenicode/upstream/components/shared/Toast";
import { useSettingsStore as useTokenicodeSettingsStore } from "./tokenicode/upstream/stores/settingsStore";
import { TokenicodeAgentAdapter } from "./tokenicode/bridge/TokenicodeAgentAdapter";
import { TokenicodeGamePreviewSlot } from "./tokenicode/bridge/TokenicodeGamePreviewSlot";
import "./tokenicode/upstream/App.css";

const MAKER_PREVIEW_INSTANCE_EVENT = "taptap:maker-preview-instance";

type MakerPreviewInstanceState = {
  active: boolean;
  projectId?: string;
  muted: boolean;
};

export function TokenicodeAgentPage({
  project,
  page,
  theme,
}: {
  project?: ProjectSummary;
  page: AgentPageState;
  theme: "light" | "dark";
  onExit: () => void;
}) {
  const settingsOpen = useTokenicodeSettingsStore((state) => state.settingsOpen);
  const setWorkingDirectory = useTokenicodeSettingsStore((state) => state.setWorkingDirectory);
  const [makerPreviewInstance, setMakerPreviewInstance] = useState<MakerPreviewInstanceState>({
    active: false,
    muted: false,
  });
  const [previewManuallyHidden, setPreviewManuallyHidden] = useState(false);

  useEffect(() => {
    if (project?.rootPath) setWorkingDirectory(project.rootPath);
  }, [project?.rootPath, setWorkingDirectory]);

  useEffect(() => {
    function handleMakerPreviewInstance(event: Event) {
      const detail = (event as CustomEvent<Partial<MakerPreviewInstanceState>>).detail;
      setMakerPreviewInstance({
        active: Boolean(detail?.active),
        projectId: typeof detail?.projectId === "string" ? detail.projectId : undefined,
        muted: Boolean(detail?.muted),
      });
    }

    window.addEventListener(MAKER_PREVIEW_INSTANCE_EVENT, handleMakerPreviewInstance);
    return () => window.removeEventListener(MAKER_PREVIEW_INSTANCE_EVENT, handleMakerPreviewInstance);
  }, []);

  const agentPage = useMemo<AgentPageState>(() => ({
    ...page,
    preview: {
      active: makerPreviewInstance.active,
      hidden: previewManuallyHidden,
      muted: makerPreviewInstance.muted,
      projectId: makerPreviewInstance.projectId ?? project?.id,
    },
  }), [makerPreviewInstance.active, makerPreviewInstance.muted, makerPreviewInstance.projectId, page, previewManuallyHidden, project?.id]);

  return (
    <section
      className={`tokenicode-page tokenicode-root relative h-full min-h-0 w-full overflow-hidden bg-bg-primary text-text-primary ${theme === "dark" ? "dark" : ""}`}
      data-tokenicode-agent-page
      data-local-context-menu
      data-no-app-context-menu
    >
      <TokenicodeAgentAdapter project={project} page={agentPage} />
      <TokenicodeGamePreviewSlot
        projectName={project?.name}
        projectId={project?.id}
        makerProjectId={project?.makerProjectId}
        projectRoot={project?.rootPath}
        theme={theme}
        runtimeStatus={project?.runtime?.status ?? "idle"}
        pendingPreviewCount={0}
        onPreviewHiddenChange={setPreviewManuallyHidden}
      />
      <TokenicodeUpstreamAppShell
        sidebar={<TokenicodeUpstreamSidebar />}
        main={<TokenicodeUpstreamChatPanel />}
        secondary={<TokenicodeUpstreamSecondaryPanel />}
      />
      <TokenicodeCommandPalette />
      {settingsOpen ? <TokenicodeSettingsPanel /> : null}
      <TokenicodeImageLightbox />
      <TokenicodeToast />
    </section>
  );
}
