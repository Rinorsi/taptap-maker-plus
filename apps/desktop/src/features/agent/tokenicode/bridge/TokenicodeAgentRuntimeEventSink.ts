import type { AgentActionPreviewRecord, AgentMessageRecord, AgentSessionEvent } from "../../api";
import { useChatStore, generateMessageId, type ActivityStatus, type ChatMessage, type SessionStatus, type TabSession } from "../upstream/stores/chatStore";
import { useSessionStore } from "../upstream/stores/sessionStore";
import { submitPendingTextViaTokenicodeAgentAdapter } from "./TokenicodeAgentSubmitBridge";
import { stripMakerAgentActionBlocksForPartial, toTokenicodeChatMessages } from "./TokenicodeAgentMessageAdapter";

const pendingIdleStatusTimers = new Map<string, number>();
const runtimeFailureArrivalTimestamps = new Map<string, number>();
const runtimeReconnectArrivalTimestamps = new Map<string, number>();
const pendingErrorDrainTimers = new Map<string, number>();
const IDLE_STATUS_DEBOUNCE_MS = 180;
const ERROR_PENDING_DRAIN_DELAY_MS = 3000;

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
    cancelPendingIdleStatus(tabId);
    upsertTokenicodeAgentMessage(tabId, event.message);
    return;
  }
  if (event.type === "action_preview_upsert") {
    cancelPendingIdleStatus(tabId);
    upsertTokenicodeActionPreview(tabId, event.preview);
  }
}

function applyTokenicodeStatusEvent(
  tabId: string,
  state: "thinking" | "streaming" | "tool_executing" | "permission_pending" | "idle",
  verb?: string,
) {
  if (state === "idle") {
    scheduleIdleStatus(tabId);
    return;
  }
  const current = useChatStore.getState().getTab(tabId);
  if (current?.sessionStatus === "error") return;
  cancelPendingIdleStatus(tabId);
  cancelPendingErrorDrain(tabId);
  applyTokenicodeActiveStatusEvent(tabId, state, verb);
}

function applyTokenicodeActiveStatusEvent(
  tabId: string,
  state: "thinking" | "streaming" | "tool_executing" | "permission_pending",
  verb?: string,
) {
  const status: SessionStatus = "running";
  const normalizedVerb = normalizeActivityVerb(state, verb);
  const activityStatus: ActivityStatus = state === "thinking"
    ? { phase: "thinking", toolName: normalizedVerb }
    : state === "streaming"
      ? { phase: "writing" }
      : state === "tool_executing"
        ? { phase: "tool", toolName: verb }
        : { phase: "awaiting", toolName: normalizedVerb };

  useChatStore.getState().setSessionStatus(tabId, status);
  useChatStore.getState().setActivityStatus(tabId, activityStatus);
  const sessionStore = useSessionStore.getState();
  if (!sessionStore.isSessionRunning(tabId)) sessionStore.setSessionRunning(tabId, true);
}

function normalizeActivityVerb(
  state: "thinking" | "streaming" | "tool_executing" | "permission_pending",
  verb?: string,
) {
  const text = verb?.trim();
  if (!text) return undefined;
  if (state === "thinking" && (/^thinking$/i.test(text) || text === "Agent 正在思考")) return undefined;
  if (state === "permission_pending") return "自动放行中~";
  return text;
}

function scheduleIdleStatus(tabId: string) {
  cancelPendingIdleStatus(tabId);
  const timer = window.setTimeout(() => {
    pendingIdleStatusTimers.delete(tabId);
    applyTokenicodeIdleStatusEvent(tabId);
  }, IDLE_STATUS_DEBOUNCE_MS);
  pendingIdleStatusTimers.set(tabId, timer);
}

function cancelPendingIdleStatus(tabId: string) {
  const timer = pendingIdleStatusTimers.get(tabId);
  if (!timer) return;
  window.clearTimeout(timer);
  pendingIdleStatusTimers.delete(tabId);
}

