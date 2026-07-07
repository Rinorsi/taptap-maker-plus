import {
  AssistantRuntimeProvider,
  type AppendMessage,
  type ThreadMessageLike,
  useExternalStoreRuntime
} from "@assistant-ui/react";
import { useMemo } from "react";
import type { AgentActionPreviewRecord, AgentContextSnapshot, AgentMessageAttachmentInput, AgentMessageReferenceInput, AgentMessageIndex, AgentMessagePage, AgentMessageRecord, AgentPageState, AgentSessionRecord } from "../api";
import type { AgentWorkspaceTab } from "../types";
import { Thread } from "../assistant-ui/Thread";

export function AssistantUiChatSurface({
  activeSession,
  messages,
  messagePage,
  messageIndex,
  projectName,
  projectId,
  context,
  page,
  onSynced,
  onSendMessage,
  onStopGeneration,
  actionPreviews,
  onDecideActionPreview,
  onExecuteActionPreview,
  onLoadEarlierMessages,
  onLoadLaterMessages,
  onJumpToMessage,
  activeRunCount,
  pendingPreviewCount,
  error,
  showWelcome,
  onOpenWorkspaceTab,
}: {
  activeSession?: AgentSessionRecord;
  messages: AgentMessageRecord[];
  messagePage?: AgentMessagePage;
  messageIndex?: AgentMessageIndex;
  projectName?: string;
  projectId?: string;
  context?: AgentContextSnapshot;
  page: AgentPageState;
  onSynced: () => void;
  onSendMessage: (content: string, attachments?: AgentMessageAttachmentInput[], references?: AgentMessageReferenceInput[], attachmentSourceMessageId?: string, continueSourceMessageId?: string) => Promise<void>;
  onStopGeneration: () => void;
  actionPreviews: AgentActionPreviewRecord[];
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>;
  onExecuteActionPreview: (previewId: string) => void | Promise<void>;
  onLoadEarlierMessages: () => Promise<void>;
  onLoadLaterMessages: () => Promise<void>;
  onJumpToMessage: (messageId: string) => Promise<void>;
  activeRunCount: number;
  pendingPreviewCount: number;
  error: string;
  showWelcome: boolean;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
}) {
  const externalMessages = useMemo(() => toAssistantUiMessages(messages), [messages]);
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    messages: externalMessages,
    setMessages: () => undefined,
    isRunning: activeRunCount > 0,
    onNew: async (message: AppendMessage) => {
      const text = readAppendMessageText(message);
      if (!text) throw new Error("没有读取到用户输入。");
      await onSendMessage(text);
      await onSynced();
    },
    convertMessage: (message) => message
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread
        sessionId={activeSession?.id}
        messages={messages}
        messagePage={messagePage}
        messageIndex={messageIndex}
        projectName={projectName}
        context={context}
        projectId={activeSession?.projectId ?? projectId}
        activeRunCount={activeRunCount}
        pendingPreviewCount={pendingPreviewCount}
        error={error}
        showWelcome={showWelcome}
        onLoadEarlierMessages={onLoadEarlierMessages}
        onLoadLaterMessages={onLoadLaterMessages}
        onResendMessage={onSendMessage}
        onStopGeneration={onStopGeneration}
        actionPreviews={actionPreviews}
        onDecideActionPreview={onDecideActionPreview}
        onExecuteActionPreview={onExecuteActionPreview}
        onJumpToMessage={onJumpToMessage}
        onOpenWorkspaceTab={onOpenWorkspaceTab}
      />
    </AssistantRuntimeProvider>
  );
}

function toAssistantUiMessages(messages: AgentMessageRecord[]): ThreadMessageLike[] {
  const result: ThreadMessageLike[] = [];
  const filtered = messages.filter((message) => message.role !== "system" && (message.role !== "assistant" || message.content.trim()));
  for (let i = 0; i < filtered.length; i++) {
    const message = filtered[i];
    const prevMessage = result[result.length - 1];
    const prevContent = prevMessage?.content;
    const prevText = Array.isArray(prevContent) && prevContent.length > 0 && typeof prevContent[0] === "object" && "type" in prevContent[0] && prevContent[0].type === "text" ? prevContent[0].text : null;
    if (
      message.role === "assistant" &&
      prevMessage?.role === "assistant" &&
      prevText === message.content
    ) {
      continue;
    }
    result.push({
      id: message.id.trim() || `${message.sessionId}:${message.createdAt}:${message.role}:${i}`,
      role: message.role,
      content: [{ type: "text", text: message.content }]
    });
  }
  return result;
}

function readAppendMessageText(message: AppendMessage) {
  return message.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("\n")
    .trim();
}
