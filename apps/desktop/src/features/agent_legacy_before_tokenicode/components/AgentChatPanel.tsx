import { useEffect, useState } from "react";
import type { AgentActionPreviewRecord, AgentContextSnapshot, AgentMessageAttachmentInput, AgentMessageReferenceInput, AgentMessageIndex, AgentMessagePage, AgentMessageRecord, AgentPageState, AgentSessionRecord } from "../api";
import type { AgentWorkspaceTab } from "../types";
import { TokenicodeChatSurface } from "../tokenicode/TokenicodeChatSurface";
import { AgentDebugConversationGallery } from "./AgentDebugConversationGallery";

function readDebugGalleryEnabled() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("agentUiDebug") === "1";
}

export function AgentChatPanel({
  projectName,
  projectId,
  context,
  page,
  activeSession,
  messages,
  messagePage,
  messageIndex,
  actionPreviews,
  loading,
  onDecideActionPreview,
  onExecuteActionPreview,
  onSynced,
  onSendMessage,
  onStopGeneration,
  onLoadEarlierMessages,
  onLoadLaterMessages,
  onJumpToMessage,
  pendingPreviewCount,
  activeRunCount,
  error,
  showWelcome,
  onOpenWorkspaceTab,
}: {
  projectName?: string;
  projectId?: string;
  context?: AgentContextSnapshot;
  page: AgentPageState;
  activeSession?: AgentSessionRecord;
  messages: AgentMessageRecord[];
  messagePage?: AgentMessagePage;
  messageIndex?: AgentMessageIndex;
  actionPreviews: AgentActionPreviewRecord[];
  loading: boolean;
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>;
  onExecuteActionPreview: (previewId: string) => void | Promise<void>;
  onSynced: () => void;
  onSendMessage: (content: string, attachments?: AgentMessageAttachmentInput[], references?: AgentMessageReferenceInput[], attachmentSourceMessageId?: string, continueSourceMessageId?: string, replaceFromMessageId?: string) => Promise<void>;
  onStopGeneration: () => void;
  onLoadEarlierMessages: () => Promise<void>;
  onLoadLaterMessages: () => Promise<void>;
  onJumpToMessage: (messageId: string) => Promise<void>;
  pendingPreviewCount: number;
  activeRunCount: number;
  error: string;
  showWelcome: boolean;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
}) {
  const [debugGalleryEnabled, setDebugGalleryEnabled] = useState(readDebugGalleryEnabled);

  useEffect(() => {
    const syncDebugGalleryEnabled = () => setDebugGalleryEnabled(readDebugGalleryEnabled());
    window.addEventListener("popstate", syncDebugGalleryEnabled);
    window.addEventListener("taptap:agent-ui-debug-change", syncDebugGalleryEnabled);
    return () => {
      window.removeEventListener("popstate", syncDebugGalleryEnabled);
      window.removeEventListener("taptap:agent-ui-debug-change", syncDebugGalleryEnabled);
    };
  }, []);

  if (debugGalleryEnabled) {
    return (
      <aside className="relative flex h-full min-h-0 flex-col bg-transparent">
        <AgentDebugConversationGallery />
      </aside>
    );
  }

  return (
    <aside className="flex h-full min-h-0 flex-col bg-transparent relative">
      <div className="min-h-0 flex-1 overflow-hidden relative">
        <TokenicodeChatSurface
          activeSession={activeSession}
          messages={messages}
          projectName={projectName}
          context={context}
          messagePage={messagePage}
          messageIndex={messageIndex}
          projectId={projectId}
          page={page}
          onSynced={onSynced}
          onSendMessage={onSendMessage}
          onStopGeneration={onStopGeneration}
          actionPreviews={actionPreviews}
          onDecideActionPreview={onDecideActionPreview}
          onExecuteActionPreview={onExecuteActionPreview}
          onLoadEarlierMessages={onLoadEarlierMessages}
          onLoadLaterMessages={onLoadLaterMessages}
          onJumpToMessage={onJumpToMessage}
          activeRunCount={activeRunCount}
          pendingPreviewCount={pendingPreviewCount}
          error={error}
          showWelcome={showWelcome}
          onOpenWorkspaceTab={onOpenWorkspaceTab}
        />
      </div>
    </aside>
  );
}
