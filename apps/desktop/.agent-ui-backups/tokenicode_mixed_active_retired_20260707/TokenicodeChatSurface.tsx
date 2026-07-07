import { useMemo, useRef, useState } from "react";
import { CheckIcon, CopyIcon, GitCompareIcon, Loader2Icon, PlayIcon, RotateCcwIcon, XIcon } from "lucide-react";
import type {
  AgentActionPreviewRecord,
  AgentContextSnapshot,
  AgentMessageAttachmentInput,
  AgentMessageIndex,
  AgentMessagePage,
  AgentMessageRecord,
  AgentMessageReferenceInput,
  AgentPageState,
  AgentSessionRecord,
} from "../api";
import type { AgentWorkspaceTab } from "../types";
import { cn } from "../../../lib/utils";
import { MessageBubble } from "./upstream/components/chat/MessageBubble";
import { ToolGroup } from "./upstream/components/chat/ToolGroup";
import type { ChatMessage, MessageAttachment } from "./upstream/stores/chatStore";
import { TokenicodeControlledInputBar } from "./TokenicodeControlledInputBar";
import { AgentProcessTimeline, getAgentTimelineEventsFromMetadata } from "./bridge/TokenicodeTimeline";

export function TokenicodeChatSurface({
  activeSession,
  messages,
  messagePage,
  messageIndex,
  projectName,
  context,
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
  onSynced?: () => void;
  onSendMessage: (
    content: string,
    attachments?: AgentMessageAttachmentInput[],
    references?: AgentMessageReferenceInput[],
    attachmentSourceMessageId?: string,
    continueSourceMessageId?: string,
    replaceFromMessageId?: string,
  ) => Promise<void>;
  onStopGeneration: () => void;
  actionPreviews: AgentActionPreviewRecord[];
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void;
  onExecuteActionPreview: (previewId: string) => void;
  onLoadEarlierMessages: () => Promise<void>;
  onLoadLaterMessages: () => Promise<void>;
  onJumpToMessage: (messageId: string) => void;
  activeRunCount: number;
  pendingPreviewCount: number;
  error: string;
  showWelcome?: boolean;
  onOpenWorkspaceTab?: (tab: AgentWorkspaceTab) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const chatMessages = useMemo(() => toTokenicodeChatMessages(messages), [messages]);
  const displayItems = useMemo(() => groupToolMessages(chatMessages), [chatMessages]);
  const pendingPreviews = useMemo(() => actionPreviews.filter((preview) => preview.status === "pending"), [actionPreviews]);
  const currentScope = activeSession?.id ?? context?.selectedProjectId ?? "tokenicode-agent";

  async function copyMessage(message: AgentMessageRecord) {
    await navigator.clipboard.writeText(message.content);
    setCopyingId(message.id);
    window.setTimeout(() => setCopyingId(null), 1200);
  }

  async function continueAssistant(sourceMessage: AgentMessageRecord) {
    await onSendMessage("继续生成。", undefined, undefined, undefined, sourceMessage.id);
  }

  async function resendUser(sourceMessage: AgentMessageRecord) {
    const content = sourceMessage.content;
    await onSendMessage(
      content,
      undefined,
      readMessageReferences(sourceMessage.metadata),
      sourceMessage.id,
      undefined,
      sourceMessage.id,
    );
  }

  return (
    <div className="flex h-full flex-col bg-bg-chat" data-tokenicode-chat-surface>
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border-subtle px-4 pt-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-text-primary">{activeSession?.title ?? projectName ?? "新任务"}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-text-tertiary">
            <span>{activeRunCount > 0 ? "Agent 正在运行" : "TOKENICODE UI"}</span>
            {pendingPreviewCount > 0 ? <span className="text-warning">{pendingPreviewCount} 个动作待确认</span> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {messageIndex?.entries?.length ? (
            <select
              className="h-8 max-w-[220px] rounded-lg border border-border-subtle bg-bg-input px-2 text-xs text-text-muted outline-none transition-smooth focus:border-border-focus"
              defaultValue=""
              onChange={(event) => {
                if (event.target.value) onJumpToMessage(event.target.value);
                event.currentTarget.value = "";
              }}
            >
              <option value="">跳转消息</option>
              {messageIndex.entries.slice(-60).map((entry) => (
                <option key={entry.messageId} value={entry.messageId}>{entry.title || entry.preview || entry.messageId}</option>
              ))}
            </select>
          ) : null}
          {onOpenWorkspaceTab ? (
            <button type="button" onClick={() => onOpenWorkspaceTab("logs")} className="rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs text-text-muted transition-smooth hover:bg-bg-secondary hover:text-text-primary">
              日志
            </button>
          ) : null}
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {messagePage?.hasMoreBefore ? (
          <div className="mb-4 flex justify-center">
            <button type="button" onClick={() => void onLoadEarlierMessages()} className="rounded-full border border-border-subtle bg-bg-card px-3 py-1.5 text-xs text-text-muted transition-smooth hover:bg-bg-secondary hover:text-text-primary">
              加载更早消息
            </button>
          </div>
        ) : null}

        {messages.length === 0 && showWelcome ? (
          <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-accent text-text-inverse shadow-glow">
              <GitCompareIcon className="h-7 w-7" />
            </div>
            <h2 className="m-0 text-[22px] font-semibold tracking-tight text-text-primary">欢迎使用 TOKENICODE</h2>
            <p className="mt-3 max-w-[420px] text-sm leading-relaxed text-text-tertiary">
              {projectName ? `开始让 Agent 修改 ${projectName}。` : "选择一个项目后开始。"}
            </p>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-[920px] flex-col gap-4">
            {displayItems.map((item) => item.kind === "tool_group" ? (
              <ToolGroup key={`tool-group:${item.startIdx}`} messages={item.messages} />
            ) : (
              <div key={item.msg.id} className="group/message">
                {item.msg.__timelineEvents?.length ? (
                  <div className="mb-2 ml-11 mr-11">
                    <AgentProcessTimeline events={item.msg.__timelineEvents} defaultOpen={false} />
                  </div>
                ) : null}
                <MessageBubble message={item.msg} isFirstInGroup={item.isFirstInGroup} />
                <MessageActions
                  source={item.source}
                  copying={copyingId === item.source.id}
                  onCopy={() => void copyMessage(item.source)}
                  onContinue={item.source.role === "assistant" ? () => void continueAssistant(item.source) : undefined}
                  onResend={item.source.role === "user" ? () => void resendUser(item.source) : undefined}
                />
              </div>
            ))}
            {activeRunCount > 0 ? (
              <div className="ml-11 flex items-center gap-1.5 py-1 text-sm text-text-muted">
                <span className="text-sm font-medium leading-none text-accent animate-pulse-soft">/</span>
                <span>Agent 正在工作...</span>
              </div>
            ) : null}
          </div>
        )}

        {messagePage?.hasMoreAfter ? (
          <div className="mt-4 flex justify-center">
            <button type="button" onClick={() => void onLoadLaterMessages()} className="rounded-full border border-border-subtle bg-bg-card px-3 py-1.5 text-xs text-text-muted transition-smooth hover:bg-bg-secondary hover:text-text-primary">
              加载更新消息
            </button>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-border-subtle bg-bg-chat px-5 py-4">
        <div className="mx-auto w-full max-w-[920px]">
          {error ? <div className="mb-3 rounded-xl border border-error/20 bg-error/5 px-3 py-2 text-xs text-error">{error}</div> : null}
          {pendingPreviews.length > 0 ? (
            <div className="mb-3 space-y-2">
              {pendingPreviews.map((preview) => (
                <ActionPreviewCard
                  key={preview.id}
                  preview={preview}
                  onApprove={() => onDecideActionPreview(preview.id, "approved")}
                  onReject={() => onDecideActionPreview(preview.id, "rejected")}
                  onExecute={() => {
                    onDecideActionPreview(preview.id, "approved");
                    window.setTimeout(() => onExecuteActionPreview(preview.id), 0);
                  }}
                />
              ))}
            </div>
          ) : null}
          <TokenicodeControlledInputBar
            context={context}
            scope={currentScope}
            disabled={false}
            sending={activeRunCount > 0}
            previousAttachments={[]}
            previousReferences={[]}
            onSendMessage={onSendMessage}
            onStopGeneration={onStopGeneration}
          />
        </div>
      </div>
    </div>
  );
}

type DisplayItem =
  | { kind: "message"; msg: TokenicodeChatMessage; source: AgentMessageRecord; isFirstInGroup: boolean }
  | { kind: "tool_group"; messages: TokenicodeChatMessage[]; startIdx: number };

type TokenicodeChatMessage = ChatMessage & {
  __sourceMessage?: AgentMessageRecord;
  __timelineEvents?: ReturnType<typeof getAgentTimelineEventsFromMetadata>;
};

function groupToolMessages(messages: TokenicodeChatMessage[]): DisplayItem[] {
  const result: DisplayItem[] = [];
  let index = 0;
  let previousRole: ChatMessage["role"] | undefined;
  while (index < messages.length) {
    const current = messages[index]!;
    if (current.type === "tool_use") {
      let end = index;
      while (end < messages.length && messages[end]!.type === "tool_use") end += 1;
      if (end - index >= 3) {
        result.push({ kind: "tool_group", messages: messages.slice(index, end), startIdx: index });
        index = end;
        previousRole = "assistant";
        continue;
      }
    }
    const source = current.__sourceMessage ?? toSyntheticSource(current);
    const isFirstInGroup = current.role !== previousRole || current.role === "user";
    result.push({ kind: "message", msg: current, source, isFirstInGroup });
    previousRole = current.role;
    index += 1;
  }
  return result;
}

function toTokenicodeChatMessages(records: AgentMessageRecord[]): TokenicodeChatMessage[] {
  const result: TokenicodeChatMessage[] = [];
  for (const record of records) {
    const timestamp = normalizedTimestamp(record.createdAt);
    const timelineEvents = getAgentTimelineEventsFromMetadata(record.metadata);
    const thinkingText = typeof record.metadata.thinkingText === "string" ? record.metadata.thinkingText : "";
    if (record.role === "user") {
      result.push({
        id: record.id,
        role: "user",
        type: "text",
        content: record.content,
        timestamp,
        attachments: readTokenicodeAttachments(record.metadata),
        __sourceMessage: record,
      });
      continue;
    }
    if (record.role === "system") {
      result.push({ id: record.id, role: "system", type: "text", content: record.content, timestamp, __sourceMessage: record });
      continue;
    }
    if (thinkingText) {
      result.push({
        id: `${record.id}:thinking`,
        role: "assistant",
        type: "thinking",
        content: thinkingText,
        timestamp,
        __sourceMessage: record,
      });
    }
    const toolMessages = timelineEvents.flatMap((event, index) => timelineEventToMessage(record, event, index));
    result.push(...toolMessages);
    const pendingPermission = toPendingPermissionMessage(record, timestamp);
    if (pendingPermission) result.push(pendingPermission);
    if (record.content.trim() || toolMessages.length === 0) {
      result.push({
        id: record.id,
        role: "assistant",
        type: "text",
        content: record.content,
        timestamp,
        isPartial: record.metadata.runtimeStatus === "running",
        __sourceMessage: record,
        __timelineEvents: timelineEvents.length && toolMessages.length === 0 ? timelineEvents : undefined,
      });
    }
  }
  return result;
}

function timelineEventToMessage(record: AgentMessageRecord, event: ReturnType<typeof getAgentTimelineEventsFromMetadata>[number], index: number): TokenicodeChatMessage[] {
  const timestamp = normalizedTimestamp(record.createdAt) + index + 1;
  if (event.type === "tool") {
    return [{
      id: `${record.id}:tool:${event.id ?? index}`,
      role: "assistant",
      type: "tool_use",
      content: event.outputSummary ?? event.inputSummary ?? event.toolName,
      timestamp,
      toolName: event.serverName ? `${event.serverName}.${event.toolName}` : event.toolName,
      toolInput: event.inputSummary ? { description: event.inputSummary } : undefined,
      toolResultContent: event.raw ?? event.outputSummary,
      toolCompleted: event.status === "success" || event.status === "failed",
      __sourceMessage: record,
    }];
  }
  if (event.type === "fileChange") {
    return [{
      id: `${record.id}:fileChange:${event.id ?? index}`,
      role: "assistant",
      type: "tool_use",
      content: event.title ?? "文件修改",
      timestamp,
      toolName: "FileChange",
      toolInput: {
        description: event.files.map((file) => `${file.status} ${file.path}`).join("\\n"),
        diff: event.diff,
      },
      toolResultContent: event.diff,
      toolCompleted: event.status === "success" || event.status === "failed" || event.status === "paused",
      __sourceMessage: record,
    }];
  }
  if (event.type === "approval") {
    return [{
      id: `${record.id}:approval:${event.id ?? index}`,
      role: "assistant",
      type: "permission",
      content: event.detail ?? event.title,
      timestamp,
      permissionTool: event.title,
      permissionDescription: event.detail,
      resolved: event.status !== "paused",
      interactionState: event.status === "paused" ? "pending" : "resolved",
      __sourceMessage: record,
    }];
  }
  if (event.type === "reasoning" && event.expandedText) {
    return [{
      id: `${record.id}:reasoning:${event.id ?? index}`,
      role: "assistant",
      type: "thinking",
      content: event.expandedText,
      timestamp,
      __sourceMessage: record,
    }];
  }
  return [];
}

function toPendingPermissionMessage(record: AgentMessageRecord, timestamp: number): TokenicodeChatMessage | undefined {
  const pendingPermission = record.metadata.pendingPermission;
  if (!isRecord(pendingPermission)) return undefined;
  const requestId = typeof pendingPermission.requestId === "string" ? pendingPermission.requestId : "";
  const toolName = typeof pendingPermission.toolName === "string" ? pendingPermission.toolName : "";
  if (!requestId || !toolName) return undefined;
  return {
    id: `${record.id}:permission:${requestId}`,
    role: "assistant",
    type: "permission",
    content: typeof pendingPermission.description === "string" ? pendingPermission.description : toolName,
    timestamp: timestamp + 2,
    permissionTool: toolName,
    permissionDescription: typeof pendingPermission.description === "string" ? pendingPermission.description : undefined,
    permissionData: {
      requestId,
      toolName,
      input: isRecord(pendingPermission.input) ? pendingPermission.input : {},
      description: typeof pendingPermission.description === "string" ? pendingPermission.description : undefined,
      toolUseId: typeof pendingPermission.toolUseId === "string" ? pendingPermission.toolUseId : undefined,
    },
    interactionState: "pending",
    resolved: false,
    __sourceMessage: record,
  };
}

function readTokenicodeAttachments(metadata: Record<string, unknown>): MessageAttachment[] | undefined {
  const raw = metadata.attachments;
  if (!Array.isArray(raw)) return undefined;
  const attachments = raw.flatMap((value): MessageAttachment[] => {
    if (!isRecord(value)) return [];
    const name = typeof value.fileName === "string" ? value.fileName : "";
    const path = typeof value.url === "string" ? value.url : typeof value.path === "string" ? value.path : "";
    const kind = typeof value.kind === "string" ? value.kind : "";
    if (!name) return [];
    return [{ name, path, isImage: kind === "image", preview: kind === "image" ? path : undefined }];
  });
  return attachments.length > 0 ? attachments : undefined;
}

export function readMessageReferences(metadata: Record<string, unknown>): AgentMessageReferenceInput[] {
  const raw = metadata.references;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((value): AgentMessageReferenceInput[] => {
    if (!isRecord(value)) return [];
    const id = typeof value.id === "string" ? value.id : "";
    const kind = typeof value.kind === "string" ? value.kind : "";
    const label = typeof value.label === "string" ? value.label : "";
    const detail = typeof value.detail === "string" ? value.detail : "";
    const insertText = typeof value.insertText === "string" ? value.insertText : "";
    const payload = isRecord(value.payload) ? value.payload : undefined;
    if (!id || !kind || !label || !insertText || !payload) return [];
    return [{ id, kind: kind as AgentMessageReferenceInput["kind"], label, detail, insertText, payload: payload as AgentMessageReferenceInput["payload"] }];
  });
}

function normalizedTimestamp(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function toSyntheticSource(message: ChatMessage): AgentMessageRecord {
  return {
    id: message.id,
    sessionId: "",
    role: message.role,
    content: message.content,
    createdAt: new Date(message.timestamp).toISOString(),
    metadata: {},
  };
}

function MessageActions({
  source,
  copying,
  onCopy,
  onContinue,
  onResend,
}: {
  source: AgentMessageRecord;
  copying: boolean;
  onCopy: () => void;
  onContinue?: () => void;
  onResend?: () => void;
}) {
  return (
    <div className="mt-1 flex justify-end opacity-0 transition-smooth group-hover/message:opacity-100">
      <div className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-bg-card px-1 py-0.5 shadow-sm">
        <button type="button" onClick={onCopy} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] text-text-tertiary transition-smooth hover:bg-bg-secondary hover:text-text-primary">
          {copying ? <CheckIcon className="h-3 w-3" /> : <CopyIcon className="h-3 w-3" />}
          {copying ? "已复制" : "复制"}
        </button>
        {onResend ? (
          <button type="button" onClick={onResend} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] text-text-tertiary transition-smooth hover:bg-bg-secondary hover:text-text-primary">
            <RotateCcwIcon className="h-3 w-3" />
            重发
          </button>
        ) : null}
        {onContinue && source.content.trim() ? (
          <button type="button" onClick={onContinue} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] text-text-tertiary transition-smooth hover:bg-bg-secondary hover:text-text-primary">
            <PlayIcon className="h-3 w-3" />
            继续生成
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ActionPreviewCard({
  preview,
  onApprove,
  onReject,
  onExecute,
}: {
  preview: AgentActionPreviewRecord;
  onApprove: () => void;
  onReject: () => void;
  onExecute: () => void;
}) {
  return (
    <div className="animate-scale-in rounded-xl border-l-[3px] border-l-warning border-r border-t border-b border-r-warning/20 border-t-warning/20 border-b-warning/20 bg-gradient-to-r from-warning/5 to-transparent shadow-sm" data-tokenicode-permission-card>
      <div className="flex items-start gap-2.5 px-3 py-2.5">
        <div className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-warning">
          <Loader2Icon className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-text-primary">需要确认动作</span>
            <code className="rounded bg-warning/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-warning">{preview.actionKind}</code>
            {preview.toolName ? <code className="rounded bg-bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-text-tertiary">{preview.toolName}</code> : null}
          </div>
          <div className="mt-1 text-[12px] font-medium text-text-primary">{preview.title}</div>
          <p className="mt-1 text-[11px] leading-relaxed text-text-muted">{preview.summary}</p>
          {preview.affectedPaths.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {preview.affectedPaths.slice(0, 4).map((path) => (
                <span key={path} className="rounded-md border border-border-subtle bg-bg-secondary/60 px-2 py-1 font-mono text-[10px] text-text-tertiary">{path}</span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-border-subtle/50 bg-bg-secondary/20 px-3 py-2.5">
        <button type="button" onClick={onExecute} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-text-inverse shadow-sm transition-smooth hover:bg-accent-hover">
          <PlayIcon className="h-3 w-3" />
          执行
        </button>
        <button type="button" onClick={onApprove} className="rounded-lg border-2 border-success/40 bg-success/5 px-3 py-2 text-xs font-semibold text-success transition-smooth hover:bg-success/15">
          仅批准
        </button>
        <button type="button" onClick={onReject} className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-3 py-2 text-xs font-medium text-text-muted transition-smooth hover:bg-bg-secondary hover:text-text-primary">
          <XIcon className="h-3 w-3" />
          拒绝
        </button>
        <span className={cn("ml-auto rounded-full px-2 py-1 text-[10px]", preview.riskLevel === "high" ? "bg-error/10 text-error" : preview.riskLevel === "medium" ? "bg-warning/10 text-warning" : "bg-success/10 text-success")}>{preview.riskLevel}</span>
      </div>
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

