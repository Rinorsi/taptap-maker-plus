import {
  ActionBarPrimitive,
  AuiIf,
  type AssistantState,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
} from "@assistant-ui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CopyIcon,
  Loader2Icon,
  LogsIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SquareIcon,
  Gamepad2Icon,
  ImagePlusIcon,
  UploadIcon,
  FileUpIcon,
  FolderUpIcon,
  HandIcon,
  ShieldCheckIcon,
  TargetIcon,
  EyeIcon,
  ClipboardListIcon,
  BookOpenIcon,
  MessageCircleQuestionIcon,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from "react";
import { Button } from "../../../components/ui/Button";
import { cn } from "../../../lib/utils";
import type { AgentWorkspaceTab } from "../types";
import type { AgentMessageRecord, AgentMessageIndex, AgentMessagePage, AgentReasoningEffort, AgentRuntimeSettings } from "../api";
import { getAgentRuntimeSettings, saveAgentRuntimeSettings } from "../api";
import { MarkdownText } from "./MarkdownText";
import { ToolFallback } from "./ToolFallback";
import { TooltipIconButton } from "./TooltipIconButton";
import { motion, AnimatePresence } from "framer-motion";

const isNewChatView = (state: AssistantState) =>
  state.thread.messages.length === 0 && (!state.thread.isLoading || state.threads.isLoading);

type ThreadProps = {
  sessionId?: string;
  messages: AgentMessageRecord[];
  messagePage?: AgentMessagePage;
  messageIndex?: AgentMessageIndex;
  activeRunCount: number;
  pendingPreviewCount: number;
  error: string;
  showWelcome: boolean;
  onLoadEarlierMessages: () => Promise<void>;
  onJumpToMessage: (messageId: string) => Promise<void>;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
};

type VirtualThreadRow =
  | { kind: "summary" }
  | { kind: "load-more" }
  | { kind: "message"; message: AgentMessageRecord; ordinal: number };