function cancelPendingErrorDrain(tabId: string) {
  const timer = pendingErrorDrainTimers.get(tabId);
  if (!timer) return;
  window.clearTimeout(timer);
  pendingErrorDrainTimers.delete(tabId);
}

function applyTokenicodeIdleStatusEvent(tabId: string) {
  const tab = useChatStore.getState().getTab(tabId);
  const status: SessionStatus = tab?.sessionStatus === "error"
    ? "error"
    : tab && (tab.messages.length > 0 || tab.partialText || tab.partialThinking)
      ? "completed"
      : "idle";
  const activityStatus: ActivityStatus = status === "error" ? { phase: "error" } : { phase: "completed" };

  useChatStore.getState().setSessionStatus(tabId, status);
  useChatStore.getState().setActivityStatus(tabId, activityStatus);
  const sessionStore = useSessionStore.getState();
  if (sessionStore.isSessionRunning(tabId)) sessionStore.setSessionRunning(tabId, false);
  if (status === "error") {
    schedulePendingDrainAfterError(tabId);
    return;
  }
  drainPendingTokenicodeAgentMessages(tabId);
}

function schedulePendingDrainAfterError(tabId: string) {
  const existing = pendingErrorDrainTimers.get(tabId);
  if (existing) window.clearTimeout(existing);
  const timer = window.setTimeout(() => {
    pendingErrorDrainTimers.delete(tabId);
    const tab = useChatStore.getState().getTab(tabId);
    if (tab?.sessionStatus !== "error") return;
    drainPendingTokenicodeAgentMessages(tabId);
  }, ERROR_PENDING_DRAIN_DELAY_MS);
  pendingErrorDrainTimers.set(tabId, timer);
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
  useChatStore.getState().setActivityStatus(tabId, { phase: "idle" });
  useChatStore.getState().setSessionMeta(tabId, {
    pendingTurnMessageId,
    pendingTurnInput: text,
    pendingTurnAttachments: [],
  });
  void submitPendingTextViaTokenicodeAgentAdapter(tabId, text);
}

