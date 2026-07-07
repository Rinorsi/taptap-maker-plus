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
import { AgentMarkdownPart } from "../components/AgentRichParts";
import { AgentProcessTimeline } from "../components/AgentProcessTimeline";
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
  | { kind: "tool_group"; messages: TokenicodeMessage[] };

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
        const spacing = index === 0 ? "" : compact && previousCompact ? "mt-0.5" : compact || previousCompact ? "mt-2" : "mt-5";
        if (item.kind === "tool_group") {
          return <TokenicodeToolGroup key={item.messages.map((message) => message.id).join(":")} messages={item.messages} className={spacing} />;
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
        items.push({ kind: "tool_group", messages: messages.slice(index, end) });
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
}) {
  if (message.type === "permission" && message.permission) {
    return (
      <TokenicodePermissionCard
        className={className}
        message={message}
        autoExecute={autoExecute}
        onDecideActionPreview={onDecideActionPreview}
        onExecuteActionPreview={onExecuteActionPreview}
      />
    );
  }
  if (message.type === "thinking") return <TokenicodeThinkingMessage message={message} className={className} />;
  if (message.type === "tool_result") return <TokenicodeToolResultMessage message={message} className={className} onRegenerate={onRegenerate} busyAction={busyAction} />;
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
    />
  );
}

function TokenicodeUserMessage({ message, className, expanded, busyAction, onToggleExpanded, onResend }: { message: TokenicodeMessage; className?: string; expanded: boolean; busyAction: boolean; onToggleExpanded: () => void; onResend: () => void }) {
  const visibleContent = getVisibleMessageContent(message.content, expanded);
  return (
    <div className={cn("group flex justify-end gap-3", className)} data-message-id={message.source?.id ?? message.id}>
      <div className="flex min-w-0 max-w-[82%] flex-col items-end">
        <div className="rounded-2xl rounded-br-md border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-left text-[15px] leading-relaxed text-[#1f2328] shadow-sm dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb]">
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
      <Avatar label="你" tone="user" />
    </div>
  );
}

