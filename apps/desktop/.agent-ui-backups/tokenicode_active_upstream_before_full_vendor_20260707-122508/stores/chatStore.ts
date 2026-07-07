export interface QuestionOption {
  label: string;
  description?: string;
}

export interface UserQuestion {
  question: string;
  header?: string;
  options: QuestionOption[];
  multiSelect?: boolean;
}

export interface TodoItem {
  content: string;
  status: "pending" | "in_progress" | "completed";
  activeForm?: string;
}

export interface MessageAttachment {
  name: string;
  path: string;
  isImage: boolean;
  preview?: string;
}

export type InteractionState = "pending" | "sending" | "resolved" | "failed" | "expired";

export interface PermissionRequestData {
  requestId: string;
  toolName: string;
  input: Record<string, unknown>;
  description?: string;
  toolUseId?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  type: "text" | "tool_use" | "thinking" | "tool_result" | "permission" | "plan" | "plan_review" | "question" | "todo";
  content: string;
  toolName?: string;
  toolInput?: any;
  toolResult?: string;
  toolResultContent?: any;
  toolCompleted?: boolean;
  isPartial?: boolean;
  timestamp: number;
  permissionTool?: string;
  permissionDescription?: string;
  resolved?: boolean;
  interactionState?: InteractionState;
  interactionError?: string;
  permissionData?: PermissionRequestData;
  planItems?: string[];
  planContent?: string;
  questions?: UserQuestion[];
  todoItems?: TodoItem[];
  attachments?: MessageAttachment[];
  commandType?: "mode" | "model-switch" | "info" | "help" | "action" | "error" | "processing";
  commandData?: Record<string, any>;
  commandStartTime?: number;
  commandCompleted?: boolean;
  subAgentDepth?: number;
  checkpointUuid?: string;
  owner?: {
    tabId: string;
    stdinId: string;
  };
}

export type SessionStatus = "idle" | "running" | "reconnecting" | "stopping" | "stopped" | "completed" | "error";

export function isSessionBusy(status: SessionStatus | undefined): boolean {
  return status === "running" || status === "reconnecting" || status === "stopping";
}

export type ActivityPhase = "idle" | "thinking" | "writing" | "tool" | "awaiting" | "completed" | "error" | "reconnecting";

export interface ActivityStatus {
  phase: ActivityPhase;
  toolName?: string;
}

export interface PendingUserMessage {
  text: string;
  enqueueConfigHash?: string;
  enqueueStdinId?: string;
  enqueueAt?: number;
}

export interface SessionMeta {
  model?: string;
  cost?: number;
  duration?: number;
  turns?: number;
  sessionId?: string;
  stdinId?: string;
  stdinReady?: boolean;
  pendingReadyMessage?: {
    stdinId: string;
    text: string;
  };
  cwdSnapshot?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalInputTokens?: number;
  totalOutputTokens?: number;
  turnStartTime?: number;
  lastProgressAt?: number;
  pendingTurnMessageId?: string;
  pendingTurnInput?: string;
  interruptedAssistantText?: string;
  [key: string]: unknown;
}

export interface TabSession {
  tabId: string;
  messages: ChatMessage[];
  isStreaming: boolean;
  partialText: string;
  partialThinking: string;
  sessionStatus: SessionStatus;
  sessionMeta: SessionMeta;
  activityStatus: ActivityStatus;
  inputDraft: string;
  pendingAttachments: any[];
  pendingUserMessages: PendingUserMessage[];
  lastAccessedAt: number;
}

let messageCounter = 0;

export function generateMessageId(): string {
  messageCounter += 1;
  return `msg_${Date.now()}_${messageCounter}`;
}

const EMPTY_TAB: TabSession = {
  tabId: "",
  messages: [],
  isStreaming: false,
  partialText: "",
  partialThinking: "",
  sessionStatus: "idle",
  sessionMeta: {},
  activityStatus: { phase: "idle" },
  inputDraft: "",
  pendingAttachments: [],
  pendingUserMessages: [],
  lastAccessedAt: 0,
};

export type ChatTabStoreBridge = {
  tabs: Map<string, TabSession>;
  useActiveTab<T>(selector: (tab: TabSession) => T): T;
  getActiveTabState(): TabSession;
  addMessage(tabId: string, message: ChatMessage): void;
  updateMessage(tabId: string, id: string, updates: Partial<ChatMessage>): void;
  setSessionMeta(tabId: string, updates: Partial<SessionMeta> & Record<string, any>): void;
  saveToCache(tabId: string): void;
  restoreFromCache?(tabId: string): boolean;
  clearMessages?(tabId: string): void;
  resetTab?(tabId: string): void;
  removeFromCache?(tabId: string): void;
  setInteractionState(tabId: string, msgId: string, state: InteractionState, error?: string): void;
  setSessionStatus(tabId: string, status: SessionStatus): void;
  setActivityStatus(tabId: string, status: ActivityStatus): void;
  setInputDraft(tabId: string, text: string): void;
  ensureTab(tabId: string): void;
  getTab(tabId: string): TabSession | undefined;
};

let bridge: ChatTabStoreBridge | undefined;

export function installChatStoreBridge(nextBridge: ChatTabStoreBridge) {
  bridge = nextBridge;
}

function requireBridge() {
  if (!bridge) throw new Error("TOKENICODE chatStore bridge is not installed.");
  return bridge;
}

export function useActiveTab<T>(selector: (tab: TabSession) => T): T {
  return bridge ? bridge.useActiveTab(selector) : selector(EMPTY_TAB);
}

export function getActiveTabState(): TabSession {
  return bridge ? bridge.getActiveTabState() : EMPTY_TAB;
}

export const useChatStore = {
  getState(): ChatTabStoreBridge {
    return requireBridge();
  },
};
