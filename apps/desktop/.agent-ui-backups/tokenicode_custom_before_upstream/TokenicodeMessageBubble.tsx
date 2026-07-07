import {
  AlertTriangleIcon,
  ChevronDownIcon,
  CopyIcon,
  Loader2Icon,
  PaperclipIcon,
  ShieldCheckIcon,
  SparklesIcon,
  WrenchIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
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
  readPreviewSchemaSummary,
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
          return <TokenicodeToolGroup key={item.messages.map((message) => message.id).join(":")} messages={item.messages} className={spacing} showAvatar={item.showAvatar} />;
        }
        const message = item.message;
        return (
          <TokenicodeMessageBubble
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

function groupToolMessages(messages: TokenicodeMessage[]): DisplayItem[] {
  const items: DisplayItem[] = [];
  let index = 0;
  while (index < messages.length) {
    if (messages[index]?.type === "tool_use") {
      let end = index;
      while (messages[end]?.type === "tool_use") end += 1;
      if (end - index >= 3) {
        items.push({
          kind: "tool_group",
          messages: messages.slice(index, end),
          showAvatar: !isAssistantLikeDisplayItem(items[items.length - 1]),
        });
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
  if (!item || item.kind !== "message" || !isAssistantLikeMessage(item.message)) return false;
  return !isAssistantLikeDisplayItem(items[index - 1]);
}

function isAssistantLikeDisplayItem(item?: DisplayItem) {
  if (!item) return false;
  if (item.kind === "tool_group") return true;
  return isAssistantLikeMessage(item.message);
}

function isAssistantLikeMessage(message?: TokenicodeMessage) {
  if (!message) return false;
  if (message.role === "user") return false;
  return true;
}

function isCompactTokenicodeItem(message?: TokenicodeMessage) {
  return Boolean(message && ["thinking", "tool_use", "tool_result", "permission", "plan_review", "question"].includes(message.type));
}

function TokenicodeMessageBubble({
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
  if (message.type === "permission" && message.permission) {
    return (
      <TokenicodePermissionCard
        className={className}
        message={message}
        autoExecute={autoExecute}
        onDecideActionPreview={onDecideActionPreview}
        onExecuteActionPreview={onExecuteActionPreview}
        showAvatar={showAssistantAvatar}
      />
    );
  }
  if (message.type === "thinking") return <TokenicodeThinkingMessage message={message} className={className} showAvatar={showAssistantAvatar} />;
  if (message.type === "tool_result") return <TokenicodeToolResultMessage message={message} className={className} onRegenerate={onRegenerate} busyAction={busyAction} showAvatar={showAssistantAvatar} />;
  if (message.role === "user") {
    return (
      <TokenicodeUserMessage
        message={message}
        className={className}
        expanded={expanded}
        busyAction={busyAction}
        onToggleExpanded={onToggleExpanded}
        onResend={onResend}
      />
    );
  }
  return (
    <TokenicodeAssistantMessage
      message={message}
      className={className}
      expanded={expanded}
      busyAction={busyAction}
      onToggleExpanded={onToggleExpanded}
      onRegenerate={onRegenerate}
      onContinue={onContinue}
      showAvatar={showAssistantAvatar}
    />
  );
}

function TokenicodeUserMessage({ message, className, expanded, busyAction, onToggleExpanded, onResend }: { message: TokenicodeMessage; className?: string; expanded: boolean; busyAction: boolean; onToggleExpanded: () => void; onResend: () => void }) {
  const visibleContent = getVisibleMessageContent(message.content, expanded);
  return (
    <div className={cn("group flex justify-end", className)} data-message-id={message.source?.id ?? message.id}>
      <div className="flex min-w-0 max-w-[72%] flex-col items-end">
        <div className="rounded-2xl rounded-br-md bg-[var(--color-bg-user-msg)] px-3.5 py-2.5 text-left text-sm leading-relaxed text-[var(--color-text-inverse)] shadow-[var(--shadow-md)]">
          <div className="whitespace-pre-wrap break-words">{visibleContent}</div>
          {message.content.length > LONG_MESSAGE_TEXT_LENGTH ? <ExpandButton expanded={expanded} onClick={onToggleExpanded} /> : null}
          <AttachmentTray attachments={message.attachments} align="right" />
        </div>
        <MessageActions
          align="right"
          items={[
            { label: busyAction ? "发送中..." : "重发", onClick: onResend, disabled: busyAction },
            { label: "复制", onClick: () => void copyTextToClipboard(message.content) },
          ]}
        />
      </div>
    </div>
  );
}

function TokenicodeAssistantMessage({ message, className, expanded, busyAction, onToggleExpanded, onRegenerate, onContinue, showAvatar }: { message: TokenicodeMessage; className?: string; expanded: boolean; busyAction: boolean; onToggleExpanded: () => void; onRegenerate: () => void; onContinue: () => void; showAvatar: boolean }) {
  const visibleContent = getVisibleMessageContent(stripAutoEvidenceReport(message.content), expanded);
  const running = message.runtimeStatus === "running";
  return (
    <div className={cn("group flex gap-3", className)} data-message-id={message.source?.id ?? message.id}>
      {showAvatar ? <TokenicodeDefaultAvatar /> : <div className="w-8 shrink-0" />}
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2 text-[12px] text-[var(--color-text-tertiary)]">
          {running ? <span className="inline-flex items-center gap-1 text-[var(--color-accent)]"><Loader2Icon className="h-3 w-3 animate-spin" />处理中</span> : null}
        </div>
        {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen={running} /> : null}
        {visibleContent ? (
          <div className="message-content text-base leading-relaxed text-[var(--color-text-primary)]">
            <AgentMarkdownPart>{visibleContent}</AgentMarkdownPart>
          </div>
        ) : null}
        {message.content.length > LONG_MESSAGE_TEXT_LENGTH ? <ExpandButton expanded={expanded} onClick={onToggleExpanded} /> : null}
        <AttachmentTray attachments={message.attachments} align="left" />
        <MessageActions
          align="left"
          items={[
            { label: busyAction ? "生成中..." : "重新生成", onClick: onRegenerate, disabled: busyAction },
            { label: busyAction ? "继续中..." : "继续生成", onClick: onContinue, disabled: busyAction },
            { label: "复制", onClick: () => void copyTextToClipboard(message.content) },
          ]}
        />
      </div>
    </div>
  );
}

function TokenicodeThinkingMessage({ message, className, showAvatar }: { message: TokenicodeMessage; className?: string; showAvatar: boolean }) {
  return (
    <div className={cn("flex gap-3", className)} data-message-id={message.source?.id ?? message.id}>
      {showAvatar ? <TokenicodeDefaultAvatar /> : <div className="w-8 shrink-0" />}
      <details open={message.runtimeStatus === "running"} className="group min-w-0 flex-1 rounded-xl px-0 py-1">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-medium text-[var(--color-text-tertiary)]">
            <ChevronDownIcon className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            <SparklesIcon className="h-3.5 w-3.5 text-[var(--color-accent)]" />
            {message.content || "思考过程"}
          </summary>
          <div className="mt-2">
            {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen variant="reasoning" /> : null}
          </div>
        </details>
    </div>
  );
}

function TokenicodeToolResultMessage({ message, className, onRegenerate, busyAction, showAvatar }: { message: TokenicodeMessage; className?: string; onRegenerate: () => void; busyAction: boolean; showAvatar: boolean }) {
  return (
    <div className={cn("flex gap-3", className)} data-message-id={message.source?.id ?? message.id}>
      {showAvatar ? <TokenicodeDefaultAvatar /> : <div className="w-8 shrink-0" />}
      <div className={cn("min-w-0 flex-1 rounded-xl border px-3 py-2 text-[13px]", message.runtimeError ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200" : "border-[var(--color-border-subtle)] bg-[var(--color-bg-tool)] text-[var(--color-text-primary)]")}>
        <div className="flex items-start gap-2">
          {message.runtimeError ? <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" /> : <WrenchIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]" />}
          <div className="min-w-0 flex-1">
            {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen={message.runtimeError} /> : <div className="whitespace-pre-wrap break-words">{message.content}</div>}
            {message.runtimeError ? (
              <MessageActions align="left" items={[{ label: busyAction ? "重试中..." : "重试", onClick: onRegenerate, disabled: busyAction }, { label: "复制", onClick: () => void copyTextToClipboard(message.content) }]} />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function TokenicodePermissionCard({ className, message, autoExecute, onDecideActionPreview, onExecuteActionPreview, showAvatar }: { className?: string; message: TokenicodeMessage; autoExecute: boolean; onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>; onExecuteActionPreview: (previewId: string) => void | Promise<void>; showAvatar: boolean }) {
  const permission = message.permission;
  const [busyAction, setBusyAction] = useState<"reject" | "approve" | "execute" | "approve-execute">();
  const [feedback, setFeedback] = useState("");
  if (!permission) return null;
  const { preview } = permission;
  const diff = readPreviewDiff(preview);
  const schemaSummary = readPreviewSchemaSummary(preview);
  async function decide(decision: "approved" | "rejected") {
    setBusyAction(decision === "approved" ? "approve" : "reject");
    setFeedback("");
    try {
      await onDecideActionPreview(preview.id, decision);
      setFeedback(decision === "approved" ? `已批准：${preview.title}` : `已拒绝：${preview.title}`);
    } finally {
      setBusyAction(undefined);
    }
  }
  async function execute() {
    setBusyAction("execute");
    setFeedback("");
    try {
      await onExecuteActionPreview(preview.id);
      setFeedback(`已发送执行：${preview.title}`);
    } finally {
      setBusyAction(undefined);
    }
  }
  async function approveAndExecute() {
    setBusyAction("approve-execute");
    setFeedback("");
    try {
      await onDecideActionPreview(preview.id, "approved");
      await onExecuteActionPreview(preview.id);
      setFeedback(`已执行：${preview.title}`);
    } finally {
      setBusyAction(undefined);
    }
  }
  const busy = Boolean(busyAction);
  return (
    <article className={cn("flex gap-3", className)} data-message-id={message.id}>
      {showAvatar ? <TokenicodeDefaultAvatar /> : <div className="w-8 shrink-0" />}
      <div className="min-w-0 flex-1 overflow-hidden rounded-xl border-l-[3px] border-l-[var(--color-warning)] border-r border-t border-b border-r-amber-300/20 border-t-amber-300/20 border-b-amber-300/20 bg-gradient-to-r from-amber-500/5 to-transparent text-[12px] shadow-sm backdrop-blur">
      <div className="flex items-start justify-between gap-3 px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
            <strong className="min-w-0 truncate text-[var(--color-text-primary)]">{preview.title}</strong>
            <span className="rounded-full bg-black/5 px-2 py-0.5 font-mono text-[10px] text-[var(--color-text-muted)]">{preview.actionKind}</span>
            <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] text-[var(--color-text-muted)]">{formatActionPreviewStatus(preview.status, autoExecute)}</span>
          </div>
          <p className="m-0 mt-1 line-clamp-2 leading-5 text-[var(--color-text-muted)]">{preview.summary}</p>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-[var(--color-text-tertiary)]">
            <span>风险：{preview.riskLevel}</span>
            {preview.expectedCostText ? <span>额度：{preview.expectedCostText}</span> : null}
            {preview.expectedDurationText ? <span>耗时：{preview.expectedDurationText}</span> : null}
            {preview.affectedPaths.length ? <span>路径：{preview.affectedPaths.join(", ")}</span> : null}
            {schemaSummary ? <span>Schema：{schemaSummary}</span> : null}
          </div>
          {feedback ? <div className="mt-2 text-[11px] font-medium text-[var(--color-accent)]">{feedback}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {preview.status === "pending" ? (
            <>
              <SmallButton disabled={busy} onClick={() => void decide("rejected")}>{busyAction === "reject" ? "拒绝中..." : "拒绝"}</SmallButton>
              {autoExecute ? (
                <SmallButton primary disabled={busy} onClick={() => void approveAndExecute()}>{busyAction === "approve-execute" ? "执行中..." : "执行"}</SmallButton>
              ) : (
                <SmallButton primary disabled={busy} onClick={() => void decide("approved")}>{busyAction === "approve" ? "批准中..." : "批准"}</SmallButton>
              )}
            </>
          ) : (
            <SmallButton primary disabled={busy} onClick={() => void execute()}>{busyAction === "execute" ? "执行中..." : "执行"}</SmallButton>
          )}
        </div>
      </div>
      {diff ? <pre className="max-h-36 overflow-auto border-t border-amber-300/20 bg-white/70 p-2 font-mono text-[10px] leading-4 text-[var(--color-text-primary)]">{diff}</pre> : null}
      </div>
    </article>
  );
}

function TokenicodeToolGroup({ messages, className, showAvatar }: { messages: TokenicodeMessage[]; className?: string; showAvatar: boolean }) {
  const [open, setOpen] = useState(false);
  const summary = messages.map((message) => message.toolName || message.content).filter(Boolean).slice(0, 4).join(" · ");
  return (
    <div className={cn("flex gap-3", className)}>
      {showAvatar ? <TokenicodeDefaultAvatar /> : <div className="w-8 shrink-0" />}
      <div className="min-w-0 flex-1 rounded-xl">
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex w-full items-center gap-2 px-0 py-1 text-left text-[13px] text-[var(--color-text-tertiary)]">
        <ChevronDownIcon className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        <WrenchIcon className="h-3.5 w-3.5 text-[var(--color-accent)]" />
        <span className="font-medium">{messages.length} 个工具调用</span>
        <span className="min-w-0 truncate">{summary}</span>
      </button>
      {open ? (
        <div className="ml-[6px] space-y-1 border-l border-[var(--color-border-subtle)] pl-3">
          {messages.map((message) => (
            <div key={message.id} className="rounded-lg bg-[var(--color-bg-tool)] px-2 py-1.5 text-[12px]">
              {message.toolName || message.content}
            </div>
          ))}
        </div>
      ) : null}
      </div>
    </div>
  );
}

function TokenicodeDefaultAvatar() {
  return (
    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-black shadow-md">
      <svg width="100%" height="100%" viewBox="0 0 171 171" fill="none" aria-hidden="true">
        <path d="M66.79 58.73L40.33 85.19L66.79 111.66L57.53 120.92L21.8 85.19L57.53 49.47Z" fill="white" />
        <path d="M111.5 49.47L147.22 85.19L111.5 120.92L102.24 111.66L128.7 85.19L102.24 58.73Z" fill="white" />
        <path d="M90.01 39.92L102.01 39.92L79.24 129.92L67.24 129.92L79.24 81.92Z" fill="var(--color-icon-slash)" />
      </svg>
    </div>
  );
}

function MessageActions({ align, items }: { align: "left" | "right"; items: Array<{ label: string; onClick: () => void; disabled?: boolean }> }) {
  return (
    <div className={cn("mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100", align === "right" ? "justify-end" : "justify-start")}>
      {items.map((item) => (
        <button key={item.label} type="button" disabled={item.disabled} onClick={item.onClick} className="rounded-md px-2 py-1 text-[11px] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-50">
          {item.label === "复制" ? <CopyIcon className="mr-1 inline h-3 w-3" /> : null}
          {item.label}
        </button>
      ))}
    </div>
  );
}

function ExpandButton({ expanded, onClick }: { expanded: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="mt-2 text-[12px] font-medium text-[var(--color-accent)] hover:underline">{expanded ? "收起" : "展开完整内容"}</button>;
}

function AttachmentTray({ attachments, align }: { attachments?: TokenicodeAttachment[]; align: "left" | "right" }) {
  if (!attachments?.length) return null;
  return (
    <div className={cn("mt-2 flex flex-wrap gap-2", align === "right" ? "justify-end" : "justify-start")}>
      {attachments.map((attachment) => (
        <a key={attachment.id} href={attachment.url} target="_blank" rel="noreferrer" className="group flex max-w-[320px] flex-col gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] px-2.5 py-2 text-left text-[12px] text-[var(--color-text-primary)] shadow-sm transition hover:border-[var(--color-accent)]/40 hover:bg-[var(--color-bg-secondary)]" title={`${attachment.fileName} · ${attachment.mimeType} · ${formatBytes(attachment.sizeBytes)}`}>
          <span className="flex min-w-0 items-center gap-2">
            {attachment.kind === "image" ? <img src={attachment.url} alt={attachment.fileName} className="h-9 w-9 rounded-lg object-cover ring-1 ring-black/10" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/5 text-[var(--color-text-muted)]"><PaperclipIcon className="h-4 w-4" /></span>}
            <span className="min-w-0"><span className="block truncate font-medium">{attachment.fileName}</span><span className="mt-0.5 block truncate text-[11px] text-[var(--color-text-muted)]">{attachment.mimeType} · {formatBytes(attachment.sizeBytes)}</span></span>
          </span>
          {attachment.textPreview ? <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/[0.04] p-2 font-mono text-[11px] leading-4 text-[var(--color-text-muted)]">{attachment.textPreview}{attachment.textTruncated ? "\n……" : ""}</pre> : null}
        </a>
      ))}
    </div>
  );
}

function SmallButton({ children, primary, disabled, onClick }: { children: ReactNode; primary?: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={cn("h-7 rounded-md px-2 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-60", primary ? "bg-[var(--color-accent)] text-[var(--color-text-inverse)] hover:bg-[var(--color-accent-hover)]" : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]")}>{children}</button>;
}