function TokenicodeAssistantMessage({ message, className, expanded, busyAction, onToggleExpanded, onRegenerate, onContinue }: { message: TokenicodeMessage; className?: string; expanded: boolean; busyAction: boolean; onToggleExpanded: () => void; onRegenerate: () => void; onContinue: () => void }) {
  const visibleContent = getVisibleMessageContent(stripAutoEvidenceReport(message.content), expanded);
  const running = message.runtimeStatus === "running";
  return (
    <div className={cn("group flex gap-3", className)} data-message-id={message.source?.id ?? message.id}>
      <Avatar label="A" tone="assistant" />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2 text-[11px] text-[#656d76] dark:text-[#8a94a6]">
          <span className="font-semibold text-[#1f2328] dark:text-[#e4e7ee]">Project Game Agent</span>
          {running ? <span className="inline-flex items-center gap-1 text-[#008f84] dark:text-[#00d1bf]"><Loader2Icon className="h-3 w-3 animate-spin" />运行中</span> : null}
        </div>
        {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen={running} /> : null}
        {visibleContent ? <AgentMarkdownPart>{visibleContent}</AgentMarkdownPart> : null}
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

function TokenicodeThinkingMessage({ message, className }: { message: TokenicodeMessage; className?: string }) {
  return (
    <div className={cn("ml-11 mr-6", className)} data-message-id={message.source?.id ?? message.id}>
      <details open={message.runtimeStatus === "running"} className="group rounded-xl border border-black/5 bg-black/[0.025] px-3 py-2 dark:border-white/8 dark:bg-white/[0.035]">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-medium text-[#656d76] dark:text-[#8a94a6]">
          <ChevronDownIcon className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
          <SparklesIcon className="h-3.5 w-3.5 text-[#00a99a]" />
          {message.content || "思考过程"}
        </summary>
        <div className="mt-2">
          {message.timelineEvents?.length ? <AgentProcessTimeline events={message.timelineEvents} defaultOpen variant="reasoning" /> : null}
        </div>
      </details>
    </div>
  );
}

function TokenicodeToolResultMessage({ message, className, onRegenerate, busyAction }: { message: TokenicodeMessage; className?: string; onRegenerate: () => void; busyAction: boolean }) {
  return (
    <div className={cn("ml-11 mr-6", className)} data-message-id={message.source?.id ?? message.id}>
      <div className={cn("rounded-xl border px-3 py-2 text-[13px]", message.runtimeError ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200" : "border-black/10 bg-white/70 text-[#1f2328] dark:border-white/10 dark:bg-white/5 dark:text-[#e4e7ee]")}>
        <div className="flex items-start gap-2">
          {message.runtimeError ? <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" /> : <WrenchIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#00a99a]" />}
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

function TokenicodePermissionCard({ className, message, autoExecute, onDecideActionPreview, onExecuteActionPreview }: { className?: string; message: TokenicodeMessage; autoExecute: boolean; onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>; onExecuteActionPreview: (previewId: string) => void | Promise<void> }) {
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
    <article className={cn("ml-11 overflow-hidden rounded-xl border border-amber-300/35 bg-amber-50/90 text-[12px] shadow-sm backdrop-blur dark:border-amber-300/20 dark:bg-amber-300/10", className)} data-message-id={message.id}>
      <div className="flex items-start justify-between gap-3 px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
            <strong className="min-w-0 truncate text-[#1f2328] dark:text-[#f4f6fb]">{preview.title}</strong>
            <span className="rounded-full bg-black/5 px-2 py-0.5 font-mono text-[10px] text-[#656d76] dark:bg-white/10 dark:text-[#8a94a6]">{preview.actionKind}</span>
            <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] text-[#656d76] dark:bg-white/10 dark:text-[#8a94a6]">{formatActionPreviewStatus(preview.status, autoExecute)}</span>
          </div>
          <p className="m-0 mt-1 line-clamp-2 leading-5 text-[#656d76] dark:text-[#b4b4bc]">{preview.summary}</p>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-[#878a92]">
            <span>风险：{preview.riskLevel}</span>
            {preview.expectedCostText ? <span>额度：{preview.expectedCostText}</span> : null}
            {preview.expectedDurationText ? <span>耗时：{preview.expectedDurationText}</span> : null}
            {preview.affectedPaths.length ? <span>路径：{preview.affectedPaths.join(", ")}</span> : null}
            {schemaSummary ? <span>Schema：{schemaSummary}</span> : null}
          </div>
          {feedback ? <div className="mt-2 text-[11px] font-medium text-[#008f84] dark:text-[#00d1bf]">{feedback}</div> : null}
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
      {diff ? <pre className="max-h-36 overflow-auto border-t border-amber-300/20 bg-white/70 p-2 font-mono text-[10px] leading-4 text-[#1f2328] dark:bg-black/20 dark:text-[#f4f6fb]">{diff}</pre> : null}
    </article>
  );
}

function TokenicodeToolGroup({ messages, className }: { messages: TokenicodeMessage[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const summary = messages.map((message) => message.toolName || message.content).filter(Boolean).slice(0, 4).join(" · ");
  return (
    <div className={cn("ml-11 mr-6 rounded-xl border border-black/10 bg-white/60 dark:border-white/10 dark:bg-white/5", className)}>
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] text-[#656d76] dark:text-[#8a94a6]">
        <ChevronDownIcon className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        <WrenchIcon className="h-3.5 w-3.5 text-[#00a99a]" />
        <span className="font-medium">{messages.length} 个工具调用</span>
        <span className="min-w-0 truncate">{summary}</span>
      </button>
      {open ? (
        <div className="space-y-1 border-t border-black/5 p-2 dark:border-white/10">
          {messages.map((message) => (
            <div key={message.id} className="rounded-lg bg-black/[0.03] px-2 py-1.5 text-[12px] dark:bg-white/[0.04]">
              {message.toolName || message.content}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Avatar({ label, tone }: { label: string; tone: "user" | "assistant" }) {
  return <div className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-xs font-bold shadow-sm", tone === "assistant" ? "bg-[#00d1bf] text-[#062421]" : "bg-[#e8ebef] text-[#1f2328] dark:bg-[#34363d] dark:text-[#f4f6fb]")}>{label}</div>;
}

function MessageActions({ align, items }: { align: "left" | "right"; items: Array<{ label: string; onClick: () => void; disabled?: boolean }> }) {
  return (
    <div className={cn("mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100", align === "right" ? "justify-end" : "justify-start")}>
      {items.map((item) => (
        <button key={item.label} type="button" disabled={item.disabled} onClick={item.onClick} className="rounded-md px-2 py-1 text-[11px] text-[#656d76] transition-colors hover:bg-black/5 hover:text-[#1f2328] disabled:opacity-50 dark:text-[#8a94a6] dark:hover:bg-white/8 dark:hover:text-white">
          {item.label === "复制" ? <CopyIcon className="mr-1 inline h-3 w-3" /> : null}
          {item.label}
        </button>
      ))}
    </div>
  );
}

function ExpandButton({ expanded, onClick }: { expanded: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="mt-2 text-[12px] font-medium text-[#008f84] hover:underline dark:text-[#00d1bf]">{expanded ? "收起" : "展开完整内容"}</button>;
}

function AttachmentTray({ attachments, align }: { attachments?: TokenicodeAttachment[]; align: "left" | "right" }) {
  if (!attachments?.length) return null;
  return (
    <div className={cn("mt-2 flex flex-wrap gap-2", align === "right" ? "justify-end" : "justify-start")}>
      {attachments.map((attachment) => (
        <a key={attachment.id} href={attachment.url} target="_blank" rel="noreferrer" className="group flex max-w-[320px] flex-col gap-2 rounded-xl border border-black/10 bg-white/80 px-2.5 py-2 text-left text-[12px] text-[#1f2328] shadow-sm transition hover:border-[#00d1bf]/40 hover:bg-[#00d1bf]/5 dark:border-white/10 dark:bg-white/5 dark:text-[#e4e7ee]" title={`${attachment.fileName} · ${attachment.mimeType} · ${formatBytes(attachment.sizeBytes)}`}>
          <span className="flex min-w-0 items-center gap-2">
            {attachment.kind === "image" ? <img src={attachment.url} alt={attachment.fileName} className="h-9 w-9 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/5 text-[#656d76] dark:bg-white/10"><PaperclipIcon className="h-4 w-4" /></span>}
            <span className="min-w-0"><span className="block truncate font-medium">{attachment.fileName}</span><span className="mt-0.5 block truncate text-[11px] text-[#656d76] dark:text-[#8a94a6]">{attachment.mimeType} · {formatBytes(attachment.sizeBytes)}</span></span>
          </span>
          {attachment.textPreview ? <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/[0.04] p-2 font-mono text-[11px] leading-4 text-[#656d76] dark:bg-black/20 dark:text-[#8a94a6]">{attachment.textPreview}{attachment.textTruncated ? "\n……" : ""}</pre> : null}
        </a>
      ))}
    </div>
  );
}

function SmallButton({ children, primary, disabled, onClick }: { children: ReactNode; primary?: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={cn("h-7 rounded-md px-2 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-60", primary ? "bg-[#00d1bf] text-[#062421] hover:bg-[#00c6b5]" : "text-[#656d76] hover:bg-black/5 dark:text-[#8a94a6] dark:hover:bg-white/8")}>{children}</button>;
}
