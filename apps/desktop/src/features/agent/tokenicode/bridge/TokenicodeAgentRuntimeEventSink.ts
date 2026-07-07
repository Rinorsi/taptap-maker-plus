import type { AgentActionPreviewRecord, AgentMessageRecord, AgentSessionEvent } from "../../api";
import { useChatStore, generateMessageId, type ActivityStatus, type ChatMessage, type SessionStatus, type TabSession } from "../upstream/stores/chatStore";
import { useSessionStore } from "../upstream/stores/sessionStore";
import { submitPendingTextViaTokenicodeAgentAdapter } from "./TokenicodeAgentSubmitBridge";
import { toTokenicodeChatMessages } from "./TokenicodeAgentMessageAdapter";

export function applyTokenicodeAgentSessionEvent(tabId: string, event: AgentSessionEvent) {
  useChatStore.getState().ensureTab(tabId);
  if (event.type === "connected") return;
  if (event.type === "status") {
    applyTokenicodeStatusEvent(tabId, event.state, event.verb);
    return;
  }
  if (event.type === "message_remove") {
    removeTokenicodeMessagesForAgentRecord(tabId, event.messageId);
    return;
  }
  if (event.type === "message_upsert") {
    upsertTokenicodeAgentMessage(tabId, event.message);
    return;
  }
  if (event.type === "action_preview_upsert") {
    upsertTokenicodeActionPreview(tabId, event.preview);
  }
}

function applyTokenicodeStatusEvent(
  tabId: string,
  state: "thinking" | "streaming" | "tool_executing" | "permission_pending" | "idle",
  verb?: string,
) {
  const tab = useChatStore.getState().getTab(tabId);
  const status: SessionStatus = state === "idle"
    ? (tab && (tab.messages.length > 0 || tab.partialText || tab.partialThinking) ? "completed" : "idle")
    : "running";
  const activityStatus: ActivityStatus = state === "thinking"
    ? { phase: "thinking" }
    : state === "streaming"
      ? { phase: "writing" }
      : state === "tool_executing"
        ? { phase: "tool", toolName: verb }
        : state === "permission_pending"
          ? { phase: "awaiting", toolName: verb }
          : { phase: "completed" };

  useChatStore.getState().setSessionStatus(tabId, status);
  useChatStore.getState().setActivityStatus(tabId, activityStatus);
  const sessionStore = useSessionStore.getState();
  const running = status === "running";
  if (sessionStore.isSessionRunning(tabId) !== running) sessionStore.setSessionRunning(tabId, running);
  if (state === "idle") drainPendingTokenicodeAgentMessages(tabId);
}

function drainPendingTokenicodeAgentMessages(tabId: string) {
  const pending = useChatStore.getState().shiftPendingMessage(tabId);
  const text = pending?.text.trim();
  if (!text) return;
  const pendingTurnMessageId = generateMessageId();
  useChatStore.getState().addMessage(tabId, {
    id: pendingTurnMessageId,
    role: "user",
    type: "text",
    content: text,
    timestamp: Date.now(),
  });
  useChatStore.getState().setSessionStatus(tabId, "running");
  useChatStore.getState().setActivityStatus(tabId, { phase: "thinking" });
  useChatStore.getState().setSessionMeta(tabId, {
    pendingTurnMessageId,
    pendingTurnInput: text,
    pendingTurnAttachments: [],
  });
  void submitPendingTextViaTokenicodeAgentAdapter(tabId, text);
}

function upsertTokenicodeAgentMessage(tabId: string, record: AgentMessageRecord) {
  const runtimeStatus = typeof record.metadata.runtimeStatus === "string" ? record.metadata.runtimeStatus : undefined;
  const isRunningAssistant = record.role === "assistant" && runtimeStatus === "running";
  const mappedMessages = toTokenicodeChatMessages([record]);
  const durableMessages = isRunningAssistant
    ? mappedMessages.filter((message) => message.type !== "text" && message.type !== "thinking")
    : mappedMessages;
  const thinkingText = isRunningAssistant && typeof record.metadata.thinkingText === "string"
    ? record.metadata.thinkingText
    : "";

  useChatStore.setState((state) => {
    const current = state.tabs.get(tabId);
    if (!current) return {};
    const optimisticTurnMessageId = current.sessionMeta.pendingTurnMessageId;
    const optimisticTurnInput = current.sessionMeta.pendingTurnInput?.trim();
    const shouldReplaceOptimisticUserTurn = record.role === "user"
      && Boolean(optimisticTurnMessageId)
      && optimisticTurnInput === record.content.trim();
    const currentMessagesWithoutReplacedTurn = shouldReplaceOptimisticUserTurn
      ? current.messages.filter((message) => message.id !== optimisticTurnMessageId)
      : current.messages;
    const currentMessagesWithPendingTurn = ensurePendingOptimisticUserTurn(
      currentMessagesWithoutReplacedTurn,
      current,
      record.role === "assistant",
    );
    const currentMessages = removeSealedPartialDuplicates(currentMessagesWithPendingTurn, durableMessages);
    const nextMessages = mergeTokenicodeMessagesForAgentRecord(currentMessages, record.id, durableMessages);
    const nextTab: TabSession = {
      ...current,
      messages: nextMessages,
      ...(shouldReplaceOptimisticUserTurn
        ? {
          sessionMeta: {
            ...current.sessionMeta,
            pendingTurnMessageId: undefined,
            pendingTurnInput: undefined,
            pendingTurnAttachments: undefined,
          },
        }
        : {}),
      ...(isRunningAssistant
        ? {
          isStreaming: true,
          partialText: record.content,
          partialThinking: thinkingText,
          sessionStatus: "running" as SessionStatus,
          activityStatus: record.content.trim().length > 0
            ? { phase: "writing" as const }
            : { phase: "thinking" as const },
        }
        : record.role === "assistant"
          ? {
            isStreaming: false,
            partialText: "",
            partialThinking: "",
          }
          : {}),
    };
    if (areTokenicodeTabsEquivalent(current, nextTab)) return {};
    const tabs = new Map(state.tabs);
    tabs.set(tabId, nextTab);
    return { tabs, sessionCache: tabs };
  });
}