function upsertTokenicodeAgentMessage(tabId: string, record: AgentMessageRecord) {
  const runtimeStatus = typeof record.metadata.runtimeStatus === "string" ? record.metadata.runtimeStatus : undefined;
  const isRuntimeFailure = runtimeStatus === "failed" || record.metadata.runtimeError === true;
  const isReconnectStatus = runtimeStatus === "running" && typeof record.metadata.runtimeReconnectAttempt === "number";
  const isRunningAssistant = record.role === "assistant" && runtimeStatus === "running";
  const mappedMessages = toTokenicodeChatMessages([record]).map((message) => {
    if (isRuntimeFailure) return { ...message, timestamp: runtimeEventArrivalTimestamp(runtimeFailureArrivalTimestamps, tabId, record.id) };
    if (isReconnectStatus) return { ...message, timestamp: runtimeEventArrivalTimestamp(runtimeReconnectArrivalTimestamps, tabId, record.id) };
    return message;
  });
  const durableMessages = isRunningAssistant
    ? mappedMessages.filter((message) => message.type !== "text" && message.type !== "thinking")
    : mappedMessages;
  const thinkingText = isRunningAssistant && typeof record.metadata.thinkingText === "string"
    ? record.metadata.thinkingText
    : "";
  const partialText = isReconnectStatus ? "" : stripMakerAgentActionBlocksForPartial(record.content);
  const reconnectStage = isReconnectStatus ? readMetadataString(record.metadata, "runtimeStage") : undefined;

  useChatStore.setState((state) => {
    const current = state.tabs.get(tabId);
    if (!current) return {};
    const optimisticTurnMessageId = current.sessionMeta.pendingTurnMessageId;
    const optimisticTurnInput = current.sessionMeta.pendingTurnInput?.trim();
    const shouldReplaceOptimisticUserTurn = record.role === "user"
      && Boolean(optimisticTurnMessageId)
      && optimisticTurnInput === record.content.trim();
    const optimisticTurnMessage = shouldReplaceOptimisticUserTurn
      ? current.messages.find((message) => message.id === optimisticTurnMessageId)
      : undefined;
    const durableMessagesWithStableTurnOrder = optimisticTurnMessage
      ? durableMessages.map((message) => (
        message.role === "user" && message.content.trim() === optimisticTurnInput
          ? { ...message, timestamp: optimisticTurnMessage.timestamp }
          : message
      ))
      : durableMessages;
    const currentMessagesWithoutReplacedTurn = shouldReplaceOptimisticUserTurn
      ? current.messages.filter((message) => message.id !== optimisticTurnMessageId)
      : current.messages;
    const currentMessagesWithPendingTurn = ensurePendingOptimisticUserTurn(
      currentMessagesWithoutReplacedTurn,
      current,
      record.role === "assistant",
    );
    const durableMessagesForTurn = isRuntimeFailure
      ? anchorRuntimeFailureMessagesAfterLatestUser(durableMessagesWithStableTurnOrder, currentMessagesWithPendingTurn)
      : record.role === "assistant"
        ? anchorAssistantMessagesAfterLatestUser(durableMessagesWithStableTurnOrder, currentMessagesWithPendingTurn)
      : durableMessagesWithStableTurnOrder;
    const currentMessages = removeSealedPartialDuplicates(currentMessagesWithPendingTurn, durableMessagesForTurn);
    const nextMessages = mergeTokenicodeMessagesForAgentRecord(currentMessages, record.id, durableMessagesForTurn);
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
          partialText,
          partialThinking: thinkingText,
          sessionStatus: "running" as SessionStatus,
          activityStatus: isReconnectStatus
            ? { phase: "thinking" as const, toolName: reconnectStage }
            : partialText.trim()
              ? { phase: "writing" as const }
              : { phase: "thinking" as const },
        }
        : isRuntimeFailure
          ? {
            isStreaming: false,
            partialText: "",
            partialThinking: "",
            sessionStatus: "error" as SessionStatus,
            activityStatus: { phase: "error" as const },
            sessionMeta: {
              ...current.sessionMeta,
              pendingTurnMessageId: undefined,
              pendingTurnInput: undefined,
              pendingTurnAttachments: undefined,
            },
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

function runtimeEventArrivalTimestamp(store: Map<string, number>, tabId: string, recordId: string) {
  const key = `${tabId}:${recordId}`;
  const existing = store.get(key);
  if (existing) return existing;
  const arrivedAt = Date.now();
  store.set(key, arrivedAt);
  return arrivedAt;
}

function readMetadataString(metadata: Record<string, unknown>, key: string) {
  const value = metadata[key];
  return typeof value === "string" ? value : undefined;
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

function anchorRuntimeFailureMessagesAfterLatestUser(nextMessages: ChatMessage[], currentMessages: ChatMessage[]) {
  const latestUserTimestamp = currentMessages
    .filter((message) => message.role === "user")
    .reduce((latest, message) => Math.max(latest, message.timestamp), 0);
  if (!latestUserTimestamp) return nextMessages;
  return nextMessages.map((message) => (
    message.commandType === "error"
      ? { ...message, timestamp: Math.max(message.timestamp, latestUserTimestamp + 0.001) }
      : message
  ));
}

function anchorAssistantMessagesAfterLatestUser(nextMessages: ChatMessage[], currentMessages: ChatMessage[]) {
  const latestUserTimestamp = currentMessages
    .filter((message) => message.role === "user")
    .reduce((latest, message) => Math.max(latest, message.timestamp), 0);
  if (!latestUserTimestamp) return nextMessages;
  let offset = 0;
  return nextMessages.map((message) => {
    if (message.role !== "assistant") return message;
    offset += 0.001;
    return { ...message, timestamp: Math.max(message.timestamp, latestUserTimestamp + offset) };
  });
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
    || message.id === `action-preview:${previewId}:file-change`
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
