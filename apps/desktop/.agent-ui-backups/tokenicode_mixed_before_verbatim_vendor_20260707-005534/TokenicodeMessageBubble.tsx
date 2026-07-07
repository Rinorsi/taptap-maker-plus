import {
  AlertTriangleIcon,
  ChevronDownIcon,
  CopyIcon,
  Loader2Icon,
  PaperclipIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { cn } from "../../../lib/utils";
import type { AgentActionPreviewRecord } from "../api";
import { AgentMarkdownPart } from "./TokenicodeRichParts";
import { AgentProcessTimeline } from "./TokenicodeTimeline";
import type { TokenicodeAttachment, TokenicodeMessage } from "./types";
import {
  copyTextToClipboard,
  formatActionPreviewStatus,
  formatBytes,
  getVisibleMessageContent,
  LONG_MESSAGE_TEXT_LENGTH,
  readPreviewDiff,
  stripAutoEvidenceReport,
} from "./utils";

type DisplayItem =
  | { kind: "message"; message: TokenicodeMessage }
  | { kind: "tool_group"; messages: TokenicodeMessage[]; showAvatar: boolean };

export function TokenicodeMessageList({
  messages,
  expandedMessageIds,
  busyMessageActionId,
  autoExecute,
  onToggleExpanded,
  onResend,
  onRegenerate,
  onContinue,
  onDecideActionPreview,
  onExecuteActionPreview,
}: {
  messages: TokenicodeMessage[];
  expandedMessageIds: Set<string>;
  busyMessageActionId?: string;
  autoExecute: boolean;
  onToggleExpanded: (id: string) => void;
  onResend: (message: TokenicodeMessage) => void;
  onRegenerate: (message: TokenicodeMessage) => void;
  onContinue: (message: TokenicodeMessage) => void;
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>;
  onExecuteActionPreview: (previewId: string) => void | Promise<void>;
}) {
  const displayItems = useMemo(() => groupToolMessages(messages), [messages]);
  return (
    <>
      {displayItems.map((item, index) => {
        const previous = displayItems[index - 1];
        const compact = item.kind === "tool_group" || isCompactTokenicodeItem(item.message);
        const previousCompact = previous ? previous.kind === "tool_group" || isCompactTokenicodeItem(previous.message) : false;
        const spacing = index === 0 ? "" : compact && previousCompact ? "mt-1.5" : compact || previousCompact ? "mt-3" : "mt-5";
        if (item.kind === "tool_group") {
          return <ToolGroup key={item.messages.map((message) => message.id).join(":")} messages={item.messages} className={spacing} showAvatar={item.showAvatar} />;
        }
        const message = item.message;
        return (
          <MessageBubble
            key={message.id}
            message={message}
            className={spacing}
            expanded={expandedMessageIds.has(message.id)}
            busyAction={busyMessageActionId === message.id}
            autoExecute={autoExecute}
            onToggleExpanded={() => onToggleExpanded(message.id)}
            onResend={() => onResend(message)}
            onRegenerate={() => onRegenerate(message)}
            onContinue={() => onContinue(message)}
            onDecideActionPreview={onDecideActionPreview}
            onExecuteActionPreview={onExecuteActionPreview}
            showAssistantAvatar={shouldShowAssistantAvatar(displayItems, index)}
          />
        );
      })}
    </>
  );
}

const MessageBubble = memo(function MessageBubble({
  message,
  className,
  expanded,
  busyAction,
  autoExecute,
  onToggleExpanded,
  onResend,
  onRegenerate,
  onContinue,
  onDecideActionPreview,
  onExecuteActionPreview,
  showAssistantAvatar,
}: {
  message: TokenicodeMessage;
  className?: string;
  expanded: boolean;
  busyAction: boolean;
  autoExecute: boolean;
  onToggleExpanded: () => void;
  onResend: () => void;
  onRegenerate: () => void;
  onContinue: () => void;
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>;
  onExecuteActionPreview: (previewId: string) => void | Promise<void>;
  showAssistantAvatar: boolean;
}) {
  if (message.role === "user") return <UserMsg message={message} className={className} expanded={expanded} busyAction={busyAction} onToggleExpanded={onToggleExpanded} onResend={onResend} />;
  if (message.type === "permission" && message.permission) {
    return (
      <PermissionCard
        className={className}
        message={message}
        autoExecute={autoExecute}
        onDecideActionPreview={onDecideActionPreview}
        onExecuteActionPreview={onExecuteActionPreview}
        showAvatar={showAssistantAvatar}
      />
    );
  }
  if (message.type === "thinking") return <ThinkingMsg message={message} className={className} showAvatar={showAssistantAvatar} />;
  if (message.type === "tool_result") return <ToolResultMsg message={message} className={className} onRegenerate={onRegenerate} busyAction={busyAction} showAvatar={showAssistantAvatar} />;
  return <AssistantMsg message={message} className={className} expanded={expanded} busyAction={busyAction} onToggleExpanded={onToggleExpanded} onRegenerate={onRegenerate} onContinue={onContinue} showAvatar={showAssistantAvatar} />;
});

function UserMsg({ message, className, expanded, busyAction, onToggleExpanded, onResend }: { message: TokenicodeMessage; className?: string; expanded: boolean; busyAction: boolean; onToggleExpanded: () => void; onResend: () => void }) {
  const [copied, setCopied] = useState(false);
  const visibleContent = getVisibleMessageContent(message.content, expanded);
  const handleCopy = useCallback(() => {
    void copyTextToClipboard(message.content).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [message.content]);

  return (
    <div className={cn("flex justify-end gap-3 group/user relative", className)} data-message-id={message.source?.id ?? message.id}>
      <div className="flex min-w-0 max-w-[75%] flex-col items-end">
        <div className="rounded-2xl rounded-br-md bg-[var(--color-bg-user-msg)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--color-text-inverse)] shadow-[var(--shadow-sm)]">
          <div className="whitespace-pre-wrap break-words">{renderUserContent(visibleContent)}</div>
          {message.content.length > LONG_MESSAGE_TEXT_LENGTH ? <ExpandButton expanded={expanded} onClick={onToggleExpanded} /> : null}
          <AttachmentTray attachments={message.attachments} tone="user" />
        </div>
        <div className="mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover/user:opacity-100">
          <MiniAction disabled={busyAction} onClick={onResend}>{busyAction ? "发送中" : "重发"}</MiniAction>
          <MiniAction onClick={handleCopy}>{copied ? "已复制" : "复制"}</MiniAction>
        </div>
      </div>
      <UserAvatar />
    </div>
  );
}

function AssistantMsg({ message, className, expanded, busyAction, onToggleExpanded, onRegenerate, onContinue, showAvatar }: { message: TokenicodeMessage; className?: string; expanded: boolean; busyAction: boolean; onToggleExpanded: () => void; onRegenerate: () => void; onContinue: () => void; showAvatar: boolean }) {
  const visibleContent = getVisibleMessageContent(stripAutoEvidenceReport(message.content), expanded);
  const running = message.runtimeStatus === "running";
  return (
    <div className={cn("flex gap-3", className)} data-message-id={message.source?.id ?? message.id}>
      {showAvatar ? <AiAvatar /> : <div className="w-8 shrink-0" />}
      <div className="min-w-0 flex-1 text-base leading-relaxed text-[var(--color-text-primary)]">
        {running ? (
          <div className="mb-1 flex items-center gap-1.5 text-[11px] text-[var(--color-text-tertiary)]">
            <Loader2Icon className="h-3 w-3 animate-spin text-[var(--color-accent)]" />
            writing...
          </div>
        ) : null}
        {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen={running} /> : null}
        {visibleContent ? <AgentMarkdownPart>{visibleContent}</AgentMarkdownPart> : null}
        {message.content.length > LONG_MESSAGE_TEXT_LENGTH ? <ExpandButton expanded={expanded} onClick={onToggleExpanded} /> : null}
        <AttachmentTray attachments={message.attachments} tone="assistant" />
        <div className="mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <MiniAction disabled={busyAction} onClick={onRegenerate}>{busyAction ? "生成中" : "重新生成"}</MiniAction>
          <MiniAction disabled={busyAction} onClick={onContinue}>{busyAction ? "继续中" : "继续生成"}</MiniAction>
          <MiniAction onClick={() => void copyTextToClipboard(message.content)}>复制</MiniAction>
        </div>
      </div>
      <div className="w-8 shrink-0" />
    </div>
  );
}

function ThinkingMsg({ message, className, showAvatar }: { message: TokenicodeMessage; className?: string; showAvatar: boolean }) {
  return (
    <div className={cn("ml-11 mr-11 mt-1", className)} data-message-id={message.source?.id ?? message.id}>
      <details open={message.runtimeStatus === "running"} className="group">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 text-[11px] text-[var(--color-text-tertiary)] select-none">
          <ChevronDownIcon className="h-3 w-3 transition-transform group-open:rotate-90" />
          <SparklesIcon className="h-3 w-3 text-[var(--color-accent)]" />
          {message.content || "思考中..."}
        </summary>
        <div className="ml-5 mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">
          {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen variant="reasoning" /> : null}
        </div>
      </details>
    </div>
  );
}

function ToolResultMsg({ message, className, onRegenerate, busyAction, showAvatar }: { message: TokenicodeMessage; className?: string; onRegenerate: () => void; busyAction: boolean; showAvatar: boolean }) {
  return (
    <div className={cn("ml-11 my-1 animate-fade-in", className)} data-message-id={message.source?.id ?? message.id}>
      <div className={cn("max-w-md overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)]/50", message.runtimeError && "border-red-500/20 bg-red-500/5")}>
        <div className="flex items-center gap-2 border-b border-[var(--color-border-subtle)]/50 bg-[var(--color-bg-tertiary)]/30 px-3 py-1.5">
          {message.runtimeError ? <AlertTriangleIcon className="h-3.5 w-3.5 text-red-500" /> : <SparklesIcon className="h-3.5 w-3.5 text-[var(--color-accent)]" />}
          <span className="text-[11px] font-medium text-[var(--color-text-primary)]">result</span>
        </div>
        <div className="px-3 py-2 text-[11px] text-[var(--color-text-muted)]">
          {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen={message.runtimeError} /> : <div className="whitespace-pre-wrap break-words">{message.content}</div>}
          {message.runtimeError ? <MiniAction disabled={busyAction} onClick={onRegenerate}>{busyAction ? "重试中" : "重试"}</MiniAction> : null}
        </div>
      </div>
    </div>
  );
}

function PermissionCard({ className, message, autoExecute, onDecideActionPreview, onExecuteActionPreview, showAvatar }: { className?: string; message: TokenicodeMessage; autoExecute: boolean; onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>; onExecuteActionPreview: (previewId: string) => void | Promise<void>; showAvatar: boolean }) {
  const permission = message.permission;
  const [busyAction, setBusyAction] = useState<"reject" | "approve" | "execute" | "approve-execute">();
  if (!permission) return null;
  const { preview } = permission;
  const diff = readPreviewDiff(preview);
  async function decide(decision: "approved" | "rejected") {
    setBusyAction(decision === "approved" ? "approve" : "reject");
    try {
      await onDecideActionPreview(preview.id, decision);
    } finally {
      setBusyAction(undefined);
    }
  }
  async function approveAndExecute() {
    setBusyAction("approve-execute");
    try {
      await onDecideActionPreview(preview.id, "approved");
      await onExecuteActionPreview(preview.id);
    } finally {
      setBusyAction(undefined);
    }
  }
  async function execute() {
    setBusyAction("execute");
    try {
      await onExecuteActionPreview(preview.id);
    } finally {
      setBusyAction(undefined);
    }
  }
  const busy = Boolean(busyAction);
  return (
    <div className={cn("ml-11 my-2 animate-fade-in", className)} data-message-id={message.id}>
      <div className="max-w-xl overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)]/50">
        <div className="flex items-center gap-2 border-b border-[var(--color-border-subtle)]/50 bg-[var(--color-bg-tertiary)]/30 px-3 py-1.5">
          <ShieldCheckIcon className="h-3.5 w-3.5 text-[var(--color-accent)]" />
          <span className="text-xs font-semibold text-[var(--color-text-primary)]">{preview.title}</span>
          <span className="ml-auto text-[10px] text-[var(--color-text-tertiary)]">{formatActionPreviewStatus(preview.status, autoExecute)}</span>
        </div>
        <div className="space-y-2 px-3 py-2 text-[12px] text-[var(--color-text-muted)]">
          <div>{preview.summary}</div>
          <div className="flex flex-wrap gap-2 text-[10px] text-[var(--color-text-tertiary)]">
            <span>{preview.actionKind}</span>
            <span>{preview.riskLevel}</span>
            {preview.affectedPaths.map((path) => <span key={path} className="font-mono">{path}</span>)}
          </div>
          {diff ? <pre className="max-h-36 overflow-auto rounded-md bg-white/60 p-2 font-mono text-[10px] leading-4 text-[var(--color-text-primary)]">{diff}</pre> : null}
          <div className="flex justify-end gap-1.5">
            {preview.status === "pending" ? (
              <>
                <SmallButton disabled={busy} onClick={() => void decide("rejected")}>{busyAction === "reject" ? "拒绝中" : "拒绝"}</SmallButton>
                {autoExecute ? <SmallButton primary disabled={busy} onClick={() => void approveAndExecute()}>{busyAction === "approve-execute" ? "执行中" : "执行"}</SmallButton> : <SmallButton primary disabled={busy} onClick={() => void decide("approved")}>{busyAction === "approve" ? "批准中" : "批准"}</SmallButton>}
              </>
            ) : <SmallButton primary disabled={busy} onClick={() => void execute()}>{busyAction === "execute" ? "执行中" : "执行"}</SmallButton>}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToolGroup({ messages, className, showAvatar }: { messages: TokenicodeMessage[]; className?: string; showAvatar: boolean }) {
  const [open, setOpen] = useState(false);
  const summary = messages.map((message) => message.toolName || message.content).filter(Boolean).slice(0, 4).join(" · ");
  return (
    <div className={cn("ml-11 my-1", className)}>
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex max-w-full items-center gap-1.5 py-1 text-left text-[11px] text-[var(--color-text-tertiary)]">
        <ChevronDownIcon className={cn("h-3 w-3 transition-transform", open && "rotate-90")} />
        <span>{messages.length} tools</span>
        <span className="truncate">{summary}</span>
      </button>
      {open ? (
        <div className="ml-5 space-y-1 border-l border-[var(--color-border-subtle)] pl-3">
          {messages.map((message) => <div key={message.id} className="rounded bg-[var(--color-bg-secondary)] px-2 py-1 text-[11px] text-[var(--color-text-muted)]">{message.toolName || message.content}</div>)}
        </div>
      ) : null}
    </div>
  );
}

function groupToolMessages(messages: TokenicodeMessage[]): DisplayItem[] {
  const items: DisplayItem[] = [];
  let index = 0;
  while (index < messages.length) {
    if (messages[index]?.type === "tool_use") {
      let end = index;
      while (messages[end]?.type === "tool_use") end += 1;
      if (end - index >= 3) {
        items.push({ kind: "tool_group", messages: messages.slice(index, end), showAvatar: !isAssistantLikeDisplayItem(items[items.length - 1]) });
        index = end;
        continue;
      }
    }
    const message = messages[index];
    if (message) items.push({ kind: "message", message });
    index += 1;
  }
  return items;
}

function shouldShowAssistantAvatar(items: DisplayItem[], index: number) {
  const item = items[index];
  if (!item || item.kind !== "message" || item.message.role === "user") return false;
  return !isAssistantLikeDisplayItem(items[index - 1]);
}

function isAssistantLikeDisplayItem(item?: DisplayItem) {
  if (!item) return false;
  return item.kind === "tool_group" || item.message.role !== "user";
}

function isCompactTokenicodeItem(message?: TokenicodeMessage) {
  return Boolean(message && ["thinking", "tool_use", "tool_result", "permission", "plan_review", "question"].includes(message.type));
}

function renderUserContent(text: string): ReactNode {
  const parts = text.split(/(```[^`]*```|`[^`\n]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      const inner = part.replace(/^```|```$/g, "").replace(/^`|`$/g, "");
      return <code key={index} className="mx-0.5 rounded-md border border-white/20 bg-white/15 px-1.5 py-0.5 font-mono text-[13px]">{inner}</code>;
    }
    return <span key={index}>{part}</span>;
  });
}

function AttachmentTray({ attachments, tone }: { attachments?: TokenicodeAttachment[]; tone: "user" | "assistant" }) {
  if (!attachments?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {attachments.map((attachment) => (
        <a
          key={attachment.id}
          href={attachment.url}
          target="_blank"
          rel="noreferrer"
          className={cn(
            "inline-flex max-w-[260px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-smooth",
            tone === "user" ? "border-white/15 bg-white/10 text-white/80 hover:bg-white/20" : "border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-tertiary)]",
          )}
        >
          <PaperclipIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{attachment.fileName}</span>
          <span className="shrink-0 opacity-60">{formatBytes(attachment.sizeBytes)}</span>
        </a>
      ))}
    </div>
  );
}

function ExpandButton({ expanded, onClick }: { expanded: boolean; onClick: () => void }) {
  return <button type="button" className="mt-1.5 block text-xs opacity-70 hover:opacity-100" onClick={onClick}>{expanded ? "收起" : "展开"}</button>;
}

function MiniAction({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return <button type="button" disabled={disabled} className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-tertiary)] transition-smooth hover:bg-[var(--color-bg-tertiary)] hover:text-[var(--color-text-primary)] disabled:opacity-50" onClick={onClick}>{children}</button>;
}

function SmallButton({ children, primary, disabled, onClick }: { children: ReactNode; primary?: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={cn("rounded-lg px-3 py-1.5 text-xs transition-smooth disabled:cursor-not-allowed disabled:opacity-60", primary ? "bg-[var(--color-accent)] text-[var(--color-text-inverse)] hover:bg-[var(--color-accent-hover)]" : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-tertiary)] hover:text-[var(--color-text-primary)]")}>{children}</button>;
}

function AiAvatar() {
  return (
    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[var(--color-accent)] shadow-[var(--shadow-sm)]">
      <svg width="100%" height="100%" viewBox="0 0 171 171" fill="none" aria-hidden="true">
        <path d="M66.79 58.73L40.33 85.19L66.79 111.66L57.53 120.92L21.8 85.19L57.53 49.47Z" fill="white" />
        <path d="M111.5 49.47L147.22 85.19L111.5 120.92L102.24 111.66L128.7 85.19L102.24 58.73Z" fill="white" />
        <path d="M90.01 39.92L102.01 39.92L79.24 129.92L67.24 129.92L79.24 81.92Z" fill="var(--color-icon-slash)" />
      </svg>
    </div>
  );
}

function UserAvatar() {
  return <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-tertiary)] text-xs font-semibold text-[var(--color-text-muted)]">你</div>;
}