function upsertTokenicodeActionPreview(tabId: string, preview: AgentActionPreviewRecord) {
  const mappedMessages = toTokenicodeChatMessages([], [preview]);
  useChatStore.setState((state) => {
    const current = state.tabs.get(tabId);
    if (!current) return {};
    const currentMessages = removeTokenicodeMessagesForActionPreview(current.messages, preview.id);
    const nextMessages = [...currentMessages, ...mappedMessages].sort((left, right) => left.timestamp - right.timestamp || left.id.localeCompare(right.id));
    const nextTab: TabSession = {
      ...current,
      messages: nextMessages,
    };
    if (areTokenicodeTabsEquivalent(current, nextTab)) return {};
    const tabs = new Map(state.tabs);
    tabs.set(tabId, nextTab);
    return { tabs, sessionCache: tabs };
  });
}

function ensurePendingOptimisticUserTurn(
  currentMessages: ChatMessage[],
  current: TabSession,
  beforeAssistantRecord: boolean,
) {
  const pendingTurnMessageId = current.sessionMeta.pendingTurnMessageId;
  const pendingTurnInput = current.sessionMeta.pendingTurnInput?.trim();
  if (!beforeAssistantRecord || !pendingTurnMessageId || !pendingTurnInput) return currentMessages;
  if (currentMessages.some((message) => message.id === pendingTurnMessageId)) return currentMessages;
  if (currentMessages.some((message) => message.role === "user" && message.content.trim() === pendingTurnInput)) return currentMessages;
  const pendingAttachments = current.sessionMeta.pendingTurnAttachments;
  const attachments = pendingAttachments && pendingAttachments.length > 0
    ? pendingAttachments.map((file) => ({
      name: file.name,
      path: file.path,
      isImage: file.isImage,
      preview: file.preview,
    }))
    : undefined;
  return [
    ...currentMessages,
    {
      id: pendingTurnMessageId,
      role: "user" as const,
      type: "text" as const,
      content: pendingTurnInput,
      timestamp: Date.now(),
      attachments,
    },
  ];
}

function removeSealedPartialDuplicates(currentMessages: ChatMessage[], nextMessages: ChatMessage[]) {
  const nextAssistantText = new Set(
    nextMessages
      .filter((message) => message.role === "assistant" && message.type === "text")
      .map((message) => message.content.trim())
      .filter(Boolean),
  );
  if (nextAssistantText.size === 0) return currentMessages;
  return currentMessages.filter((message) => {
    if (!message.id.startsWith("sealed-partial:")) return true;
    if (message.role !== "assistant" || message.type !== "text") return true;
    return !nextAssistantText.has(message.content.trim());
  });
}

function mergeTokenicodeMessagesForAgentRecord(
  currentMessages: ChatMessage[],
  recordId: string,
  nextMessages: ChatMessage[],
) {
  const withoutRecord = currentMessages.filter((message) => !isTokenicodeMessageForAgentRecord(message, recordId));
  return [...withoutRecord, ...nextMessages].sort((left, right) => left.timestamp - right.timestamp || left.id.localeCompare(right.id));
}

function removeTokenicodeMessagesForAgentRecord(tabId: string, recordId: string) {
  useChatStore.setState((state) => {
    const current = state.tabs.get(tabId);
    if (!current) return {};
    const nextMessages = current.messages.filter((message) => !isTokenicodeMessageForAgentRecord(message, recordId));
    if (nextMessages.length === current.messages.length) return {};
    const tabs = new Map(state.tabs);
    tabs.set(tabId, { ...current, messages: nextMessages });
    return { tabs, sessionCache: tabs };
  });
}

function removeTokenicodeMessagesForActionPreview(messages: ChatMessage[], previewId: string) {
  return messages.filter((message) => !isTokenicodeMessageForActionPreview(message, previewId));
}

function isTokenicodeMessageForActionPreview(message: ChatMessage, previewId: string) {
  return message.id === `action-preview:${previewId}:tool`
    || message.id === `action-preview:${previewId}:tool-preview`
    || message.id === `action-preview:${previewId}:permission`;
}

function isTokenicodeMessageForAgentRecord(message: ChatMessage, recordId: string) {
  return message.id === recordId
    || message.id === `${recordId}:thinking`
    || message.id.startsWith(`${recordId}:permission:`)
    || message.id.startsWith(`${recordId}:tool:`)
    || message.id.startsWith(`${recordId}:tool-result:`);
}

function areTokenicodeTabsEquivalent(left: TabSession, right: TabSession) {
  return left.isStreaming === right.isStreaming
    && left.partialText === right.partialText
    && left.partialThinking === right.partialThinking
    && left.sessionStatus === right.sessionStatus
    && areActivityStatusesEqual(left.activityStatus, right.activityStatus)
    && areChatMessagesEqual(left.messages, right.messages);
}

function areActivityStatusesEqual(left: ActivityStatus, right: ActivityStatus) {
  return left.phase === right.phase && left.toolName === right.toolName;
}

function areChatMessagesEqual(left: ChatMessage[], right: ChatMessage[]) {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (JSON.stringify(left[index]) !== JSON.stringify(right[index])) return false;
  }
  return true;
}