export const Thread: FC<ThreadProps> = ({
  sessionId,
  messages,
  messagePage,
  messageIndex,
  activeRunCount,
  pendingPreviewCount,
  error,
  showWelcome,
  onLoadEarlierMessages,
  onJumpToMessage,
  onOpenWorkspaceTab,
}) => {
  const isEmpty = useAuiState(isNewChatView);
  const showEmptyWelcome = showWelcome && isEmpty;
  const scrollParentRef = useRef<HTMLDivElement | null>(null);
  const [expandedMessageIds, setExpandedMessageIds] = useState<Set<string>>(() => new Set());
  const visibleMessages = useMemo(
    () => messages.filter((message) => message.role !== "system"),
    [messages],
  );
  const rows = useMemo<VirtualThreadRow[]>(() => {
    if (showEmptyWelcome) return [];
    const nextRows: VirtualThreadRow[] = [];
    if (messagePage?.hasMoreBefore && messageIndex?.segments.length) nextRows.push({ kind: "summary" });
    if (messagePage?.hasMoreBefore) nextRows.push({ kind: "load-more" });
    visibleMessages.forEach((message, index) => {
      nextRows.push({ kind: "message", message, ordinal: index + 1 });
    });
    return nextRows;
  }, [messageIndex?.segments.length, messagePage?.hasMoreBefore, showEmptyWelcome, visibleMessages]);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: (index) => estimateThreadRowSize(rows[index]),
    overscan: 8,
    getItemKey: (index) => {
      const row = rows[index];
      if (!row) return index;
      if (row.kind === "message") return row.message.id;
      return row.kind;
    },
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const activeMessage = findActiveVirtualMessage({
    virtualRows,
    rows,
    scrollOffset: rowVirtualizer.scrollOffset ?? 0,
    viewportHeight: scrollParentRef.current?.clientHeight ?? 0
  });
  const activeTurnIndex = estimateActiveTurnIndex(messagePage, messages, activeMessage?.id);

  useEffect(() => {
    if (showEmptyWelcome) return;
    if (messagePage?.window.direction === "before" || messagePage?.window.direction === "around") return;
    const element = scrollParentRef.current;
    if (!element) return;
    window.requestAnimationFrame(() => {
      element.scrollTo({ top: element.scrollHeight, behavior: "auto" });
    });
  }, [messagePage?.window.direction, sessionId, showEmptyWelcome, visibleMessages.length]);

  useEffect(() => {
    if (activeRunCount <= 0) return;
    const element = scrollParentRef.current;
    if (!element) return;
    window.requestAnimationFrame(() => {
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    });
  }, [activeRunCount]);

  useEffect(() => {
    const anchorMessageId = messagePage?.window.anchorMessageId;
    if (!anchorMessageId || messagePage?.window.direction !== "around") return;
    const rowIndex = rows.findIndex((row) => row.kind === "message" && row.message.id === anchorMessageId);
    if (rowIndex < 0) return;
    window.requestAnimationFrame(() => {
      rowVirtualizer.scrollToIndex(rowIndex, { align: "center" });
    });
  }, [messagePage?.window.anchorMessageId, messagePage?.window.direction, rows, rowVirtualizer]);

  const toggleMessageExpanded = (messageId: string) => {
    setExpandedMessageIds((current) => {
      const next = new Set(current);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  };

  const scrollToBottom = () => {
    const element = scrollParentRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  };

  return (
    <ThreadPrimitive.Root
      className="aui-root aui-thread-root relative flex h-full min-h-0 flex-col bg-transparent"
      style={{
        ["--thread-max-width" as string]: showEmptyWelcome ? "860px" : "100%",
        ["--composer-bg" as string]: "color-mix(in srgb, var(--agent-panel) 92%, transparent)",
        ["--composer-radius" as string]: "18px",
        ["--composer-padding" as string]: "10px",
      }}
    >
      {!showEmptyWelcome && messageIndex && messageIndex.total >= 6 ? (
        <ConversationIndexRail
          index={messageIndex}
          activeMessageId={activeMessage?.id ?? messagePage?.window.anchorMessageId}
          activeTurnIndex={activeTurnIndex}
          loadedCount={visibleMessages.filter((message) => message.role === "user").length}
          onJumpToMessage={onJumpToMessage}
        />
      ) : null}
      <div
        ref={scrollParentRef}
        className={cn(
          "relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pt-4 [scroll-behavior:auto]",
          showEmptyWelcome && "flex flex-col justify-center pb-[12vh]"
        )}
      >
        {showEmptyWelcome ? (
          <ThreadWelcome onOpenWorkspaceTab={onOpenWorkspaceTab} />
        ) : null}

        {!showEmptyWelcome ? (
          <div className="mb-10 w-full">
            <div
              className="relative w-full"
              style={{ height: rowVirtualizer.getTotalSize() }}
            >
              {virtualRows.map((virtualRow) => {
                const row = rows[virtualRow.index];
                if (!row) return null;
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    className="absolute left-0 top-0 w-full py-2"
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    {row.kind === "summary" && messageIndex?.segments.length ? (
                      <ConversationSummaryStrip
                        segments={messageIndex.segments}
                        onJumpToMessage={onJumpToMessage}
                      />
                    ) : row.kind === "load-more" ? (
                      <div className="mx-auto flex w-full max-w-[var(--thread-max-width)] justify-center px-5">
                        <button
                          type="button"
                          className="rounded-full border border-black/10 bg-white/80 px-3 py-1.5 text-[12px] font-medium text-agent-muted shadow-sm backdrop-blur transition-colors hover:bg-white hover:text-agent-text dark:border-white/10 dark:bg-[#2b2c30]/80 dark:hover:bg-[#34363c]"
                          onClick={() => void onLoadEarlierMessages()}
                        >
                          加载更早对?
                        </button>
                      </div>
                    ) : row.kind === "message" ? (
                      <VirtualAgentMessage
                        message={row.message}
                        expanded={expandedMessageIds.has(row.message.id)}
                        onToggleExpanded={() => toggleMessageExpanded(row.message.id)}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
            <ThinkingIndicator activeRunCount={activeRunCount} />
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "relative z-10 mx-auto flex w-full max-w-[var(--thread-max-width)] shrink-0 flex-col gap-4 overflow-visible bg-transparent pb-4 md:pb-5",
          showEmptyWelcome ? "mt-7" : "mt-auto"
        )}
      >
        <ThreadScrollToBottom onClick={scrollToBottom} />
        <div className="relative w-full">
          <ComposerStatusLine activeRunCount={activeRunCount} pendingPreviewCount={pendingPreviewCount} error={error} />
          <Composer onOpenWorkspaceTab={onOpenWorkspaceTab} />
        </div>
      </div>
    </ThreadPrimitive.Root>
  );
};

const ConversationSummaryStrip: FC<{
  segments: AgentMessageIndex["segments"];
  onJumpToMessage: (messageId: string) => Promise<void>;
}> = ({ segments, onJumpToMessage }) => {
  const visibleSegments = segments.length > 6
    ? [segments[0], ...segments.slice(Math.max(1, segments.length - 5))]
    : segments;
  return (
    <div className="mx-auto grid w-full max-w-[var(--thread-max-width)] gap-2 px-5">
      <div className="text-[11px] font-semibold text-agent-muted">历史摘要</div>
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {visibleSegments.map((segment: any) => (
          <button
            key={segment.id}
            type="button"
            className="min-w-[220px] max-w-[280px] rounded-2xl border border-black/10 bg-white/75 p-3 text-left shadow-sm backdrop-blur transition-colors hover:bg-white dark:border-white/10 dark:bg-[#2b2c30]/75 dark:hover:bg-[#34363c]"
            onClick={() => void onJumpToMessage(segment.startMessageId)}
          >
            <span className="block text-[10px] font-semibold text-agent-muted">
              #{segment.startTurnIndex} - #{segment.endTurnIndex}
            </span>
            <span className="mt-1 block truncate text-[13px] font-semibold text-agent-text">
              {segment.title}
            </span>
            <span className="mt-1 line-clamp-2 text-[11px] leading-4 text-agent-muted">
              {segment.summary || segment.preview || "点击查看这一段对话。"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

const ConversationIndexRail: FC<{
  index: AgentMessageIndex;
  activeMessageId?: string;
  activeTurnIndex?: number;
  loadedCount: number;
  onJumpToMessage: (messageId: string) => Promise<void>;
}> = ({ index, activeMessageId, activeTurnIndex, loadedCount, onJumpToMessage }) => {
  const entries = index.entries;
  const railRef = useRef<HTMLDivElement | null>(null);
  const [hoveredEntry, setHoveredEntry] = useState<{ entry: AgentMessageIndex["entries"][number]; top: number }>();
  if (entries.length === 0) return null;
  const activeEntryId = resolveActiveIndexEntryId(entries, activeMessageId, activeTurnIndex);

  const showEntryPreview = (entry: AgentMessageIndex["entries"][number], element: HTMLElement) => {
    const railRect = railRef.current?.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const top = railRect ? elementRect.top - railRect.top + elementRect.height / 2 : element.offsetTop + element.offsetHeight / 2;
    setHoveredEntry({ entry, top });
  };

  return (
    <div ref={railRef} className="pointer-events-none absolute left-2 top-[calc(50%_-_88px)] z-30 hidden max-h-[46vh] w-9 -translate-y-1/2 flex-col items-center overflow-visible md:flex">
      <div className="mb-1 rounded-full border border-agent-border bg-agent-panel/85 px-1.5 py-0.5 text-[9px] font-semibold text-agent-muted shadow-sm backdrop-blur">
        {loadedCount}/{index.total}
      </div>
      <div className="custom-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-visible py-1 pr-1">
        {entries.map((entry) => {
          const active = activeEntryId === entry.messageId;
          return (
            <button
              key={`${entry.messageId}:${entry.turnIndex}`}
              type="button"
              className="group pointer-events-auto relative flex h-3 w-7 shrink-0 items-center justify-center rounded-full"
              onMouseEnter={(event) => showEntryPreview(entry, event.currentTarget)}
              onMouseLeave={() => setHoveredEntry(undefined)}
              onFocus={(event) => showEntryPreview(entry, event.currentTarget)}
              onBlur={() => setHoveredEntry(undefined)}
              onClick={() => void onJumpToMessage(entry.messageId)}
            >
              <span
                className={cn(
                  "block rounded-full transition-all",
                  active
                    ? "h-[3px] w-7 bg-[#00d1bf] shadow-[0_0_10px_rgba(0,209,191,0.65)]"
                    : "h-[2px] w-2.5 bg-agent-muted/45 group-hover:w-6 group-hover:bg-[#00d1bf]/80"
                )}
              />
            </button>
          );
        })}
      </div>
      {hoveredEntry ? (
        <div
          className="pointer-events-none absolute left-9 z-[60] w-80 -translate-y-1/2 rounded-2xl border border-agent-border bg-agent-panel/95 p-3 text-left text-[12px] text-agent-text shadow-2xl backdrop-blur"
          style={{ top: hoveredEntry.top }}
        >
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-agent-muted">
            {hoveredEntry.entry.bucketLabel} · #{hoveredEntry.entry.turnIndex}
          </span>
          <span className="block truncate text-[13px] font-semibold text-agent-text">
            {hoveredEntry.entry.title || "对话片段"}
          </span>
          <span className="mt-1 line-clamp-3 leading-5 text-agent-muted">
            {hoveredEntry.entry.answerPreview || hoveredEntry.entry.preview || "无预览文本"}
          </span>
        </div>
      ) : null}
      {index.sparseStep > 1 ? (
        <div className="mt-2 rounded-full bg-agent-surface px-1.5 py-0.5 text-[9px] text-agent-muted">
          /{index.sparseStep}
        </div>
      ) : null}
    </div>
  );
};

function resolveActiveIndexEntryId(
  entries: AgentMessageIndex["entries"],
  activeMessageId?: string,
  activeTurnIndex?: number
) {
  if (activeMessageId && entries.some((entry) => entry.messageId === activeMessageId)) return activeMessageId;
  if (!activeTurnIndex) return undefined;
  return entries.reduce((closest, entry) => {
    if (!closest) return entry;
    return Math.abs(entry.turnIndex - activeTurnIndex) < Math.abs(closest.turnIndex - activeTurnIndex)
      ? entry
      : closest;
  }, undefined as AgentMessageIndex["entries"][number] | undefined)?.messageId;
}

function findActiveVirtualMessage(input: {
  virtualRows: Array<{ index: number; start: number; size: number }>;
  rows: VirtualThreadRow[];
  scrollOffset: number;
  viewportHeight: number;
}) {
  const center = input.scrollOffset + input.viewportHeight / 2;
  let active: AgentMessageRecord | undefined;
  let activeDistance = Number.POSITIVE_INFINITY;
  for (const virtualRow of input.virtualRows) {
    const row = input.rows[virtualRow.index];
    if (row?.kind !== "message") continue;
    const rowCenter = virtualRow.start + virtualRow.size / 2;
    const distance = Math.abs(rowCenter - center);
    if (distance < activeDistance) {
      activeDistance = distance;
      active = row.message;
    }
  }
  return active;
}

function estimateActiveTurnIndex(
  messagePage: AgentMessagePage | undefined,
  messages: AgentMessageRecord[],
  activeMessageId: string | undefined
) {
  if (!messagePage || !activeMessageId) return undefined;
  const localIndex = messages.findIndex((message) => message.id === activeMessageId);
  if (localIndex < 0) return undefined;
  const loadedCount = messagePage.messages.length;
  if (!messagePage.hasMoreBefore) return localIndex + 1;
  if (messagePage.window.direction === "latest") {
    return Math.max(1, messagePage.total - loadedCount + localIndex + 1);
  }
  if (messagePage.window.direction === "around" && messagePage.window.turnIndex) {
    const start = Math.max(1, messagePage.window.turnIndex - Math.floor(messagePage.window.limit / 2));
    return start + localIndex;
  }
  return undefined;
}

const LONG_MESSAGE_TEXT_LENGTH = 3600;

function estimateThreadRowSize(row?: VirtualThreadRow) {
  if (!row) return 128;
  if (row.kind === "summary") return 164;
  if (row.kind === "load-more") return 52;
  const contentLength = row.message.content.length;
  if (row.message.role === "user") return Math.min(260, 86 + contentLength / 9);
  if (contentLength > LONG_MESSAGE_TEXT_LENGTH) return 560;
  return Math.min(760, 128 + contentLength / 5.8);
}

function formatMessageTime(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getVisibleMessageContent(content: string, expanded: boolean) {
  if (expanded || content.length <= LONG_MESSAGE_TEXT_LENGTH) return content;
  return `${content.slice(0, LONG_MESSAGE_TEXT_LENGTH).trimEnd()}\n\n……`;
}

const VirtualAgentMessage = memo(function VirtualAgentMessage({
  message,
  expanded,
  onToggleExpanded,
}: {
  message: AgentMessageRecord;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  if (message.role === "user") {
    return <VirtualUserMessage message={message} expanded={expanded} onToggleExpanded={onToggleExpanded} />;
  }
  if (message.role === "assistant") {
    if (!message.content.trim()) return null;
    if (isRuntimeErrorMessage(message)) return <VirtualRuntimeErrorMessage message={message} />;
    return <VirtualAssistantMessage message={message} expanded={expanded} onToggleExpanded={onToggleExpanded} />;
  }
  return null;
});


function isRuntimeErrorMessage(message: AgentMessageRecord) {
  return message.metadata?.runtimeError === true;
}

function getMetadataString(metadata: Record<string, unknown>, key: string) {
  const value = metadata[key];
  return typeof value === "string" ? value : "";
}

function getRuntimeErrorSummary(message: AgentMessageRecord) {
  const detail = getMetadataString(message.metadata, "errorMessage").trim();
  if (detail) return detail.split("\n")[0] || "Agent 运行失败";
  const contentLine = message.content.split("\n").map((line) => line.trim()).find((line) => line.startsWith("原因："));
  return contentLine?.replace(/^原因：/, "").trim() || "Agent 运行失败";
}

const VirtualRuntimeErrorMessage: FC<{ message: AgentMessageRecord }> = ({ message }) => {
  const [expanded, setExpanded] = useState(false);
  const summary = getRuntimeErrorSummary(message);
  const rawDetail = getMetadataString(message.metadata, "errorMessage") || message.content;
  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto flex w-full max-w-[var(--thread-max-width)] gap-3 px-5 [contain-intrinsic-size:auto_170px] [content-visibility:auto]"
      data-role="assistant"
      data-message-id={message.id}
    >
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
        <img
          src="/taptap-maker/tap-BM8wfTgR.webp"
          alt="Bot Avatar"
          className="h-full w-full rounded-full object-cover"
        />
      </div>
      <div className="min-w-0 flex-1 pt-1">
        <div className="rounded-2xl border border-[#ff6b6b]/25 bg-[#ff4d4f]/10 p-4 text-[#ffd6d6] shadow-sm dark:border-[#ff6b6b]/25 dark:bg-[#ff4d4f]/10">
          <div className="flex items-start gap-3">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#ff6b6b] shadow-[0_0_10px_rgba(255,107,107,0.6)]" />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold text-[#ffb4b4]">Agent 运行失败</div>
              <div className="mt-1 break-words text-[13px] leading-5 text-[#ffd6d6]">{summary}</div>
              <button
                type="button"
                className="mt-3 rounded-full border border-[#ff6b6b]/25 px-2.5 py-1 text-[12px] font-medium text-[#ffb4b4] transition-colors hover:bg-[#ff6b6b]/10"
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? "收起详情" : "展开详情"}
              </button>
              {expanded ? (
                <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-black/25 p-3 text-[12px] leading-5 text-[#ffe2e2] custom-scrollbar">{rawDetail}</pre>
              ) : null}
            </div>
          </div>
        </div>
        <VirtualMessageFooter
          content={message.content}
          createdAt={message.createdAt}
          isLong={false}
          expanded={false}
          onToggleExpanded={() => undefined}
        />
      </div>
    </div>
  );
};

const VirtualAssistantMessage: FC<{
  message: AgentMessageRecord;
  expanded: boolean;
  onToggleExpanded: () => void;
}> = ({ message, expanded, onToggleExpanded }) => {
  const isLong = message.content.length > LONG_MESSAGE_TEXT_LENGTH;
  const visibleContent = getVisibleMessageContent(message.content, expanded);
  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto flex w-full max-w-[var(--thread-max-width)] gap-3 px-5 [contain-intrinsic-size:auto_220px] [content-visibility:auto]"
      data-role="assistant"
      data-message-id={message.id}
    >
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
        <img
          src="/taptap-maker/tap-BM8wfTgR.webp"
          alt="Bot Avatar"
          className="h-full w-full rounded-full object-cover"
        />
      </div>
      <div className="min-w-0 flex-1 pt-1">
        <div className="min-w-0 max-w-full break-words text-[15px] leading-7 text-[#1f2328] dark:text-agent-text">
          <RawMarkdownText>{visibleContent}</RawMarkdownText>
        </div>
        <VirtualMessageFooter
          content={message.content}
          createdAt={message.createdAt}
          isLong={isLong}
          expanded={expanded}
          onToggleExpanded={onToggleExpanded}
        />
      </div>
    </div>
  );
};

const VirtualUserMessage: FC<{
  message: AgentMessageRecord;
  expanded: boolean;
  onToggleExpanded: () => void;
}> = ({ message, expanded, onToggleExpanded }) => {
  const isLong = message.content.length > LONG_MESSAGE_TEXT_LENGTH;
  const visibleContent = getVisibleMessageContent(message.content, expanded);
  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto grid w-full max-w-[var(--thread-max-width)] grid-cols-[minmax(42px,1fr)_auto] gap-y-1.5 px-5 [contain-intrinsic-size:auto_120px] [content-visibility:auto] [&:where(>*)]:col-start-2"
      data-role="user"
      data-message-id={message.id}
    >
      <div className="relative col-start-2 min-w-0">
        <div className="peer relative ml-auto w-fit max-w-[min(520px,80%)] rounded-[18px] rounded-br-[4px] border border-[#a7eae2] bg-gradient-to-br from-[#e6fcf9] to-[#d0f5f1] px-4 py-2 text-[15px] leading-6 text-[#093530] shadow-sm empty:hidden dark:border-white/5 dark:from-[#21242d] dark:to-[#262a35] dark:text-[#f4f6fb]">
          <div className="min-w-0 max-w-full whitespace-pre-wrap break-words">
            {visibleContent}
          </div>
        </div>
        <VirtualMessageFooter
          align="right"
          content={message.content}
          createdAt={message.createdAt}
          isLong={isLong}
          expanded={expanded}
          onToggleExpanded={onToggleExpanded}
        />
      </div>
    </div>
  );
};

const VirtualMessageFooter: FC<{
  content: string;
  createdAt: string;
  isLong: boolean;
  expanded: boolean;
  align?: "left" | "right";
  onToggleExpanded: () => void;
}> = ({ content, createdAt, isLong, expanded, align = "left", onToggleExpanded }) => {
  const [copied, setCopied] = useState(false);

  async function copyMessage() {
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div
      className={cn(
        "mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100",
        align === "right" ? "justify-end" : "justify-start"
      )}
    >
      <span>{formatMessageTime(createdAt)}</span>
      <button
        type="button"
        className="rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
        onClick={() => void copyMessage()}
      >
        {copied ? "已复制" : "复制"}
      </button>
      {isLong ? (
        <button
          type="button"
          className="rounded-full px-2 py-1 font-medium text-[#00a99a] transition-colors hover:bg-[#00d1bf]/10 dark:text-[#00d1bf]"
          onClick={onToggleExpanded}
        >
          {expanded ? "收起" : "展开完整内容"}
        </button>
      ) : null}
    </div>
  );
};

const RawMarkdownText: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="min-w-0 max-w-full break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_a]:text-[#008f84] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-agent-border [&_blockquote]:pl-3 [&_blockquote]:text-agent-muted [&_code]:rounded-md [&_code]:bg-black/5 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.92em] [&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-3 [&_pre]:my-3 [&_pre]:max-h-[440px] [&_pre]:overflow-auto [&_pre]:rounded-2xl [&_pre]:bg-[#111318] [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:leading-6 [&_pre]:text-[#f4f6fb] [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-auto [&_td]:border [&_td]:border-agent-border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-agent-border [&_th]:px-2 [&_th]:py-1 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5">
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{String(children ?? "")}</ReactMarkdown>
  </div>
);

const ThreadMessage: FC = () => {
  const role = useAuiState((state) => state.message.role);
  const isEditing = useAuiState((state) => state.message.composer.isEditing);

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
    >
      {isEditing ? <EditComposer /> : role === "user" ? <UserMessage /> : <AssistantMessage />}
    </motion.div>
  );
};

const ThreadScrollToBottom: FC<{ onClick: () => void }> = ({ onClick }) => (
  <TooltipIconButton
    tooltip="滚动到底部"
    variant="outline"
    className="absolute -top-14 z-20 self-center !h-10 !w-10 !p-2.5 rounded-full border border-[#00d1bf]/20 bg-[#f4f6fb]/90 text-[#00d1bf] shadow-xl backdrop-blur-xl hover:bg-white hover:text-[#00c6b5] transition-all dark:bg-[#27292f]/80 dark:border-white/10"
    onClick={onClick}
  >
    <ArrowDownIcon className="h-5 w-5" />
  </TooltipIconButton>
);

const ThreadWelcome: FC<{ onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void }> = ({ onOpenWorkspaceTab }) => (
  <div className="pointer-events-none mx-auto flex w-full max-w-[var(--thread-max-width)] flex-col items-center justify-center px-4">
    <h1 className="m-0 text-center text-[26px] font-semibold tracking-normal text-[#101217] dark:text-agent-text">
      你想做一个什么样的游戏？
    </h1>
  </div>
);

function formatAgentStatusError(error: string) {
  const raw = error.trim();
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as { message?: unknown; error?: unknown; statusCode?: unknown };
    const message = typeof parsed.message === "string"
      ? parsed.message
      : typeof parsed.error === "string"
        ? parsed.error
        : raw;
    if (typeof parsed.statusCode === "number" && parsed.statusCode >= 500) {
      return `Agent 运行失败：${message}`;
    }
    return message;
  } catch {
    return raw;
  }
}

const ComposerStatusLine: FC<{
  activeRunCount: number;
  pendingPreviewCount: number;
  error: string;
}> = ({ activeRunCount, pendingPreviewCount, error }) => {
  const statusError = formatAgentStatusError(error);
  if (statusError) {
    return (
      <div className="absolute -top-10 left-4 z-10 flex h-7 items-center gap-2 rounded-full border border-[#b03939]/25 bg-[#b03939]/10 px-3 text-[11px] text-[#b03939] shadow-sm backdrop-blur-md">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#b03939]" />
        <span className="truncate" title={error}>Needs input · {statusError}</span>
      </div>
    );
  }
  if (pendingPreviewCount > 0) {
    return (
      <div className="absolute -top-10 left-4 z-10 flex h-7 items-center gap-2 rounded-full border border-agent-warning/25 bg-agent-warning/10 px-3 text-[11px] text-agent-warning shadow-sm backdrop-blur-md">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-agent-warning" />
        <span className="truncate">Needs input · {pendingPreviewCount} 个动作待审批</span>
      </div>
    );
  }
  return null;
};

const ThinkingIndicator: FC<{ activeRunCount: number }> = ({ activeRunCount }) => {
  const isRunning = useAuiState((state) => state.thread.isRunning);
  if (!isRunning && activeRunCount === 0) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
      className="group relative mx-auto mb-5 flex w-full max-w-[var(--thread-max-width)] gap-3 px-5"
    >
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
        <img
          src="/taptap-maker/tap-BM8wfTgR.webp"
          alt="Bot Avatar"
          className="h-full w-full rounded-full object-cover"
        />
      </div>
      <div className="min-w-0 flex-1 pt-2">
        <div className="inline-flex items-center gap-2 rounded-2xl border border-black/10 bg-white/70 px-3 py-2 text-[13px] text-agent-muted shadow-sm backdrop-blur dark:border-white/10 dark:bg-[#2b2c30]/70">
          <span className="flex h-4 items-center gap-1.5 opacity-80">
            <motion.span animate={{ scale: [1, 1.4, 1], opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0 }} className="h-1.5 w-1.5 rounded-full bg-[#00d1bf] dark:bg-[#00c6b5]" />
            <motion.span animate={{ scale: [1, 1.4, 1], opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0.2 }} className="h-1.5 w-1.5 rounded-full bg-[#00d1bf] dark:bg-[#00c6b5]" />
            <motion.span animate={{ scale: [1, 1.4, 1], opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0.4 }} className="h-1.5 w-1.5 rounded-full bg-[#00d1bf] dark:bg-[#00c6b5]" />
          </span>
          <span>正在调用 Agent runtime...</span>
        </div>
      </div>
    </motion.div>
  );
};

type PermissionMode = "ask" | "auto-risk" | "full-access";
type WorkStatusMode = "readonly" | "ask" | "plan" | "goal" | "learn";

type AgentModelId = "gpt-5.5" | "gpt-5.4" | "gpt-5.4-mini" | "gpt-5.3-codex-spark";

const agentModelOptions: Array<{ value: AgentModelId; label: string; description: string }> = [
  { value: "gpt-5.5", label: "GPT-5.5", description: "复杂编码、长链路修复和深度规划" },
  { value: "gpt-5.4", label: "GPT-5.4", description: "通用 Agent 工作" },
  { value: "gpt-5.4-mini", label: "GPT-5.4-Mini", description: "轻量任务和更快响应" },
  { value: "gpt-5.3-codex-spark", label: "GPT-5.3-Codex-Spark", description: "快速文本迭代" },
];

const reasoningEffortOptions: Array<{ value: AgentReasoningEffort; label: string; displayLabel: string; description: string }> = [
  { value: "low", label: "低", displayLabel: "低", description: "更快响应，适合简单改动" },
  { value: "medium", label: "中", displayLabel: "中", description: "速度和质量均衡" },
  { value: "high", label: "高", displayLabel: "高", description: "复杂任务默认选择" },
  { value: "xhigh", label: "超高", displayLabel: "Max", description: "最深思考，响应更慢" },
];

const permissionModes: Array<{
  value: PermissionMode;
  label: string;
  description: string;
  icon: FC<{ className?: string }>;
}> = [
  { value: "ask", label: "请求批准", description: "编辑外部文件和使用互联网时始终询问", icon: HandIcon },
  { value: "auto-risk", label: "替我批准", description: "仅对检测到的风险操作请求批准", icon: ShieldCheckIcon },
  { value: "full-access", label: "完全访问权限", description: "在项目沙箱内默认完全访问", icon: ShieldCheckIcon },
];

const workStatusModes: Array<{
  value: WorkStatusMode;
  label: string;
  description: string;
  icon: FC<{ className?: string }>;
}> = [
  { value: "readonly", label: "只读模式", description: "只分析和回答，不主动修改文件", icon: EyeIcon },
  { value: "ask", label: "询问模式", description: "围绕你的建议给出 A/B/C/D 选项", icon: MessageCircleQuestionIcon },
  { value: "plan", label: "计划模式", description: "先拆计划和验收点，再等待执行确认", icon: ClipboardListIcon },
  { value: "goal", label: "目标模式", description: "持续推进一个明确目标直到完成", icon: TargetIcon },
  { value: "learn", label: "学习模式", description: "把项目经验沉淀为可复用知识", icon: BookOpenIcon },
];

const Composer: FC<{ onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void }> = ({ onOpenWorkspaceTab }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [permissionMode, setPermissionMode] = useState<PermissionMode>("full-access");
  const [workStatusMode, setWorkStatusMode] = useState<WorkStatusMode>("goal");
  const [permissionMenuOpen, setPermissionMenuOpen] = useState(false);
  const [workStatusMenuOpen, setWorkStatusMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSettings, setModelSettings] = useState<AgentRuntimeSettings>();
  const [modelSettingsBusy, setModelSettingsBusy] = useState(false);
  const selectedPermissionMode = permissionModes.find((mode) => mode.value === permissionMode) ?? permissionModes[0];
  const selectedWorkStatusMode = workStatusModes.find((mode) => mode.value === workStatusMode) ?? workStatusModes[0];

  useEffect(() => {
    let cancelled = false;
    void getAgentRuntimeSettings()
      .then((settings) => {
        if (!cancelled) setModelSettings(settings);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function updateModelSettings(input: { modelId?: string; reasoningEffort?: AgentReasoningEffort }) {
    const nextModelId = input.modelId ?? modelSettings?.modelId ?? "gpt-5.5";
    const nextReasoningEffort = input.reasoningEffort ?? modelSettings?.reasoningEffort ?? "high";
    setModelSettingsBusy(true);
    try {
      const result = await saveAgentRuntimeSettings({
        provider: "codex-cli",
        modelId: nextModelId,
        reasoningEffort: nextReasoningEffort,
      });
      setModelSettings(result.settings);
    } finally {
      setModelSettingsBusy(false);
    }
  }

  return (
    <ComposerPrimitive.Root className="relative flex w-full flex-col px-4">
      <div className="agent-composer-shell flex w-full flex-col rounded-[18px] border border-[#d6d9de] bg-white shadow-[0_4px_18px_rgba(15,23,42,0.12)] transition-shadow hover:shadow-[0_8px_24px_rgba(15,23,42,0.14)] focus-within:shadow-[0_8px_24px_rgba(15,23,42,0.14)] dark:border-white/12 dark:bg-[#2a2b30] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24)]">
        <ComposerPrimitive.Input
          placeholder="提出创意、问题，或随便聊聊..."
          className="max-h-[180px] min-h-[58px] w-full resize-none overflow-y-auto bg-transparent px-4 pt-4 font-sans text-[15px] font-normal leading-relaxed text-[#1f2328] outline-none placeholder:font-normal placeholder:text-[#8b8f97] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 md:text-[15px] dark:text-[#f4f6fb] dark:placeholder:text-[#8f949f]"
          rows={1}
          autoFocus
          aria-label="Agent Message Input"
        />
        <div className="flex items-center justify-between gap-2 px-4 pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative flex shrink-0 items-center">
              <TooltipIconButton
                tooltip="添加附件"
                className={cn("h-8 w-8 rounded-full bg-gray-100 text-[#4b5563] shadow-sm transition-all duration-300 hover:bg-gray-200 dark:bg-[#3a3b40] dark:text-agent-muted dark:hover:bg-[#4a4b50]", isExpanded && "rotate-45")}
                onClick={() => setIsExpanded(!isExpanded)}
              >
                <PlusIcon className="h-4 w-4 shrink-0" />
              </TooltipIconButton>
              <AnimatePresence>
                {isExpanded && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsExpanded(false)} />
                    <motion.div
                      className="absolute bottom-full left-0 z-50 mb-2 flex w-36 flex-col overflow-hidden rounded-xl border border-black/10 bg-white p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] dark:border-white/10 dark:bg-[#2b2c30]"
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      transition={{ type: "spring", stiffness: 400, damping: 25 }}
                    >
                      <button
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] text-agent-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                        onClick={() => { setIsExpanded(false); onOpenWorkspaceTab("files"); }}
                      >
                        <FileUpIcon className="h-4 w-4 shrink-0 text-agent-muted" />
                        上传文件
                      </button>
                      <button
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] text-agent-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                        onClick={() => { setIsExpanded(false); onOpenWorkspaceTab("files"); }}
                      >
                        <FolderUpIcon className="h-4 w-4 shrink-0 text-agent-muted" />
                        上传文件夹
                      </button>
                      <div className="my-1 h-[1px] w-full bg-black/5 dark:bg-white/5" />
                      <button
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] text-agent-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                        onClick={() => { setIsExpanded(false); onOpenWorkspaceTab("overview"); }}
                      >
                        <Gamepad2Icon className="h-4 w-4 shrink-0 text-agent-muted" />
                        项目设定
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
            <div className="relative">
              <button
                type="button"
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors",
                  permissionMode === "full-access"
                    ? "border-[#ff7a2f]/20 bg-[#ff7a2f]/10 text-[#ff7a2f] hover:bg-[#ff7a2f]/15"
                    : "border-black/5 bg-gray-50/50 text-agent-muted hover:bg-black/5 dark:border-white/5 dark:bg-[#323337]/50 dark:hover:bg-white/5"
                )}
                onClick={() => {
                  setPermissionMenuOpen((open) => !open);
                  setWorkStatusMenuOpen(false);
                  setModelMenuOpen(false);
                }}
              >
                <selectedPermissionMode.icon className="h-3.5 w-3.5 shrink-0" />
                {selectedPermissionMode.label}
              </button>
              <AnimatePresence>
                {permissionMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setPermissionMenuOpen(false)} />
                    <motion.div
                      className="absolute bottom-full left-0 z-50 mb-2 w-[330px] overflow-hidden rounded-2xl border border-black/10 bg-white p-2 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 420, damping: 28 }}
                    >
                      <div className="px-3 py-2 text-[12px] font-semibold text-agent-muted">
                        应如何批准 Agent 操作？
                      </div>
                      {permissionModes.map((mode) => (
                        <button
                          key={mode.value}
                          type="button"
                          className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                          onClick={() => {
                            setPermissionMode(mode.value);
                            setPermissionMenuOpen(false);
                          }}
                        >
                          <mode.icon className="mt-0.5 h-4 w-4 shrink-0 text-agent-muted" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold text-agent-text">{mode.label}</span>
                            <span className="mt-0.5 block text-[12px] leading-snug text-agent-muted">{mode.description}</span>
                          </span>
                          {permissionMode === mode.value ? <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#ff7a2f]" /> : null}
                        </button>
                      ))}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
            <div className="relative">
              <button
                type="button"
                className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-agent-muted transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                onClick={() => {
                  setWorkStatusMenuOpen((open) => !open);
                  setPermissionMenuOpen(false);
                  setModelMenuOpen(false);
                }}
              >
                <selectedWorkStatusMode.icon className="h-3.5 w-3.5 shrink-0" />
                {selectedWorkStatusMode.label}
              </button>
              <AnimatePresence>
                {workStatusMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setWorkStatusMenuOpen(false)} />
                    <motion.div
                      className="absolute bottom-full left-0 z-50 mb-2 w-[300px] overflow-hidden rounded-2xl border border-black/10 bg-white p-2 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 420, damping: 28 }}
                    >
                      <div className="px-3 py-2 text-[12px] font-semibold text-agent-muted">
                        工作状态
                      </div>
                      {workStatusModes.map((mode) => (
                        <button
                          key={mode.value}
                          type="button"
                          className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                          onClick={() => {
                            setWorkStatusMode(mode.value);
                            setWorkStatusMenuOpen(false);
                          }}
                        >
                          <mode.icon className="mt-0.5 h-4 w-4 shrink-0 text-agent-muted" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold text-agent-text">{mode.label}</span>
                            <span className="mt-0.5 block text-[12px] leading-snug text-agent-muted">{mode.description}</span>
                          </span>
                          {workStatusMode === mode.value ? <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#00d1bf]" /> : null}
                        </button>
                      ))}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <AgentModelMenu
              settings={modelSettings}
              busy={modelSettingsBusy}
              open={modelMenuOpen}
              onOpenChange={(open) => {
                setModelMenuOpen(open);
                if (open) {
                  setPermissionMenuOpen(false);
                  setWorkStatusMenuOpen(false);
                }
              }}
              onSelectModel={(modelId) => updateModelSettings({ modelId })}
              onSelectReasoningEffort={(reasoningEffort) => updateModelSettings({ reasoningEffort })}
            />
            <AuiIf condition={(state) => !state.thread.isRunning}>
              <ComposerPrimitive.Send asChild>
                <TooltipIconButton tooltip="发送消息" className="h-9 w-9 rounded-full bg-[#00d1bf] text-[#062421] shadow-[0_0_12px_rgba(0,209,191,0.4)] transition-all hover:bg-[#00e2cf] hover:shadow-[0_0_16px_rgba(0,209,191,0.6)]">
                  <ArrowUpIcon className="h-5 w-5 shrink-0" />
                </TooltipIconButton>
              </ComposerPrimitive.Send>
            </AuiIf>
            <AuiIf condition={(state) => state.thread.isRunning}>
              <ComposerPrimitive.Cancel asChild>
                <TooltipIconButton tooltip="停止生成" className="h-8 w-8 rounded-full border border-agent-border bg-agent-panel text-agent-text shadow-sm hover:bg-agent-surface">
                  <SquareIcon className="h-4 w-4 shrink-0 fill-current" />
                </TooltipIconButton>
              </ComposerPrimitive.Cancel>
            </AuiIf>
          </div>
        </div>
      </div>
    </ComposerPrimitive.Root>
  );
};


function formatModelLabel(modelId?: string) {
  if (!modelId?.trim()) return "GPT-5.5";
  return agentModelOptions.find((model) => model.value === modelId)?.label ?? modelId.trim();
}

function formatCompactModelLabel(modelId?: string) {
  const value = modelId?.trim() || "gpt-5.5";
  if (value === "gpt-5.5") return "5.5";
  if (value === "gpt-5.4") return "5.4";
  if (value === "gpt-5.4-mini") return "Mini";
  if (value === "gpt-5.3-codex-spark") return "Spark";
  return value;
}

function formatReasoningLabel(value?: AgentReasoningEffort) {
  return reasoningEffortOptions.find((option) => option.value === value)?.displayLabel ?? "高";
}

const AgentModelMenu: FC<{
  settings?: AgentRuntimeSettings;
  busy: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectModel: (modelId: string) => Promise<void>;
  onSelectReasoningEffort: (reasoningEffort: AgentReasoningEffort) => Promise<void>;
}> = ({ settings, busy, open, onOpenChange, onSelectModel, onSelectReasoningEffort }) => {
  const selectedModelId = settings?.modelId?.trim() || "gpt-5.5";
  const selectedReasoningEffort = settings?.reasoningEffort ?? "high";
  const modelRows = agentModelOptions.some((model) => model.value === selectedModelId)
    ? agentModelOptions
    : [{ value: selectedModelId, label: selectedModelId, description: "当前已保存模型" }, ...agentModelOptions];

  async function selectModel(modelId: string) {
    await onSelectModel(modelId);
    onOpenChange(false);
  }

  async function selectReasoningEffort(reasoningEffort: AgentReasoningEffort) {
    await onSelectReasoningEffort(reasoningEffort);
    onOpenChange(false);
  }

  return (
    <div className="relative">
      <button
        type="button"
        className={cn(
          "flex h-7 w-[86px] items-center gap-1 rounded-full border px-2 text-[12px] font-medium transition-colors",
          "border-black/5 bg-gray-50/50 text-agent-muted hover:bg-black/5 hover:text-agent-text dark:border-white/5 dark:bg-[#323337]/50 dark:hover:bg-white/5",
          open && "border-[#00d1bf]/30 bg-[#00d1bf]/10 text-[#00d1bf]"
        )}
        disabled={busy}
        onClick={() => onOpenChange(!open)}
        title={`模型：${formatModelLabel(selectedModelId)}，推理：${formatReasoningLabel(selectedReasoningEffort)}`}
      >
        <span className="min-w-0 flex-1 truncate text-left">{formatCompactModelLabel(selectedModelId)}</span>
        <span className="shrink-0 text-agent-subtle">{formatReasoningLabel(selectedReasoningEffort)}</span>
        <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => onOpenChange(false)} />
            <motion.div
              className="absolute bottom-full right-0 z-[10000] mb-2 grid w-[254px] grid-cols-[minmax(0,1fr)_76px] gap-2 overflow-hidden rounded-2xl border border-black/10 bg-white p-2 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <div className="min-w-0">
                <div className="px-2 py-1.5 text-[11px] font-semibold text-agent-muted">模型</div>
                <div className="max-h-[162px] overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
                  {modelRows.map((model) => {
                    const selected = selectedModelId === model.value;
                    return (
                      <button
                        key={model.value}
                        type="button"
                        className={cn(
                          "flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-black/5 dark:hover:bg-white/5",
                          selected ? "text-[#00a99b] dark:text-[#00d1bf]" : "text-agent-text"
                        )}
                        onClick={() => void selectModel(model.value)}
                        title={`${model.label} · ${model.description}`}
                      >
                        <span className="min-w-0 flex-1 truncate">{model.label}</span>
                        {selected ? <CheckIcon className="h-3.5 w-3.5 shrink-0" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="min-w-0 border-l border-black/10 pl-2 dark:border-white/10">
                <div className="px-1 py-1.5 text-[11px] font-semibold text-agent-muted">思考</div>
                <div className="grid gap-1">
                  {reasoningEffortOptions.map((option) => {
                    const selected = selectedReasoningEffort === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={cn(
                          "flex w-full items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-black/5 dark:hover:bg-white/5",
                          selected ? "bg-[#00d1bf]/10 text-[#00a99b] dark:text-[#00d1bf]" : "text-agent-text"
                        )}
                        onClick={() => void selectReasoningEffort(option.value)}
                        title={option.description}
                      >
                        <span className="truncate">{option.displayLabel}</span>
                        {selected ? <CheckIcon className="h-3.5 w-3.5 shrink-0" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

const MessageError: FC = () => (
  <MessagePrimitive.Error>
    <ErrorPrimitive.Root className="mt-2 rounded-card border border-[#d95f5f]/30 bg-[#d95f5f]/10 p-3 text-sm text-[#b03939]">
      <ErrorPrimitive.Message className="line-clamp-2" />
    </ErrorPrimitive.Root>
  </MessagePrimitive.Error>
);

const AssistantMessage: FC = () => (
  <MessagePrimitive.Root className="group relative mx-auto mb-5 flex w-full max-w-[var(--thread-max-width)] gap-3 px-5" data-role="assistant">
    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
      <img
        src="/taptap-maker/tap-BM8wfTgR.webp"
        alt="Bot Avatar"
        className="h-full w-full rounded-full object-cover"
      />
    </div>
    <div className="min-w-0 flex-1 pt-1">
      <div className="min-w-0 max-w-full break-words rounded-none p-0 text-[15px] leading-7 text-[#1f2328] shadow-none [contain-intrinsic-size:auto_24px] [content-visibility:auto] dark:text-agent-text">
        <MessagePrimitive.Parts>
          {({ part }) => {
            if (part.type === "text") return <MarkdownText />;
            if (part.type === "tool-call") return part.toolUI ?? <ToolFallback {...part} />;
            return null;
          }}
        </MessagePrimitive.Parts>
        <MessageError />
      </div>
      <div className="mt-2 flex min-h-7 items-center gap-2">
        <AssistantActionBar />
        <BranchPicker />
      </div>
    </div>
  </MessagePrimitive.Root>
);

const AssistantActionBar: FC = () => (
  <ActionBarPrimitive.Root
    hideWhenRunning
    autohide="not-last"
    className="flex gap-1 text-agent-subtle opacity-0 transition group-hover:opacity-100"
  >
    <ActionBarPrimitive.Copy asChild>
      <TooltipIconButton tooltip="复制">
        <AuiIf condition={(state) => state.message.isCopied}>
          <CheckIcon className="h-3.5 w-3.5" />
        </AuiIf>
        <AuiIf condition={(state) => !state.message.isCopied}>
          <CopyIcon className="h-3.5 w-3.5" />
        </AuiIf>
      </TooltipIconButton>
    </ActionBarPrimitive.Copy>
    <ActionBarPrimitive.Reload asChild>
      <TooltipIconButton tooltip="重新生成">
        <RefreshCwIcon className="h-3.5 w-3.5" />
      </TooltipIconButton>
    </ActionBarPrimitive.Reload>
  </ActionBarPrimitive.Root>
);

const UserMessage: FC = () => (
  <MessagePrimitive.Root
    className="fade-in slide-in-from-bottom-1 animate-in group mx-auto mb-5 grid w-full max-w-[var(--thread-max-width)] grid-cols-[minmax(42px,1fr)_auto] content-start gap-y-1.5 px-5 duration-150 [&:where(>*)]:col-start-2"
    data-role="user"
  >
    <div className="relative col-start-2 min-w-0">
      <div className="peer relative ml-auto w-fit max-w-[min(340px,80%)] rounded-[18px] rounded-br-[4px] border border-[#a7eae2] bg-gradient-to-br from-[#e6fcf9] to-[#d0f5f1] px-4 py-2 text-[15px] leading-6 text-[#093530] shadow-sm empty:hidden dark:border-white/5 dark:from-[#21242d] dark:to-[#262a35] dark:text-[#f4f6fb]">
        <div className="min-h-0 min-w-0 max-w-full break-words rounded-none p-0 shadow-none">
          <div className="whitespace-pre-wrap text-[15px] leading-6">
        <MessagePrimitive.Parts />
          </div>
        </div>
      </div>
      <div className="absolute top-1/2 left-0 -translate-x-full -translate-y-1/2 pr-2 peer-empty:hidden">
        <UserActionBar />
      </div>
    </div>
    <BranchPicker className="col-span-full col-start-1 row-start-3 -mr-1 justify-end" />
  </MessagePrimitive.Root>
);

const UserActionBar: FC = () => (
  <ActionBarPrimitive.Root hideWhenRunning autohide="not-last" className="flex gap-1 text-agent-subtle opacity-0 transition group-hover:opacity-100">
    <ActionBarPrimitive.Edit asChild>
      <TooltipIconButton tooltip="编辑">
        <PencilIcon className="h-3.5 w-3.5" />
      </TooltipIconButton>
    </ActionBarPrimitive.Edit>
  </ActionBarPrimitive.Root>
);

const EditComposer: FC = () => (
  <MessagePrimitive.Root className="flex flex-col px-4 mb-4">
    <ComposerPrimitive.Root className="ms-auto flex w-full max-w-[85%] flex-col rounded-card border border-agent-border bg-agent-panel shadow-sm">
      <ComposerPrimitive.Input className="min-h-14 w-full resize-none bg-transparent px-4 pt-3 pb-1 font-sans text-[13px] font-normal text-agent-text outline-none" autoFocus />
      <div className="mx-3 mb-3 mt-2 flex items-center justify-end gap-2">
        <ComposerPrimitive.Cancel asChild>
          <Button type="button" variant="ghost" className="h-7 text-agent-subtle hover:text-agent-text hover:bg-agent-surface">取消</Button>
        </ComposerPrimitive.Cancel>
        <ComposerPrimitive.Send asChild>
          <Button type="button" className="h-7 bg-agent-accent text-white hover:brightness-110">更新</Button>
        </ComposerPrimitive.Send>
      </div>
    </ComposerPrimitive.Root>
  </MessagePrimitive.Root>
);

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({ className, ...rest }) => (
  <BranchPickerPrimitive.Root
    hideWhenSingleBranch
    className={cn("-ms-2 me-2 inline-flex items-center text-xs font-medium text-agent-subtle", className)}
    {...rest}
  >
    <BranchPickerPrimitive.Previous asChild>
      <TooltipIconButton tooltip="上一条">
        <ChevronLeftIcon className="h-3.5 w-3.5" />
      </TooltipIconButton>
    </BranchPickerPrimitive.Previous>
    <span>
      <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
    </span>
    <BranchPickerPrimitive.Next asChild>
      <TooltipIconButton tooltip="下一条">
        <ChevronRightIcon className="h-3.5 w-3.5" />
      </TooltipIconButton>
    </BranchPickerPrimitive.Next>
  </BranchPickerPrimitive.Root>
);

