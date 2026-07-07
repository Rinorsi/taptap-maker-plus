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
  unstable_useComposerInput,
} from "@assistant-ui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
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
  SettingsIcon,
  PaperclipIcon,
  FileTextIcon,
  ImageIcon,
  WrenchIcon,
  Trash2Icon,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type FC, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Button } from "../../../components/ui/Button";
import { cn } from "../../../lib/utils";
import type { AgentWorkspaceTab } from "../types";
import type { AgentActionPreviewRecord, AgentContextSnapshot, AgentMessageAttachmentInput, AgentMessageAttachmentRecord, AgentMessageReferenceInput, AgentMessageRecord, AgentMessageIndex, AgentMessagePage, AgentReasoningEffort, AgentRuntimeSettings } from "../api";
import { getAgentRuntimeSettings, listAgentRuntimeModels, saveAgentRuntimeSettings } from "../api";
import { MarkdownText } from "./MarkdownText";
import { buildAgentRuntimeParts, getAgentRuntimeErrorDetail, getAgentRuntimeErrorSummary, isAgentRuntimeErrorMessage, isAgentRuntimePendingMessage, type AgentRuntimePart } from "../components/agentRuntimeParts";
import { AgentRuntimeStatusParts } from "../components/AgentRuntimeStatusParts";
import { ToolFallback } from "./ToolFallback";
import { AgentMarkdownPart, AgentRichParts, getAgentRichPartsFromMetadata } from "../components/AgentRichParts";
import { AgentProcessTimeline, getAgentTimelineEventsFromMetadata } from "../components/AgentProcessTimeline";
import { TooltipIconButton } from "./TooltipIconButton";
import {
  UserBubble as SharedUserBubble,
  AssistantMessage as SharedAssistantMessage,
  RuntimeErrorCard as SharedRuntimeErrorCard,
} from "../components/AgentChatUiComponents";
import {
  clearAgentComposerDraft,
  readAgentComposerDraft,
  readAgentComposerDraftAttachments,
  writeAgentComposerDraft,
  type AgentComposerDraftAttachment,
} from "../chat/composerDraft";
import {
  buildAgentComposerReferences,
  filterAgentComposerReferences,
  findAgentComposerReferenceTrigger,
  replaceAgentComposerReferenceToken,
  type AgentComposerReferenceKind,
} from "../chat/types";
import { shouldSubmitAgentComposerInput } from "../chat/sendShortcut";
import { motion, AnimatePresence } from "framer-motion";

const isNewChatView = (state: AssistantState) =>
  state.thread.messages.length === 0 && (!state.thread.isLoading || state.threads.isLoading);

type ThreadProps = {
  sessionId?: string;
  messages: AgentMessageRecord[];
  messagePage?: AgentMessagePage;
  messageIndex?: AgentMessageIndex;
  projectName?: string;
  projectId?: string;
  context?: AgentContextSnapshot;
  activeRunCount: number;
  pendingPreviewCount: number;
  error: string;
  showWelcome: boolean;
  onLoadEarlierMessages: () => Promise<void>;
  onLoadLaterMessages: () => Promise<void>;
  onResendMessage: (content: string, attachments?: AgentMessageAttachmentInput[], references?: AgentMessageReferenceInput[], attachmentSourceMessageId?: string, continueSourceMessageId?: string, replaceFromMessageId?: string) => Promise<void>;
  onStopGeneration: () => void;
  actionPreviews: AgentActionPreviewRecord[];
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>;
  onExecuteActionPreview: (previewId: string) => void | Promise<void>;
  onJumpToMessage: (messageId: string) => Promise<void>;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
};

type VirtualThreadRow =
  | { kind: "summary" }
  | { kind: "load-more" }
  | { kind: "load-later" }
  | { kind: "message"; message: AgentMessageRecord; ordinal: number };

export const Thread: FC<ThreadProps> = ({
  sessionId,
  messages,
  messagePage,
  messageIndex,
  projectId,
  context,
  activeRunCount,
  pendingPreviewCount,
  error,
  showWelcome,
  onLoadEarlierMessages,
  onLoadLaterMessages,
  onResendMessage,
  onStopGeneration,
  actionPreviews,
  onDecideActionPreview,
  onExecuteActionPreview,
  onJumpToMessage,
  onOpenWorkspaceTab,
}) => {
  const isEmpty = useAuiState(isNewChatView);
  const showEmptyWelcome = showWelcome && isEmpty;
  const scrollParentRef = useRef<HTMLDivElement | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const seenMessageSessionIdRef = useRef<string | undefined>(undefined);
  const seenMessageInitializedRef = useRef(false);
  const [expandedMessageIds, setExpandedMessageIds] = useState<Set<string>>(() => new Set());
  const [typewriterMessageIds, setTypewriterMessageIds] = useState<Set<string>>(() => new Set());
  const [showScrollToBottomButton, setShowScrollToBottomButton] = useState(false);
  const [activeScrolledMessageId, setActiveScrolledMessageId] = useState<string>();
  const jumpAnchorMessageIdRef = useRef<string | null>(null);
  const loadLaterBusyRef = useRef(false);
  const [messageActionError, setMessageActionError] = useState("");
  const [busyMessageActionId, setBusyMessageActionId] = useState<string>();
  const [permissionMode, setPermissionMode] = useState<PermissionMode>("full-access");
  const visibleMessages = useMemo(
    () => messages.filter((message) => message.role !== "system"),
    [messages],
  );
  const latestStreamingAssistantId = useMemo(() => {
    return [...visibleMessages].reverse().find((message) => isStreamingAssistantMessage(message))?.id;
  }, [visibleMessages]);
  const latestRunningAssistantId = useMemo(() => {
    return [...visibleMessages].reverse().find((message) => isRunningAssistantMessage(message))?.id;
  }, [visibleMessages]);
  useEffect(() => {
    if (!latestRunningAssistantId) return;
    setTypewriterMessageIds((current) => {
      if (current.has(latestRunningAssistantId)) return current;
      const next = new Set(current);
      next.add(latestRunningAssistantId);
      return next;
    });
  }, [latestRunningAssistantId]);
  useEffect(() => {
    if (seenMessageSessionIdRef.current !== sessionId) {
      seenMessageSessionIdRef.current = sessionId;
      seenMessageIdsRef.current = new Set(visibleMessages.map((message) => message.id));
      seenMessageInitializedRef.current = visibleMessages.length > 0 && activeRunCount <= 0;
      return;
    }
    if (!seenMessageInitializedRef.current && activeRunCount <= 0) {
      seenMessageIdsRef.current = new Set(visibleMessages.map((message) => message.id));
      seenMessageInitializedRef.current = true;
      return;
    }
    if (!visibleMessages.length) return;
    const latestVisibleMessage = visibleMessages[visibleMessages.length - 1];
    const newFinalAssistantMessage = latestVisibleMessage && !seenMessageIdsRef.current.has(latestVisibleMessage.id) && shouldTypewriterNewAssistantMessage(latestVisibleMessage)
      ? latestVisibleMessage
      : undefined;
    visibleMessages.forEach((message) => seenMessageIdsRef.current.add(message.id));
    if (!newFinalAssistantMessage) return;
    setTypewriterMessageIds((current) => {
      if (current.has(newFinalAssistantMessage.id)) return current;
      const next = new Set(current);
      next.add(newFinalAssistantMessage.id);
      return next;
    });
  }, [activeRunCount, sessionId, visibleMessages]);
  const rows = useMemo<VirtualThreadRow[]>(() => {
    if (showEmptyWelcome) return [];
    const nextRows: VirtualThreadRow[] = [];
    if (messagePage?.hasMoreBefore && messageIndex?.segments.length) nextRows.push({ kind: "summary" });
    if (messagePage?.hasMoreBefore) nextRows.push({ kind: "load-more" });
    visibleMessages.forEach((message, index) => {
      nextRows.push({ kind: "message", message, ordinal: index + 1 });
    });
    if (messagePage?.hasMoreAfter) nextRows.push({ kind: "load-later" });
    return nextRows;
  }, [messageIndex?.segments.length, messagePage?.hasMoreAfter, messagePage?.hasMoreBefore, showEmptyWelcome, visibleMessages]);

  const resendMessageContent = useCallback(async (content: string, sourceMessageId: string, busyMessageId = sourceMessageId) => {
    const nextContent = content.trim();
    if (!nextContent) {
      setMessageActionError("消息内容为空，无法重新发送。");
      return;
    }
    setMessageActionError("");
    setBusyMessageActionId(busyMessageId);
    try {
      const sourceMessage = messages.find((message) => message.id === sourceMessageId);
      await onResendMessage(nextContent, undefined, readMessageReferences(sourceMessage?.metadata ?? {}), sourceMessageId, undefined, sourceMessageId);
    } catch (caught) {
      setMessageActionError(caught instanceof Error ? caught.message : String(caught));
      throw caught;
    } finally {
      setBusyMessageActionId(undefined);
    }
  }, [messages, onResendMessage]);

  const regenerateAssistantMessage = useCallback(async (message: AgentMessageRecord) => {
    const messageIndex = visibleMessages.findIndex((item) => item.id === message.id);
    for (let index = messageIndex - 1; index >= 0; index -= 1) {
      const previous = visibleMessages[index];
      if (previous?.role === "user" && previous.content.trim()) {
        await resendMessageContent(previous.content, previous.id, message.id);
        return;
      }
    }
    setMessageActionError("没有找到这条回复对应的上一条用户消息，无法重新生成。");
  }, [resendMessageContent, visibleMessages]);

  const continueAssistantMessage = useCallback(async (message: AgentMessageRecord) => {
    setMessageActionError("");
    setBusyMessageActionId(message.id);
    try {
      await onResendMessage("继续生成。", undefined, undefined, undefined, message.id);
    } catch (caught) {
      setMessageActionError(caught instanceof Error ? caught.message : String(caught));
      throw caught;
    } finally {
      setBusyMessageActionId(undefined);
    }
  }, [onResendMessage]);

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
    viewportHeight: scrollParentRef.current?.clientHeight ?? 0,
    totalSize: rowVirtualizer.getTotalSize()
  });
  const validActiveScrolledMessageId = useMemo(() => {
    if (!activeScrolledMessageId) return undefined;
    return visibleMessages.some((message) => message.id === activeScrolledMessageId)
      ? activeScrolledMessageId
      : undefined;
  }, [activeScrolledMessageId, visibleMessages]);
  const railActiveMessageId = validActiveScrolledMessageId ?? activeMessage?.id ?? messagePage?.window.anchorMessageId;
  const activeTurnIndex = estimateActiveTurnIndex(messagePage, messages, railActiveMessageId, messageIndex);

  useEffect(() => {
    if (showEmptyWelcome) return;
    if (messagePage?.window.direction === "before" || messagePage?.window.direction === "around") return;
    const element = scrollParentRef.current;
    if (!element) return;
    window.requestAnimationFrame(() => {
      element.scrollTo({ top: element.scrollHeight, behavior: "auto" });
      setShowScrollToBottomButton(false);
    });
  }, [messagePage?.window.direction, sessionId, showEmptyWelcome, visibleMessages.length]);

  useEffect(() => {
    if (activeRunCount <= 0) return;
    const element = scrollParentRef.current;
    if (!element) return;
    window.requestAnimationFrame(() => {
      element.scrollTo({ top: element.scrollHeight, behavior: "auto" });
      setShowScrollToBottomButton(false);
    });
  }, [activeRunCount]);

  useEffect(() => {
    const anchorMessageId = messagePage?.window.anchorMessageId;
    if (!anchorMessageId || messagePage?.window.direction !== "around") return;
    const rowIndex = rows.findIndex((row) => row.kind === "message" && row.message.id === anchorMessageId);
    if (rowIndex < 0) return;
    jumpAnchorMessageIdRef.current = anchorMessageId;
    setActiveScrolledMessageId(anchorMessageId);
    window.requestAnimationFrame(() => {
      rowVirtualizer.scrollToIndex(rowIndex, { align: "start" });
      window.requestAnimationFrame(() => {
        rowVirtualizer.scrollToIndex(rowIndex, { align: "start" });
        findMessageElement(scrollParentRef.current, anchorMessageId)?.scrollIntoView({ block: "start", inline: "nearest" });
        updateScrollState();
      });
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
    element.scrollTo({ top: element.scrollHeight, behavior: "auto" });
    setShowScrollToBottomButton(false);
  };

  const updateScrollState = useCallback(() => {
    const element = scrollParentRef.current;
    if (!element) return;
    const distanceToBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    setShowScrollToBottomButton(distanceToBottom > 180);
    if (distanceToBottom < 240 && messagePage?.hasMoreAfter && messagePage.newestCursor && !loadLaterBusyRef.current) {
      loadLaterBusyRef.current = true;
      void onLoadLaterMessages().finally(() => {
        loadLaterBusyRef.current = false;
      });
    }

    const nextActiveMessage = findActiveVirtualMessage({
      virtualRows: rowVirtualizer.getVirtualItems(),
      rows,
      scrollOffset: element.scrollTop,
      viewportHeight: element.clientHeight,
      totalSize: rowVirtualizer.getTotalSize(),
    });
    if (jumpAnchorMessageIdRef.current) {
      const anchorMessageId = jumpAnchorMessageIdRef.current;
      const anchorRow = rows.find((row) => row.kind === "message" && row.message.id === anchorMessageId);
      if (anchorRow?.kind !== "message") {
        jumpAnchorMessageIdRef.current = null;
      } else {
        const anchorElement = findMessageElement(element, anchorMessageId);
        if (!anchorElement) {
          setActiveScrolledMessageId((current) => (current === anchorRow.message.id ? current : anchorRow.message.id));
          return;
        }
        const containerRect = element.getBoundingClientRect();
        const anchorRect = anchorElement.getBoundingClientRect();
        if (anchorRect.top >= containerRect.top - 12 && anchorRect.top <= containerRect.top + 180) {
          setActiveScrolledMessageId((current) => (current === anchorRow.message.id ? current : anchorRow.message.id));
          return;
        }
        jumpAnchorMessageIdRef.current = null;
      }
    }
    setActiveScrolledMessageId((current) => (current === nextActiveMessage?.id ? current : nextActiveMessage?.id));
  }, [messagePage?.hasMoreAfter, messagePage?.newestCursor, onLoadLaterMessages, rowVirtualizer, rows]);

  useEffect(() => {
    updateScrollState();
  }, [updateScrollState, visibleMessages.length]);

  return (
    <ThreadPrimitive.Root
      className="aui-root aui-thread-root relative flex h-full min-h-0 max-w-full flex-col overflow-x-hidden bg-white text-[#1f2328] dark:bg-[#121315] dark:text-[#f4f6fb]"
      style={{
        ["--thread-max-width" as string]: showEmptyWelcome ? "860px" : "100%",
        ["--composer-bg" as string]: "color-mix(in srgb, var(--agent-panel) 92%, transparent)",
        ["--composer-radius" as string]: "18px",
        ["--composer-padding" as string]: "10px",
      }}
    >
      {!showEmptyWelcome && pendingPreviewCount === 0 && messageIndex && messageIndex.total >= 6 ? (
        <ConversationIndexRail
          index={messageIndex}
          activeMessageId={railActiveMessageId}
          activeTurnIndex={activeTurnIndex}
          onJumpToMessage={onJumpToMessage}
        />
      ) : null}
      <div
        ref={scrollParentRef}
        className={cn(
          "relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pt-4 [scroll-behavior:auto]",
          showEmptyWelcome && "flex flex-col justify-center pb-[12vh]"
        )}
        onScroll={updateScrollState}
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
                    className="absolute left-0 top-0 w-full py-3"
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
                          加载更早对话
                        </button>
                      </div>
                    ) : row.kind === "load-later" ? (
                      <div className="mx-auto flex w-full max-w-[var(--thread-max-width)] justify-center px-5">
                        <button
                          type="button"
                          className="rounded-full border border-black/10 bg-white/80 px-3 py-1.5 text-[12px] font-medium text-agent-muted shadow-sm backdrop-blur transition-colors hover:bg-white hover:text-agent-text dark:border-white/10 dark:bg-[#2b2c30]/80 dark:hover:bg-[#34363c]"
                          onClick={() => void onLoadLaterMessages()}
                        >
                          加载后续对话
                        </button>
                      </div>
                    ) : row.kind === "message" ? (
                        <VirtualAgentMessage
                          message={row.message}
                          expanded={expandedMessageIds.has(row.message.id)}
                          onToggleExpanded={() => toggleMessageExpanded(row.message.id)}
                          streamText={row.message.id === latestStreamingAssistantId || typewriterMessageIds.has(row.message.id)}
                          onTypewriterDone={() => {
                            setTypewriterMessageIds((current) => {
                              if (!current.has(row.message.id)) return current;
                              const next = new Set(current);
                              next.delete(row.message.id);
                              return next;
                            });
                          }}
                          busyAction={busyMessageActionId === row.message.id}
                          onResendContent={(content) => resendMessageContent(content, row.message.id)}
                          onRegenerateAssistant={() => regenerateAssistantMessage(row.message)}
                          onContinueAssistant={() => continueAssistantMessage(row.message)}
                        />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "relative z-10 mx-auto flex w-full max-w-[var(--thread-max-width)] shrink-0 flex-col gap-4 overflow-visible bg-transparent pb-4 md:pb-5",
          showEmptyWelcome ? "mt-7" : "mt-auto"
        )}
      >
        <ThreadScrollToBottom visible={showScrollToBottomButton} onClick={scrollToBottom} />
        <div className="relative w-full">
        <ComposerStatusLine activeRunCount={activeRunCount} pendingPreviewCount={pendingPreviewCount} autoExecute={permissionMode === "full-access"} error={error || messageActionError} />
          <ConversationActionPreviewStrip
            previews={actionPreviews}
            autoExecute={permissionMode === "full-access"}
            onDecideActionPreview={onDecideActionPreview}
            onExecuteActionPreview={onExecuteActionPreview}
          />
          <Composer
            draftScope={sessionId ?? projectId ?? "new"}
            context={context}
            permissionMode={permissionMode}
            onPermissionModeChange={setPermissionMode}
            onOpenWorkspaceTab={onOpenWorkspaceTab}
            onSendMessage={onResendMessage}
            onStopGeneration={onStopGeneration}
          />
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
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        {visibleSegments.map((segment: any) => (
          <button
            key={segment.id}
            type="button"
            className="min-w-0 max-w-full rounded-lg border border-black/10 bg-white/75 p-3 text-left shadow-sm backdrop-blur transition-colors hover:bg-white dark:border-white/10 dark:bg-[#2b2c30]/75 dark:hover:bg-[#34363c]"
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
  onJumpToMessage: (messageId: string) => Promise<void>;
}> = ({ index, activeMessageId, activeTurnIndex, onJumpToMessage }) => {
  const entries = index.entries;
  const railRef = useRef<HTMLDivElement | null>(null);
  const railListRef = useRef<HTMLDivElement | null>(null);
  const [hoveredEntry, setHoveredEntry] = useState<{ entry: AgentMessageIndex["entries"][number]; top: number }>();
  if (entries.length === 0) return null;
  const activeEntryId = resolveActiveIndexEntryId(entries, activeMessageId, activeTurnIndex);
  const activeEntry = activeEntryId ? entries.find((entry) => entry.messageId === activeEntryId) : undefined;
  const displayedTurnIndex = hoveredEntry?.entry.turnIndex ?? activeEntry?.turnIndex ?? activeTurnIndex ?? 1;
  const displayedTurnLabel = Math.min(index.total, Math.max(1, Math.round(displayedTurnIndex)));

  useEffect(() => {
    if (!activeEntryId) return;
    const activeElement = railListRef.current?.querySelector<HTMLElement>("[data-active-entry='true']");
    activeElement?.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
  }, [activeEntryId, entries.length]);

  const showEntryPreview = (entry: AgentMessageIndex["entries"][number], element: HTMLElement) => {
    const railRect = railRef.current?.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const top = railRect ? elementRect.top - railRect.top + elementRect.height / 2 : element.offsetTop + element.offsetHeight / 2;
    setHoveredEntry({ entry, top });
  };

  const jumpToBoundaryEntry = (direction: "first" | "last") => {
    const entry = direction === "first" ? entries[0] : entries[entries.length - 1];
    if (!entry) return;
    const list = railListRef.current;
    list?.scrollTo({ top: direction === "first" ? 0 : list.scrollHeight, behavior: "smooth" });
    void onJumpToMessage(entry.messageId);
  };

  return (
    <div
      ref={railRef}
      className="pointer-events-none absolute left-1.5 top-1/2 z-[120] flex max-h-[min(440px,calc(100%_-_220px))] min-h-[120px] w-11 -translate-y-[calc(50%+44px)] flex-col items-center overflow-visible"
    >
      <div className="mb-1 w-10 text-center text-[8px] font-semibold text-agent-muted/80">
        {displayedTurnLabel}/{index.total}
      </div>
      <button
        type="button"
        className="pointer-events-auto flex h-5 w-8 items-center justify-center rounded-full text-agent-muted/45 transition-colors hover:bg-black/5 hover:text-agent-muted dark:hover:bg-white/5"
        aria-label="跳到最早对话"
        onClick={() => jumpToBoundaryEntry("first")}
      >
        <ChevronDownIcon className="h-3 w-3 rotate-180" />
      </button>
      <div ref={railListRef} className="scrollbar-none relative flex min-h-0 w-9 flex-1 flex-col items-center gap-[5px] overflow-y-auto overflow-x-visible py-1.5">
        {(() => {
          const hoveredIndex = hoveredEntry ? entries.findIndex((item) => item.messageId === hoveredEntry.entry.messageId) : -1;
          return entries.map((entry, entryIndex) => {
            const active = activeEntryId === entry.messageId;
            const barWidth = conversationRailBarWidth({ entryIndex, hoveredIndex });
            return (
              <button
                key={`${entry.messageId}:${entry.turnIndex}`}
                type="button"
                className="group pointer-events-auto relative flex h-3 w-9 shrink-0 items-center justify-center rounded-full"
                data-active-entry={active ? "true" : undefined}
                onMouseEnter={(event) => showEntryPreview(entry, event.currentTarget)}
                onMouseLeave={() => setHoveredEntry(undefined)}
                onFocus={(event) => showEntryPreview(entry, event.currentTarget)}
                onBlur={() => setHoveredEntry(undefined)}
                onClick={() => void onJumpToMessage(entry.messageId)}
              >
                <span
                  className={cn(
                    "block rounded-full transition-all duration-150",
                    active
                      ? "h-[2.5px] bg-[#00d1bf] shadow-[0_0_10px_rgba(0,209,191,0.75)]"
                      : "h-[2px] bg-agent-muted/45 group-hover:bg-agent-muted/75"
                  )}
                  style={{ width: barWidth }}
                />
              </button>
            );
          });
        })()}
      </div>
      <button
        type="button"
        className="pointer-events-auto flex h-5 w-8 items-center justify-center rounded-full text-agent-muted/45 transition-colors hover:bg-black/5 hover:text-agent-muted dark:hover:bg-white/5"
        aria-label="跳到最新对话"
        onClick={() => jumpToBoundaryEntry("last")}
      >
        <ChevronDownIcon className="h-3 w-3" />
      </button>
      {hoveredEntry ? (
        <div
          className="pointer-events-none absolute left-9 z-[90] w-80 -translate-y-1/2 rounded-2xl border border-agent-border bg-agent-panel/95 p-3 text-left text-[12px] text-agent-text shadow-2xl backdrop-blur"
          style={{ top: hoveredEntry.top }}
        >
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-agent-muted">
            {formatMessageTime(hoveredEntry.entry.createdAt)} · #{hoveredEntry.entry.turnIndex}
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

function conversationRailBarWidth(input: { entryIndex: number; hoveredIndex: number }) {
  if (input.hoveredIndex < 0) return 8;
  const distance = Math.abs(input.entryIndex - input.hoveredIndex);
  if (distance === 0) return 30;
  if (distance === 1) return 24;
  if (distance === 2) return 18;
  if (distance === 3) return 12;
  return 8;
}

function findActiveVirtualMessage(input: {
  virtualRows: Array<{ index: number; start: number; size: number }>;
  rows: VirtualThreadRow[];
  scrollOffset: number;
  viewportHeight: number;
  totalSize: number;
}) {
  const messageRows = input.virtualRows
    .map((virtualRow) => ({ virtualRow, row: input.rows[virtualRow.index] }))
    .filter((item): item is { virtualRow: { index: number; start: number; size: number }; row: Extract<VirtualThreadRow, { kind: "message" }> } => item.row?.kind === "message");
  if (!messageRows.length) return undefined;
  if (input.scrollOffset <= 12) return messageRows[0]?.row.message;
  if (input.scrollOffset + input.viewportHeight >= input.totalSize - 12) return messageRows[messageRows.length - 1]?.row.message;

  const center = input.scrollOffset + input.viewportHeight / 2;
  let active: AgentMessageRecord | undefined;
  let activeDistance = Number.POSITIVE_INFINITY;
  for (const { virtualRow, row } of messageRows) {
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
  activeMessageId: string | undefined,
  messageIndex?: AgentMessageIndex
) {
  if (!messagePage || !activeMessageId) return undefined;
  const localIndex = messages.findIndex((message) => message.id === activeMessageId);
  if (localIndex < 0) return undefined;

  const anchorUserMessage = findNearestUserMessageAtOrBefore(messages, localIndex);
  const indexedTurn = anchorUserMessage
    ? messageIndex?.entries.find((entry) => entry.messageId === anchorUserMessage.id)?.turnIndex
    : undefined;
  if (indexedTurn) return indexedTurn;

  const loadedUserMessages = messages.filter((message) => message.role === "user" && message.content.trim());
  const localUserIndex = anchorUserMessage
    ? loadedUserMessages.findIndex((message) => message.id === anchorUserMessage.id)
    : -1;
  if (localUserIndex < 0) return undefined;
  const loadedUserCount = loadedUserMessages.length;
  if (!messagePage.hasMoreBefore) return localUserIndex + 1;
  if (messagePage.window.direction === "latest" && messagePage.total) {
    return Math.max(1, messagePage.total - loadedUserCount + localUserIndex + 1);
  }
  if (messagePage.window.direction === "around" && messagePage.window.turnIndex) {
    const start = Math.max(1, messagePage.window.turnIndex - Math.floor(loadedUserCount / 2));
    return start + localUserIndex;
  }
  return undefined;
}

function findNearestUserMessageAtOrBefore(messages: AgentMessageRecord[], index: number) {
  for (let current = index; current >= 0; current -= 1) {
    const message = messages[current];
    if (message?.role === "user" && message.content.trim()) return message;
  }
  return undefined;
}

const LONG_MESSAGE_TEXT_LENGTH = 3600;
const MAX_PENDING_ATTACHMENTS = 8;
const MAX_PENDING_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MAX_PENDING_PATH_ATTACHMENT_BYTES = 64 * 1024 * 1024;
const LONG_PASTE_ATTACHMENT_CHARS = 4000;

type PendingAgentAttachment = AgentMessageAttachmentInput & {
  id: string;
  previewUrl?: string;
};

function estimateThreadRowSize(row?: VirtualThreadRow) {
  if (!row) return 128;
  if (row.kind === "summary") return 164;
  if (row.kind === "load-more" || row.kind === "load-later") return 52;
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

function stripAutoEvidenceReport(content: string) {
  const marker = "\n---\n证据报告";
  const index = content.indexOf(marker);
  if (index < 0) return content;
  return content.slice(0, index).trimEnd();
}

function findMessageElement(container: HTMLElement | null, messageId: string) {
  if (!container) return undefined;
  return Array.from(container.querySelectorAll<HTMLElement>("[data-message-id]")).find((node) => node.dataset.messageId === messageId);
}

function isStreamingAssistantMessage(message: AgentMessageRecord) {
  return message.role === "assistant" && message.content.trim().length > 0 && message.metadata.runtimeStatus === "running";
}

function isRunningAssistantMessage(message: AgentMessageRecord) {
  return message.role === "assistant" && message.metadata.runtimeStatus === "running";
}

function shouldTypewriterNewAssistantMessage(message: AgentMessageRecord) {
  if (message.role !== "assistant") return false;
  if (!message.content.trim()) return false;
  if (message.metadata.runtimeStatus === "running") return false;
  if (isAgentRuntimeErrorMessage(message)) return false;
  return true;
}

const VirtualAgentMessage = memo(function VirtualAgentMessage({
  message,
  expanded,
  onToggleExpanded,
  streamText,
  onTypewriterDone,
  busyAction,
  onResendContent,
  onRegenerateAssistant,
  onContinueAssistant,
}: {
  message: AgentMessageRecord;
  expanded: boolean;
  onToggleExpanded: () => void;
  streamText?: boolean;
  onTypewriterDone?: () => void;
  busyAction?: boolean;
  onResendContent: (content: string) => Promise<void>;
  onRegenerateAssistant: () => Promise<void>;
  onContinueAssistant: () => Promise<void>;
}) {
  if (message.role === "user") {
    return <VirtualUserMessage message={message} expanded={expanded} onToggleExpanded={onToggleExpanded} busyAction={busyAction} onResendContent={onResendContent} />;
  }
  if (message.role === "assistant") {
    if (isAgentRuntimePendingMessage(message)) return <VirtualRuntimePendingMessage message={message} />;
    if (!message.content.trim()) return null;
    if (isAgentRuntimeErrorMessage(message)) return <VirtualRuntimeErrorMessage message={message} busyAction={busyAction} onRegenerateAssistant={onRegenerateAssistant} />;
    return <VirtualAssistantMessage message={message} expanded={expanded} onToggleExpanded={onToggleExpanded} streamText={streamText} onTypewriterDone={onTypewriterDone} busyAction={busyAction} onRegenerateAssistant={onRegenerateAssistant} onContinueAssistant={onContinueAssistant} />;
  }
  return null;
});



function formatRuntimeModel(metadata: Record<string, unknown>) {
  const modelId = typeof metadata.modelId === "string" && metadata.modelId.trim() ? metadata.modelId.trim() : "";
  if (modelId) return formatModelLabel(modelId);
  const provider = typeof metadata.runtimeProvider === "string" && metadata.runtimeProvider.trim() ? metadata.runtimeProvider.trim() : "";
  return provider || "Agent";
}

function formatRuntimeStage(metadata: Record<string, unknown>) {
  const stage = typeof metadata.runtimeStage === "string" && metadata.runtimeStage.trim() ? metadata.runtimeStage.trim() : "嗒啦啦正在飞速运转小脑瓜...";
  return stage;
}

const VirtualRuntimePendingMessage: FC<{ message: AgentMessageRecord }> = ({ message }) => {
  const timelineEvents = getAgentTimelineEventsFromMetadata(message.metadata);
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto flex w-full max-w-[var(--thread-max-width)] gap-4 px-5 [contain-intrinsic-size:auto_120px] [content-visibility:auto]"
      data-role="assistant"
      data-message-id={message.id}
    >
      <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer group/avatar">
        <img src="/taptap-maker/tap-BM8wfTgR.webp" alt="Bot Avatar" className="h-full w-full rounded-full object-cover shadow-sm ring-1 ring-black/5 dark:ring-white/10 group-hover/avatar:ring-[#00a99a] transition-all" />
        <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white">
          <PencilIcon className="h-3.5 w-3.5" />
        </div>
      </button>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="mb-1.5 flex items-center gap-2 text-[13px] text-[#8a94a6] dark:text-[#98a1b2]">
          <div className="group/name flex items-center gap-1 cursor-pointer transition-colors hover:text-[#1f2328] dark:hover:text-[#f4f6fb]">
            <span className="font-semibold text-[#1f2328] dark:text-[#f4f6fb]">Project Game Agent</span>
            <PencilIcon className="h-3 w-3 opacity-0 transition-opacity group-hover/name:opacity-100" />
          </div>
          <span>{formatMessageTime(message.createdAt)}</span>
        </div>
        <AgentThinkingBlock
          metadata={message.metadata}
          events={timelineEvents}
          expanded={expanded}
          onToggleExpanded={() => setExpanded((value) => !value)}
        />
      </div>
    </div>
  );
};

const VirtualRuntimeErrorMessage: FC<{
  message: AgentMessageRecord;
  busyAction?: boolean;
  onRegenerateAssistant: () => Promise<void>;
}> = ({ message, busyAction, onRegenerateAssistant }) => {
  const [expanded, setExpanded] = useState(false);
  const summary = getAgentRuntimeErrorSummary(message);
  const rawDetail = getAgentRuntimeErrorDetail(message);
  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto flex w-full max-w-[var(--thread-max-width)] gap-4 px-5 [contain-intrinsic-size:auto_170px] [content-visibility:auto]"
      data-role="assistant"
      data-message-id={message.id}
    >
      <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer group/avatar">
        <img
          src="/taptap-maker/tap-BM8wfTgR.webp"
          alt="Bot Avatar"
          className="h-full w-full rounded-full object-cover shadow-sm ring-1 ring-black/5 dark:ring-white/10 group-hover/avatar:ring-[#00a99a] transition-all"
        />
        <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white">
          <PencilIcon className="h-3.5 w-3.5" />
        </div>
      </button>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="mb-1.5 flex items-center gap-2 text-[13px] text-[#8a94a6] dark:text-[#98a1b2]">
          <div className="group/name flex items-center gap-1 cursor-pointer transition-colors hover:text-[#1f2328] dark:hover:text-[#f4f6fb]">
            <span className="font-semibold text-[#1f2328] dark:text-[#f4f6fb]">Project Game Agent</span>
            <PencilIcon className="h-3 w-3 opacity-0 transition-opacity group-hover/name:opacity-100" />
          </div>
          <span>{formatMessageTime(message.createdAt)}</span>
        </div>
        <SharedRuntimeErrorCard
          summary={`Agent 运行失败：${summary}`}
          stageText="发生于 Agent runtime 阶段"
          detail={rawDetail}
          expanded={expanded}
          onToggleExpanded={() => setExpanded((value) => !value)}
          iconType="x"
        />
        <VirtualMessageFooter
          content={message.content}
          isLong={false}
          expanded={false}
          onToggleExpanded={() => undefined}
          metadata={message.metadata}
          busyAction={busyAction}
          onRegenerateAssistant={onRegenerateAssistant}
        />
      </div>
    </div>
  );
};

const AgentThinkingBlock: FC<{
  metadata: Record<string, unknown>;
  events: ReturnType<typeof getAgentTimelineEventsFromMetadata>;
  expanded: boolean;
  onToggleExpanded: () => void;
}> = ({ metadata, events, expanded, onToggleExpanded }) => {
  const stage = formatRuntimeStage(metadata);
  const model = formatCompactModelLabel(typeof metadata.modelId === "string" ? metadata.modelId : undefined);
  const hasEvents = events.length > 0;
  return (
    <div className="my-2 w-full max-w-[760px] text-[13px] text-[#8a94a6] dark:text-[#98a1b2]">
      <button
        type="button"
        className={cn(
          "group flex max-w-full min-w-0 items-center gap-2 py-1 text-left transition-colors",
          hasEvents ? "cursor-pointer hover:text-[#1f2328] dark:hover:text-[#e4e7ee]" : "cursor-default",
        )}
        onClick={() => {
          if (hasEvents) onToggleExpanded();
        }}
        aria-expanded={hasEvents ? expanded : undefined}
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-black/5 px-2.5 py-1 text-[12px] font-medium text-[#4b5563] dark:bg-white/10 dark:text-[#b8c0cc]">
          <SettingsIcon className="h-3 w-3" />
          {model}
        </span>
        <span className="text-agent-subtle">·</span>
        <Loader2Icon className="h-3.5 w-3.5 shrink-0 animate-spin text-[#00d1bf]" />
        <span className="min-w-0 flex-1 truncate">{stage}</span>
        {hasEvents ? (
          <ChevronDownIcon className={cn("h-3.5 w-3.5 shrink-0 opacity-0 transition-all group-hover:opacity-100", expanded && "rotate-180 opacity-100")} />
        ) : null}
      </button>
      {expanded && hasEvents ? (
        <div className="mt-5">
          <AgentProcessTimeline events={events} variant="reasoning" />
        </div>
      ) : null}
    </div>
  );
};

const VirtualAssistantMessage: FC<{
  message: AgentMessageRecord;
  expanded: boolean;
  onToggleExpanded: () => void;
  streamText?: boolean;
  onTypewriterDone?: () => void;
  busyAction?: boolean;
  onRegenerateAssistant: () => Promise<void>;
  onContinueAssistant: () => Promise<void>;
}> = ({ message, expanded, onToggleExpanded, streamText, onTypewriterDone, busyAction, onRegenerateAssistant, onContinueAssistant }) => {
  const isLong = message.content.length > LONG_MESSAGE_TEXT_LENGTH;
  const richParts = getAgentRichPartsFromMetadata(message.metadata);
  const timelineEvents = getAgentTimelineEventsFromMetadata(message.metadata);
  const [thinkingExpanded, setThinkingExpanded] = useState(false);
  const displayContent = stripAutoEvidenceReport(message.content);
  const typedContent = useTypewriterText(message.id, displayContent, Boolean(streamText && richParts.length === 0), onTypewriterDone);
  const visibleContent = getVisibleMessageContent(typedContent, expanded);
  const isTyping = typedContent.length < displayContent.length;
  const showThinking = message.metadata.runtimeStatus === "running";
  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto flex w-full max-w-[var(--thread-max-width)] gap-4 px-5 [contain-intrinsic-size:auto_220px] [content-visibility:auto]"
      data-role="assistant"
      data-message-id={message.id}
    >
      <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer group/avatar">
        <img
          src="/taptap-maker/tap-BM8wfTgR.webp"
          alt="Bot Avatar"
          className="h-full w-full rounded-full object-cover shadow-sm ring-1 ring-black/5 dark:ring-white/10 group-hover/avatar:ring-[#00a99a] transition-all"
        />
        <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white">
          <PencilIcon className="h-3.5 w-3.5" />
        </div>
      </button>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="mb-1.5 flex items-center gap-2 text-[13px] text-[#8a94a6] dark:text-[#98a1b2]">
          <div className="group/name flex items-center gap-1 cursor-pointer transition-colors hover:text-[#1f2328] dark:hover:text-[#f4f6fb]">
            <span className="font-semibold text-[#1f2328] dark:text-[#f4f6fb]">Project Game Agent</span>
            <PencilIcon className="h-3 w-3 opacity-0 transition-opacity group-hover/name:opacity-100" />
          </div>
          <span>{formatMessageTime(message.createdAt)}</span>
        </div>
        {showThinking ? (
          <AgentThinkingBlock
            metadata={message.metadata}
            events={timelineEvents}
            expanded={thinkingExpanded}
            onToggleExpanded={() => setThinkingExpanded((value) => !value)}
          />
        ) : null}
        <div className="min-w-0 max-w-[760px] break-words text-[15px] leading-relaxed text-[#1f2328] dark:text-[#e4e7ee]">
          <RawMarkdownText>{visibleContent}</RawMarkdownText>
          {isTyping ? <span className="ml-1 inline-block h-4 w-1 animate-pulse rounded-sm bg-[#00a99a] align-[-2px] dark:bg-[#00c5b5]" /> : null}
        </div>
        <MessageAttachmentList metadata={message.metadata} />
        {!showThinking && timelineEvents.some((event) => event.status === "failed" || event.status === "paused") ? (
          <AgentProcessTimeline events={timelineEvents} defaultOpen />
        ) : null}
        <AgentRuntimeStatusParts parts={buildAgentRuntimeParts(message)} />
        <AgentRichParts parts={richParts} />
        <VirtualMessageFooter
          content={message.content}
          isLong={isLong}
          expanded={expanded}
          onToggleExpanded={onToggleExpanded}
          metadata={message.metadata}
          isUser={false}
          busyAction={busyAction}
          onRegenerateAssistant={onRegenerateAssistant}
          onContinueAssistant={onContinueAssistant}
        />
      </div>
    </div>
  );
};

const VirtualUserMessage: FC<{
  message: AgentMessageRecord;
  expanded: boolean;
  onToggleExpanded: () => void;
  busyAction?: boolean;
  onResendContent: (content: string) => Promise<void>;
}> = ({ message, expanded, onToggleExpanded, busyAction, onResendContent }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [localError, setLocalError] = useState("");
  const isLong = message.content.length > LONG_MESSAGE_TEXT_LENGTH;
  const visibleContent = getVisibleMessageContent(message.content, expanded);

  useEffect(() => {
    if (!editing) setDraft(message.content);
  }, [editing, message.content]);

  async function submitEditedMessage() {
    const nextContent = draft.trim();
    if (!nextContent) {
      setLocalError("消息内容为空，无法重新发送。");
      return;
    }
    setLocalError("");
    await onResendContent(nextContent);
    setEditing(false);
  }

  return (
    <div
      id={`agent-message-${message.id}`}
      className="group mx-auto flex w-full max-w-[var(--thread-max-width)] justify-end px-5 [contain-intrinsic-size:auto_120px] [content-visibility:auto]"
      data-role="user"
      data-message-id={message.id}
    >
      <div className="relative flex max-w-[min(800px,82%)] min-w-0 flex-col items-end">
        {editing ? (
          <div className="peer w-full max-w-full rounded-[18px] rounded-tr-sm border border-[#00d1bf]/40 bg-white p-2 shadow-sm dark:bg-[#2b2d33]">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="min-h-24 w-full resize-y rounded-xl border border-black/10 bg-transparent px-3 py-2 text-left text-[15px] leading-relaxed text-[#1f2328] outline-none focus:border-[#00d1bf]/60 dark:border-white/10 dark:text-[#f4f6fb]"
              autoFocus
            />
            {localError ? <div className="mt-2 text-left text-[12px] text-[#b03939]">{localError}</div> : null}
            <div className="mt-2 flex justify-end gap-2">
              <Button type="button" variant="ghost" className="h-7 px-3 text-[12px]" disabled={busyAction} onClick={() => { setEditing(false); setLocalError(""); setDraft(message.content); }}>
                取消
              </Button>
              <Button type="button" className="h-7 bg-agent-accent px-3 text-[12px] text-white hover:brightness-110" disabled={busyAction} onClick={() => void submitEditedMessage()}>
                {busyAction ? "发送中..." : "保存并重新发送"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="peer relative inline-block max-w-full whitespace-pre-wrap break-words rounded-[18px] rounded-tr-sm border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-left text-[15px] leading-relaxed text-[#1f2328] shadow-sm empty:hidden dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22)]">
            <div className="max-w-full whitespace-pre-wrap break-words">
              {visibleContent}
            </div>
          </div>
        )}
        {!editing ? <MessageAttachmentList metadata={message.metadata} align="right" /> : null}
        {!editing ? (
          <VirtualMessageFooter
            align="right"
            content={message.content}
            isLong={isLong}
            expanded={expanded}
            onToggleExpanded={onToggleExpanded}
            metadata={message.metadata}
            isUser={true}
            busyAction={busyAction}
            onEditUserMessage={() => setEditing(true)}
            onResendUserMessage={() => onResendContent(message.content)}
          />
        ) : null}
      </div>
    </div>
  );
};



const VirtualMessageFooter: FC<{
  content: string;
  isLong: boolean;
  expanded: boolean;
  align?: "left" | "right";
  onToggleExpanded: () => void;
  metadata?: Record<string, unknown>;
  isUser?: boolean;
  busyAction?: boolean;
  onEditUserMessage?: () => void;
  onResendUserMessage?: () => Promise<void>;
  onRegenerateAssistant?: () => Promise<void>;
  onContinueAssistant?: () => Promise<void>;
}> = ({ content, isLong, expanded, align = "left", onToggleExpanded, metadata, isUser, busyAction, onEditUserMessage, onResendUserMessage, onRegenerateAssistant, onContinueAssistant }) => {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const runtimeCanceled = isAgentRuntimeCanceledMetadata(metadata);

  async function copyMessage() {
    const text = content.trimEnd();
    if (!text) {
      setCopyState("failed");
      window.setTimeout(() => setCopyState("idle"), 1400);
      return;
    }
    const copied = await copyTextToClipboard(text);
    setCopyState(copied ? "copied" : "failed");
    window.setTimeout(() => setCopyState("idle"), copied ? 1200 : 1800);
  }

  const modelId = typeof metadata?.modelId === "string" ? metadata.modelId : null;
  const reasoning = typeof metadata?.reasoningEffort === "string" ? metadata.reasoningEffort : null;
  const tokens = typeof metadata?.usage === "object" && metadata.usage !== null ? metadata.usage as Record<string, unknown> : null;
  const inputTokens = typeof tokens?.prompt_tokens === "number" ? tokens.prompt_tokens : null;
  const outputTokens = typeof tokens?.completion_tokens === "number" ? tokens.completion_tokens : null;

  return (
    <div
      className={cn(
        "mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100",
        align === "right" ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (modelId || reasoning || inputTokens !== null) && (
        <div className="flex items-center gap-1.5 text-[#656d76] dark:text-[#8a94a6] mr-1">
          {modelId && <span>{modelId}</span>}
          {modelId && (reasoning || inputTokens !== null) && <span className="text-black/20 dark:text-white/20">|</span>}
          {reasoning && <span>思考: {reasoning}</span>}
          {reasoning && inputTokens !== null && <span className="text-black/20 dark:text-white/20">|</span>}
          {inputTokens !== null && <span>Tokens: {inputTokens}{outputTokens !== null ? `+${outputTokens}` : ''}</span>}
        </div>
      )}
      <button
        type="button"
        className={cn(
          "flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5",
          copyState === "failed" && "text-[#b03939] hover:text-[#b03939] dark:text-[#ff9a9a]"
        )}
        title={copyState === "failed" ? "复制失败，请手动选择文本复制。" : "复制消息原文"}
        onClick={() => void copyMessage()}
      >
        {copyState === "copied" ? <CheckIcon className="h-3 w-3" /> : <CopyIcon className="h-3 w-3" />}
        {copyState === "copied" ? "已复制" : copyState === "failed" ? "复制失败" : "复制"}
      </button>
      {!isUser && (
        <button
          type="button"
          className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
          disabled={busyAction}
          onClick={() => void (runtimeCanceled ? onContinueAssistant?.() : onRegenerateAssistant?.())}
        >
          <RefreshCwIcon className={cn("h-3 w-3", busyAction && "animate-spin")} />
          {runtimeCanceled ? "继续生成" : isAgentRuntimeErrorMetadata(metadata) ? "重试" : "重新生成"}
        </button>
      )}
      {isUser && (
        <>
          <button
            type="button"
            className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
            disabled={busyAction}
            onClick={onEditUserMessage}
          >
            <PencilIcon className="h-3 w-3" />
            编辑
          </button>
          <button
            type="button"
            className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
            disabled={busyAction}
            onClick={() => void onResendUserMessage?.()}
          >
            <RefreshCwIcon className={cn("h-3 w-3", busyAction && "animate-spin")} />
            重发
          </button>
        </>
      )}
      {isLong ? (
        <button
          type="button"
          className="flex items-center gap-1 rounded-full px-2 py-1 font-medium text-[#00a99a] transition-colors hover:bg-[#00d1bf]/10 dark:text-[#00d1bf]"
          onClick={onToggleExpanded}
        >
          {expanded ? "收起" : "展开完整内容"}
        </button>
      ) : null}
    </div>
  );
};

const MessageAttachmentList: FC<{ metadata: Record<string, unknown>; align?: "left" | "right" }> = ({ metadata, align = "left" }) => {
  const attachments = readMessageAttachments(metadata);
  if (!attachments.length) return null;
  return (
    <div className={cn("mt-2 flex flex-wrap gap-2", align === "right" ? "justify-end" : "justify-start")}>
      {attachments.map((attachment) => (
        <div
          key={attachment.id}
          className="group flex max-w-[320px] flex-col gap-2 rounded-xl border border-black/10 bg-white/80 px-2.5 py-2 text-left text-[12px] text-agent-text shadow-sm transition hover:border-[#00d1bf]/40 hover:bg-[#00d1bf]/5 dark:border-white/10 dark:bg-white/5"
          title={`${attachment.fileName} · ${attachment.mimeType} · ${formatBytes(attachment.sizeBytes)}`}
        >
          <a href={attachment.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2">
            {attachment.kind === "image" ? (
              <img src={attachment.url} alt={attachment.fileName} className="h-9 w-9 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/5 text-agent-muted dark:bg-white/10">
                {attachment.kind === "text" ? <FileTextIcon className="h-4 w-4" /> : <PaperclipIcon className="h-4 w-4" />}
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate font-medium">{attachment.fileName}</span>
              <span className="mt-0.5 block truncate text-[11px] text-agent-muted">{attachment.mimeType || "application/octet-stream"} · {formatBytes(attachment.sizeBytes)}</span>
            </span>
          </a>
          {attachment.textPreview ? (
            <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/[0.04] p-2 font-mono text-[11px] leading-4 text-agent-muted dark:bg-black/20">
              {attachment.textPreview}{attachment.textTruncated ? "\n……" : ""}
            </pre>
          ) : null}
        </div>
      ))}
    </div>
  );
};

function readMessageAttachments(metadata: Record<string, unknown>): AgentMessageAttachmentRecord[] {
  const raw = metadata.attachments;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.fileName !== "string" || typeof record.url !== "string") return [];
    return [{
      id: record.id,
      fileName: record.fileName,
      mimeType: typeof record.mimeType === "string" ? record.mimeType : "application/octet-stream",
      sizeBytes: typeof record.sizeBytes === "number" ? record.sizeBytes : 0,
      kind: record.kind === "image" || record.kind === "text" || record.kind === "file" ? record.kind : "file",
      url: record.url,
      textPreview: typeof record.textPreview === "string" ? record.textPreview : undefined,
      textTruncated: record.textTruncated === true,
      createdAt: typeof record.createdAt === "string" ? record.createdAt : ""
    }];
  });
}

function readMessageReferences(metadata: Record<string, unknown>): AgentMessageReferenceInput[] {
  const raw = metadata.references;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const payload = record.payload;
    if (
      typeof record.id !== "string" ||
      typeof record.kind !== "string" ||
      typeof record.label !== "string" ||
      typeof record.detail !== "string" ||
      typeof record.insertText !== "string" ||
      !payload ||
      typeof payload !== "object"
    ) return [];
    const payloadRecord = payload as Record<string, unknown>;
    if (payloadRecord.kind !== record.kind) return [];
    return [{
      id: record.id,
      kind: record.kind as AgentMessageReferenceInput["kind"],
      label: record.label,
      detail: record.detail,
      insertText: record.insertText,
      payload: payloadRecord as AgentMessageReferenceInput["payload"],
    }];
  });
}

function isAgentRuntimeErrorMetadata(metadata: Record<string, unknown> | undefined) {
  return metadata?.runtimeError === true;
}

function isAgentRuntimeCanceledMetadata(metadata: Record<string, unknown> | undefined) {
  return metadata?.runtimeCanceled === true || metadata?.runtimeStatus === "canceled";
}

async function copyTextToClipboard(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea fallback below.
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

const PendingAttachmentTray: FC<{
  attachments: PendingAgentAttachment[];
  error: string;
  onRemove: (id: string) => void;
}> = ({ attachments, error, onRemove }) => {
  if (!attachments.length && !error) return null;
  return (
    <div className="mx-4 mb-2 flex flex-col gap-2">
      {attachments.length ? (
        <div className="flex flex-wrap gap-2">
          {attachments.map((attachment) => (
            <div key={attachment.id} className="group flex max-w-[260px] items-center gap-2 rounded-xl border border-black/10 bg-black/[0.03] px-2.5 py-2 text-[12px] dark:border-white/10 dark:bg-white/[0.04]">
              {attachment.previewUrl ? (
                <img src={attachment.previewUrl} alt={attachment.fileName} className="h-9 w-9 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10" />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/5 text-agent-muted dark:bg-white/10">
                  {attachment.mimeType.startsWith("image/") ? <ImageIcon className="h-4 w-4" /> : attachment.mimeType.startsWith("text/") ? <FileTextIcon className="h-4 w-4" /> : <PaperclipIcon className="h-4 w-4" />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-agent-text">{attachment.fileName}</span>
                <span className="mt-0.5 block truncate text-[11px] text-agent-muted">{attachment.mimeType || "application/octet-stream"} · {formatBytes(attachment.sizeBytes)}</span>
              </span>
              <button
                type="button"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-agent-muted opacity-70 transition hover:bg-black/5 hover:text-[#b03939] group-hover:opacity-100 dark:hover:bg-white/5"
                title="移除附件"
                onClick={() => onRemove(attachment.id)}
              >
                <Trash2Icon className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {error ? <div className="rounded-lg border border-[#b03939]/20 bg-[#b03939]/10 px-3 py-2 text-[12px] text-[#b03939]">{error}</div> : null}
    </div>
  );
};

function createPendingAttachmentId() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function fileToPendingAttachment(file: File): Promise<PendingAgentAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(`读取附件失败：${file.name}`));
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        reject(new Error(`读取附件失败：${file.name}`));
        return;
      }
      resolve({
        id: createPendingAttachmentId(),
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        dataUrl,
        previewUrl: file.type.startsWith("image/") ? dataUrl : undefined
      });
    };
    reader.readAsDataURL(file);
  });
}

function textToPendingAttachment(text: string): PendingAgentAttachment {
  const mimeType = "text/plain;charset=utf-8";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const sizeBytes = new Blob([text], { type: mimeType }).size;
  return {
    id: createPendingAttachmentId(),
    fileName: `pasted-text-${timestamp}.txt`,
    mimeType,
    sizeBytes,
    dataUrl: `data:${mimeType},${encodeURIComponent(text)}`
  };
}

function getFileNameFromPath(filePath: string) {
  const normalized = filePath.replace(/[\\/]+$/g, "");
  return normalized.split(/[\\/]/).filter(Boolean).pop() || filePath;
}

function pathToPendingAttachment(filePath: string): PendingAgentAttachment {
  return {
    id: createPendingAttachmentId(),
    fileName: getFileNameFromPath(filePath),
    mimeType: "application/octet-stream",
    sizeBytes: 0,
    path: filePath,
  };
}

async function selectNativePathAttachments(): Promise<PendingAgentAttachment[] | undefined> {
  if (!("__TAURI_INTERNALS__" in window)) return undefined;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    title: "选择要发送给 Agent 的附件",
    multiple: true,
    directory: false,
  });
  const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
  return paths
    .filter((filePath): filePath is string => typeof filePath === "string" && filePath.trim().length > 0)
    .map(pathToPendingAttachment);
}

function pendingAttachmentToDraftAttachment(attachment: PendingAgentAttachment): AgentComposerDraftAttachment {
  return {
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    dataUrl: attachment.dataUrl,
    path: attachment.path,
  };
}

function draftAttachmentToPendingAttachment(attachment: AgentComposerDraftAttachment): PendingAgentAttachment {
  return {
    ...attachment,
    id: createPendingAttachmentId(),
    previewUrl: attachment.mimeType.startsWith("image/") ? attachment.dataUrl : undefined,
  };
}

function formatBytes(sizeBytes: number) {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "0 B";
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / 1024 / 1024).toFixed(1)} MB`;
}


function useTypewriterText(messageId: string, content: string, enabled: boolean, onDone?: () => void) {
  const [visibleText, setVisibleText] = useState(() => enabled && content ? "" : content);
  const messageIdRef = useRef(messageId);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (messageIdRef.current === messageId) return;
    messageIdRef.current = messageId;
    setVisibleText(enabled && content ? "" : content);
  }, [content, enabled, messageId]);

  useEffect(() => {
    if (!enabled) {
      setVisibleText(content);
      return;
    }
    if (!content) {
      setVisibleText("");
      return;
    }

    let cancelled = false;
    let doneNotified = false;
    const notifyDone = () => {
      if (doneNotified) return;
      doneNotified = true;
      window.setTimeout(() => onDoneRef.current?.(), 0);
    };
    const tick = () => {
      if (cancelled) return;
      setVisibleText((current) => {
        const base = content.startsWith(current) ? current : "";
        const remaining = content.length - base.length;
        if (remaining <= 0) {
          window.clearInterval(timer);
          notifyDone();
          return content;
        }
        const step = Math.max(1, Math.ceil(remaining / 120));
        const next = content.slice(0, base.length + step);
        if (next.length >= content.length) {
          window.clearInterval(timer);
          notifyDone();
        }
        return next;
      });
    };
    const timer = window.setInterval(tick, 18);
    tick();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [content, enabled, messageId]);

  return enabled ? visibleText : content;
}

const RawMarkdownText: FC<{ children: ReactNode }> = ({ children }) => (
  <AgentMarkdownPart>{String(children ?? "")}</AgentMarkdownPart>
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

const ThreadScrollToBottom: FC<{ visible: boolean; onClick: () => void }> = ({ visible, onClick }) => {
  if (!visible) return null;
  return (
  <TooltipIconButton
    tooltip="滚动到底部"
    variant="outline"
    className="absolute -top-11 right-7 z-20 !h-8 !w-8 rounded-full border border-[#00d1bf]/20 bg-[#f4f6fb]/90 !p-2 text-[#00d1bf] shadow-xl backdrop-blur-xl transition-all hover:bg-white hover:text-[#00c6b5] dark:border-white/10 dark:bg-[#27292f]/80"
    onClick={onClick}
  >
    <ArrowDownIcon className="h-4 w-4" />
  </TooltipIconButton>
  );
};

const ThreadWelcome: FC<{ onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void }> = ({ onOpenWorkspaceTab }) => (
  <div className="pointer-events-none mx-auto flex w-full max-w-[var(--thread-max-width)] flex-col items-center justify-center px-4">
    <h1 className="m-0 text-center text-[26px] font-semibold tracking-normal text-[#101217] dark:text-agent-text">
      你想做一个什么样的游戏？
    </h1>
  </div>
);

const ConversationActionPreviewStrip: FC<{
  previews: AgentActionPreviewRecord[];
  autoExecute: boolean;
  onDecideActionPreview: (previewId: string, decision: "approved" | "rejected") => void | Promise<void>;
  onExecuteActionPreview: (previewId: string) => void | Promise<void>;
}> = ({ previews, autoExecute, onDecideActionPreview, onExecuteActionPreview }) => {
  const [busyActionId, setBusyActionId] = useState<string>();
  const [feedback, setFeedback] = useState("");
  const visiblePreviews = previews
    .filter((preview) => preview.status === "pending" || preview.status === "approved")
    .slice(0, 3);
  if (!visiblePreviews.length) return null;

  async function decide(preview: AgentActionPreviewRecord, decision: "approved" | "rejected") {
    setBusyActionId(`${preview.id}:${decision}`);
    setFeedback("");
    try {
      await onDecideActionPreview(preview.id, decision);
      setFeedback(decision === "approved" ? `已批准：${preview.title}` : `已拒绝：${preview.title}`);
    } finally {
      setBusyActionId(undefined);
    }
  }

  async function execute(preview: AgentActionPreviewRecord) {
    setBusyActionId(`${preview.id}:execute`);
    setFeedback("");
    try {
      await onExecuteActionPreview(preview.id);
      setFeedback(`已发送执行：${preview.title}`);
    } finally {
      setBusyActionId(undefined);
    }
  }

  async function approveAndExecute(preview: AgentActionPreviewRecord) {
    setBusyActionId(`${preview.id}:approve-execute`);
    setFeedback("");
    try {
      await onDecideActionPreview(preview.id, "approved");
      await onExecuteActionPreview(preview.id);
      setFeedback(`已执行：${preview.title}`);
    } finally {
      setBusyActionId(undefined);
    }
  }

  return (
    <div className="mx-3 mb-2 grid gap-2">
      {feedback ? (
        <div className="rounded-full border border-[#00d1bf]/25 bg-[#00d1bf]/10 px-3 py-1 text-[11px] text-[#008f84] dark:text-[#00d1bf]">
          {feedback}
        </div>
      ) : null}
      {visiblePreviews.map((preview) => {
        const diff = readPreviewDiff(preview);
        const schemaSummary = readPreviewSchemaSummary(preview);
        const rejecting = busyActionId === `${preview.id}:rejected`;
        const approving = busyActionId === `${preview.id}:approved`;
        const executing = busyActionId === `${preview.id}:execute`;
        const approvingAndExecuting = busyActionId === `${preview.id}:approve-execute`;
        const busy = Boolean(busyActionId);
        return (
          <article key={preview.id} className="overflow-hidden rounded-xl border border-amber-300/35 bg-amber-50/90 text-[12px] shadow-sm backdrop-blur dark:border-amber-300/20 dark:bg-amber-300/10">
            <div className="flex items-start justify-between gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                  <strong className="min-w-0 truncate text-agent-text">{preview.title}</strong>
                  <span className="rounded-full bg-black/5 px-2 py-0.5 font-mono text-[10px] text-agent-muted dark:bg-white/10">{preview.actionKind}</span>
                  <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] text-agent-muted dark:bg-white/10">{formatActionPreviewStatus(preview.status, autoExecute)}</span>
                </div>
                <p className="m-0 mt-1 line-clamp-2 leading-5 text-agent-muted">{preview.summary}</p>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-agent-subtle">
                  <span>风险：{preview.riskLevel}</span>
                  {preview.expectedCostText ? <span>额度：{preview.expectedCostText}</span> : null}
                  {preview.expectedDurationText ? <span>耗时：{preview.expectedDurationText}</span> : null}
                  {preview.affectedPaths.length ? <span>路径：{preview.affectedPaths.join(", ")}</span> : null}
                  {schemaSummary ? <span>Schema：{schemaSummary}</span> : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {preview.status === "pending" ? (
                  <>
                    <Button type="button" variant="ghost" className="h-7 px-2 text-[11px]" disabled={busy} onClick={() => void decide(preview, "rejected")}>
                      {rejecting ? "拒绝中..." : "拒绝"}
                    </Button>
                    {autoExecute ? (
                      <Button type="button" className="h-7 bg-agent-accent px-2 text-[11px] text-white hover:brightness-110" disabled={busy} onClick={() => void approveAndExecute(preview)}>
                        {approvingAndExecuting ? "执行中..." : "执行"}
                      </Button>
                    ) : (
                      <Button type="button" className="h-7 bg-agent-accent px-2 text-[11px] text-white hover:brightness-110" disabled={busy} onClick={() => void decide(preview, "approved")}>
                        {approving ? "批准中..." : "批准"}
                      </Button>
                    )}
                  </>
                ) : (
                  <Button type="button" className="h-7 bg-agent-accent px-2 text-[11px] text-white hover:brightness-110" disabled={busy} onClick={() => void execute(preview)}>
                    {executing ? "执行中..." : "执行"}
                  </Button>
                )}
              </div>
            </div>
            {diff ? (
              <pre className="max-h-36 overflow-auto border-t border-amber-300/20 bg-white/70 p-2 font-mono text-[10px] leading-4 text-agent-text dark:bg-black/20">
                {diff}
              </pre>
            ) : null}
          </article>
        );
      })}
    </div>
  );
};

function formatActionPreviewStatus(status: AgentActionPreviewRecord["status"], autoExecute = false) {
  if (status === "pending") return autoExecute ? "可执行" : "待审批";
  if (status === "approved") return "待执行";
  if (status === "executed") return "已执行";
  if (status === "rejected") return "已拒绝";
  return "已取消";
}

function readPreviewDiff(preview: AgentActionPreviewRecord) {
  const rawPreview = preview.raw.preview;
  if (!rawPreview || typeof rawPreview !== "object" || Array.isArray(rawPreview)) return "";
  const diff = (rawPreview as Record<string, unknown>).diff;
  return typeof diff === "string" ? diff : "";
}

function readPreviewSchemaSummary(preview: AgentActionPreviewRecord) {
  const toolSchema = preview.raw.toolSchema;
  if (!toolSchema || typeof toolSchema !== "object" || Array.isArray(toolSchema)) return "";
  const schema = toolSchema as Record<string, unknown>;
  const required = Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === "string") : [];
  const inputSchema = schema.inputSchema;
  const properties = inputSchema && typeof inputSchema === "object" && !Array.isArray(inputSchema)
    ? Object.keys((inputSchema as Record<string, unknown>).properties && typeof (inputSchema as Record<string, unknown>).properties === "object" ? (inputSchema as { properties: Record<string, unknown> }).properties : {})
    : [];
  return [required.length ? `required ${required.join(",")}` : "", properties.length ? `${properties.length} props` : ""].filter(Boolean).join(" · ");
}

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
  autoExecute: boolean;
  error: string;
}> = ({ activeRunCount, pendingPreviewCount, autoExecute, error }) => {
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
        <span className="truncate">{autoExecute ? "Ready" : "Needs input"} · {pendingPreviewCount} 个动作{autoExecute ? "可执行" : "待审批"}</span>
      </div>
    );
  }
  return null;
};

type PermissionMode = "ask" | "auto-risk" | "full-access";
type WorkStatusMode = "default" | "readonly" | "ask" | "plan" | "goal" | "learn";

const agentModelMetadata: Record<string, { label: string; description: string }> = {
  "gpt-5.5": { label: "GPT-5.5", description: "复杂编码、长链路修复和深度规划" },
  "gpt-5.4": { label: "GPT-5.4", description: "通用 Agent 工作" },
  "gpt-5.4-mini": { label: "GPT-5.4-Mini", description: "轻量任务和更快响应" },
  "gpt-5.3-codex": { label: "GPT-5.3-Codex", description: "Codex 兼容模型" },
  "gpt-5.3-codex-spark": { label: "GPT-5.3-Codex-Spark", description: "快速文本迭代" },
};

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
  value: Exclude<WorkStatusMode, "default">;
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

const defaultWorkStatusMode = {
  value: "default" as const,
  label: "默认模式",
  description: "不指定工作流；完全访问则直接做，否则按批准设置处理",
  icon: CheckIcon,
};

const slashCommandOptions: Array<{
  command: string;
  label: string;
  description: string;
  icon: FC<{ className?: string }>;
  enabled: boolean;
  action:
    | { type: "openTab"; tab: AgentWorkspaceTab }
    | { type: "openModelMenu" }
    | { type: "openPermissionMenu" }
    | { type: "openWorkStatusMenu" }
    | { type: "setWorkStatus"; mode: WorkStatusMode }
    | { type: "insertText"; text: string }
    | { type: "disabled" };
}> = [
  { command: "/mcp", label: "MCP", description: "显示 MCP 服务器和 Maker 工具状态", icon: PaperclipIcon, enabled: true, action: { type: "openTab", tab: "tools" } },
  { command: "/个性", label: "个性", description: "选择 Codex 的回应方式", icon: SettingsIcon, enabled: false, action: { type: "disabled" } },
  { command: "/侧边", label: "侧边", description: "在临时分支中发起侧边对话", icon: MessageCircleQuestionIcon, enabled: false, action: { type: "disabled" } },
  { command: "/反馈", label: "反馈", description: "发送有关此聊天的反馈", icon: MessageCircleQuestionIcon, enabled: false, action: { type: "disabled" } },
  { command: "/推理", label: "推理", description: "调整当前模型的思考程度", icon: ClipboardListIcon, enabled: true, action: { type: "openModelMenu" } },
  { command: "/模型", label: "模型", description: "选择当前 Agent 模型", icon: Gamepad2Icon, enabled: true, action: { type: "openModelMenu" } },
  { command: "/状态", label: "状态", description: "显示当前权限、模式、模型和上下文状态", icon: LogsIcon, enabled: true, action: { type: "openWorkStatusMenu" } },
  { command: "/目标", label: "目标", description: "设置 Codex 将持续努力实现的目标模式", icon: TargetIcon, enabled: true, action: { type: "setWorkStatus", mode: "goal" } },
  { command: "/计划模式", label: "计划模式", description: "开启计划模式，先计划再执行", icon: ClipboardListIcon, enabled: true, action: { type: "setWorkStatus", mode: "plan" } },
  { command: "/只读", label: "只读", description: "只分析和回答，不主动修改文件", icon: EyeIcon, enabled: true, action: { type: "setWorkStatus", mode: "readonly" } },
  { command: "/询问", label: "询问", description: "先询问或给选项，不直接执行", icon: MessageCircleQuestionIcon, enabled: true, action: { type: "setWorkStatus", mode: "ask" } },
  { command: "/权限", label: "权限", description: "查看或切换只读、询问、替我批准、完全访问", icon: ShieldCheckIcon, enabled: true, action: { type: "openPermissionMenu" } },
  { command: "/记忆", label: "记忆", description: "生成中", icon: BookOpenIcon, enabled: false, action: { type: "disabled" } }
];

const referenceKindIcons: Record<AgentComposerReferenceKind, FC<{ className?: string }>> = {
  project: FolderUpIcon,
  tool: WrenchIcon,
  asset: ImageIcon,
  task: ClipboardListIcon,
  "build-log": LogsIcon,
  "runtime-log": LogsIcon,
  preview: EyeIcon,
  knowledge: BookOpenIcon,
};

const Composer: FC<{
  draftScope: string;
  context?: AgentContextSnapshot;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
  onSendMessage: (content: string, attachments?: AgentMessageAttachmentInput[], references?: AgentMessageReferenceInput[], attachmentSourceMessageId?: string, continueSourceMessageId?: string) => Promise<void>;
  onStopGeneration: () => void;
}> = ({ draftScope, context, permissionMode, onPermissionModeChange, onOpenWorkspaceTab, onSendMessage, onStopGeneration }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [workStatusMode, setWorkStatusMode] = useState<WorkStatusMode>("default");
  const [permissionMenuOpen, setPermissionMenuOpen] = useState(false);
  const [workStatusMenuOpen, setWorkStatusMenuOpen] = useState(false);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [referenceMenuOpen, setReferenceMenuOpen] = useState(false);
  const [referenceCursorPos, setReferenceCursorPos] = useState(0);
  const [referenceSelectedIndex, setReferenceSelectedIndex] = useState(0);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSettings, setModelSettings] = useState<AgentRuntimeSettings>();
  const [runtimeModelIds, setRuntimeModelIds] = useState<string[]>([]);
  const [runtimeModelListError, setRuntimeModelListError] = useState("");
  const [runtimeModelListLoading, setRuntimeModelListLoading] = useState(false);
  const [modelSettingsBusy, setModelSettingsBusy] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAgentAttachment[]>([]);
  const [selectedReferences, setSelectedReferences] = useState<AgentMessageReferenceInput[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [sendingWithAttachments, setSendingWithAttachments] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerShellRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);
  const restoredDraftScopeRef = useRef("");
  const skipDraftWriteRef = useRef(false);
  const composerInput = unstable_useComposerInput();
  const selectedPermissionMode = permissionModes.find((mode) => mode.value === permissionMode) ?? permissionModes[0];
  const selectedWorkStatusMode = workStatusModes.find((mode) => mode.value === workStatusMode) ?? defaultWorkStatusMode;
  const references = useMemo(() => buildAgentComposerReferences(context), [context]);
  const referenceTrigger = findAgentComposerReferenceTrigger(composerInput.value, referenceCursorPos);
  const visibleReferences = useMemo(
    () => referenceTrigger ? filterAgentComposerReferences(references, referenceTrigger.filter) : [],
    [referenceTrigger, references],
  );
  const slashQuery = composerInput.value.startsWith("/")
    ? composerInput.value.slice(1).trim().toLowerCase()
    : "";
  const visibleSlashCommands = slashCommandOptions.filter((option) => {
    if (!composerInput.value.startsWith("/")) return false;
    if (!slashQuery) return true;
    return option.command.toLowerCase().includes(slashQuery) || option.label.toLowerCase().includes(slashQuery);
  });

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

  useEffect(() => {
    restoredDraftScopeRef.current = draftScope;
    skipDraftWriteRef.current = true;
    composerInput.setText(readAgentComposerDraft(localStorage, draftScope));
    setPendingAttachments(readAgentComposerDraftAttachments(localStorage, draftScope).map(draftAttachmentToPendingAttachment));
    setSlashMenuOpen(false);
    setReferenceMenuOpen(false);
  }, [draftScope]);

  useEffect(() => {
    if (restoredDraftScopeRef.current !== draftScope) return;
    if (skipDraftWriteRef.current) {
      skipDraftWriteRef.current = false;
      return;
    }
    writeAgentComposerDraft(
      localStorage,
      draftScope,
      composerInput.value,
      pendingAttachments.map(pendingAttachmentToDraftAttachment),
    );
  }, [composerInput.value, draftScope, pendingAttachments]);

  useEffect(() => {
    if (!isExpanded && !permissionMenuOpen && !workStatusMenuOpen && !slashMenuOpen && !referenceMenuOpen && !modelMenuOpen) return;
    const closeMenusOnOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && composerShellRef.current?.contains(target)) return;
      setIsExpanded(false);
      setPermissionMenuOpen(false);
      setWorkStatusMenuOpen(false);
      setSlashMenuOpen(false);
      setReferenceMenuOpen(false);
      setModelMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeMenusOnOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", closeMenusOnOutsidePointerDown, true);
  }, [isExpanded, modelMenuOpen, permissionMenuOpen, referenceMenuOpen, slashMenuOpen, workStatusMenuOpen]);

  useEffect(() => {
    setReferenceSelectedIndex(0);
  }, [referenceTrigger?.filter]);

  useEffect(() => {
    if (!referenceTrigger || references.length === 0) return;
    setReferenceMenuOpen(true);
    setSlashMenuOpen(false);
  }, [referenceTrigger?.atPos, referenceTrigger?.filter, references.length]);

  useEffect(() => {
    if (!modelMenuOpen) return;
    if (runtimeModelIds.length > 0) return;
    let cancelled = false;
    setRuntimeModelListLoading(true);
    setRuntimeModelListError("");
    void listAgentRuntimeModels()
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setRuntimeModelIds(result.models);
          setRuntimeModelListError("");
        } else {
          setRuntimeModelIds([]);
          setRuntimeModelListError(result.error || "模型列表获取失败");
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setRuntimeModelIds([]);
        setRuntimeModelListError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!cancelled) setRuntimeModelListLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modelMenuOpen, runtimeModelIds.length]);

  async function refreshRuntimeModels(forceRefresh = false) {
    setRuntimeModelListLoading(true);
    setRuntimeModelListError("");
    try {
      const result = await listAgentRuntimeModels({ forceRefresh });
      if (result.ok) {
        setRuntimeModelIds(result.models);
        setRuntimeModelListError(result.error || "");
      } else {
        if (forceRefresh) setRuntimeModelIds([]);
        setRuntimeModelListError(result.error || "模型列表获取失败");
      }
    } catch (error) {
      if (forceRefresh) setRuntimeModelIds([]);
      setRuntimeModelListError(error instanceof Error ? error.message : String(error));
    } finally {
      setRuntimeModelListLoading(false);
    }
  }

  async function updateModelSettings(input: { modelId?: string; reasoningEffort?: AgentReasoningEffort }) {
    const nextModelId = input.modelId ?? modelSettings?.modelId ?? "gpt-5.5";
    const nextReasoningEffort = input.reasoningEffort ?? modelSettings?.reasoningEffort ?? "high";
    setModelSettings((current) => ({
      provider: current?.provider ?? "openai-compatible",
      apiProtocol: current?.apiProtocol ?? "responses",
      baseUrl: current?.baseUrl ?? "",
      modelId: nextModelId,
      reasoningEffort: nextReasoningEffort,
      apiKeyConfigured: current?.apiKeyConfigured ?? false
    }));
    setModelSettingsBusy(true);
    try {
      const result = await saveAgentRuntimeSettings({
        modelId: nextModelId,
        reasoningEffort: nextReasoningEffort,
      });
      setModelSettings(result.settings);
    } finally {
      setModelSettingsBusy(false);
    }
  }

  async function addFiles(files: File[]) {
    setAttachmentError("");
    const nextFiles = files.slice(0, Math.max(0, MAX_PENDING_ATTACHMENTS - pendingAttachments.length));
    if (files.length > nextFiles.length) {
      setAttachmentError(`单条消息最多支持 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
    }
    const converted: PendingAgentAttachment[] = [];
    for (const file of nextFiles) {
      if (file.size > MAX_PENDING_ATTACHMENT_BYTES) {
        setAttachmentError(`附件 ${file.name} 超过 ${Math.floor(MAX_PENDING_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
        continue;
      }
      converted.push(await fileToPendingAttachment(file));
    }
    if (converted.length) setPendingAttachments((current) => [...current, ...converted]);
  }

  function addPathAttachments(attachments: PendingAgentAttachment[]) {
    setAttachmentError("");
    const nextAttachments = attachments.slice(0, Math.max(0, MAX_PENDING_ATTACHMENTS - pendingAttachments.length));
    if (attachments.length > nextAttachments.length) {
      setAttachmentError(`单条消息最多支持 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
    }
    const accepted = nextAttachments.filter((attachment) => {
      if (attachment.sizeBytes > MAX_PENDING_PATH_ATTACHMENT_BYTES) {
        setAttachmentError(`附件 ${attachment.fileName} 超过 ${Math.floor(MAX_PENDING_PATH_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
        return false;
      }
      return Boolean(attachment.path);
    });
    if (accepted.length) setPendingAttachments((current) => [...current, ...accepted]);
  }

  async function chooseAttachmentFiles() {
    try {
      const nativeAttachments = await selectNativePathAttachments();
      if (nativeAttachments) {
        addPathAttachments(nativeAttachments);
        return;
      }
    } catch (caught) {
      setAttachmentError(caught instanceof Error ? caught.message : String(caught));
    }
    fileInputRef.current?.click();
  }

  function removePendingAttachment(id: string) {
    setPendingAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  async function sendComposerMessage() {
    const text = composerInput.value.trim();
    if (!text && pendingAttachments.length === 0) return;
    const content = text || "请查看附件。";
    const previousInput = composerInput.value;
    const previousAttachments = pendingAttachments;
    const previousReferences = selectedReferences;
    setSendingWithAttachments(true);
    setAttachmentError("");
    composerInput.setText("");
    setPendingAttachments([]);
    setSelectedReferences([]);
    setSlashMenuOpen(false);
    setReferenceMenuOpen(false);
    clearAgentComposerDraft(localStorage, draftScope);
    try {
      await onSendMessage(content, previousAttachments.map(({ id, previewUrl, ...attachment }) => attachment), previousReferences);
    } catch (caught) {
      composerInput.setText(previousInput);
      setPendingAttachments(previousAttachments);
      setSelectedReferences(previousReferences);
      setAttachmentError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSendingWithAttachments(false);
    }
  }

  function selectSlashCommand(option: (typeof slashCommandOptions)[number]) {
    if (!option.enabled) return;
    if (option.action.type === "openTab") {
      onOpenWorkspaceTab(option.action.tab);
    } else if (option.action.type === "openModelMenu") {
      setModelMenuOpen(true);
      setPermissionMenuOpen(false);
      setWorkStatusMenuOpen(false);
      setReferenceMenuOpen(false);
    } else if (option.action.type === "openPermissionMenu") {
      setPermissionMenuOpen(true);
      setWorkStatusMenuOpen(false);
      setModelMenuOpen(false);
      setReferenceMenuOpen(false);
    } else if (option.action.type === "openWorkStatusMenu") {
      setWorkStatusMenuOpen(true);
      setPermissionMenuOpen(false);
      setModelMenuOpen(false);
      setReferenceMenuOpen(false);
    } else if (option.action.type === "setWorkStatus") {
      setWorkStatusMode(option.action.mode);
    } else if (option.action.type === "insertText") {
      composerInput.setText(option.action.text);
    }
    setSlashMenuOpen(false);
    if (option.action.type !== "insertText") composerInput.setText("");
  }

  function updateReferenceMenuState(value: string, cursorPos: number) {
    setReferenceCursorPos(cursorPos);
    const nextTrigger = findAgentComposerReferenceTrigger(value, cursorPos);
    setReferenceMenuOpen(Boolean(nextTrigger && references.length > 0));
    if (nextTrigger) setSlashMenuOpen(false);
  }

  function selectReference(reference: ReturnType<typeof buildAgentComposerReferences>[number]) {
    const next = replaceAgentComposerReferenceToken(
      composerInput.value,
      referenceCursorPos,
      reference.insertText,
    );
    composerInput.setText(next.value);
    setSelectedReferences((current) => current.some((item) => item.id === reference.id) ? current : [...current, reference]);
    setReferenceCursorPos(next.cursorPos);
    setReferenceMenuOpen(false);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(next.cursorPos, next.cursorPos);
    });
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (event.dataTransfer.types.includes("Files")) event.preventDefault();
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length) {
      void addFiles(files);
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (text.length < LONG_PASTE_ATTACHMENT_CHARS) return;
    event.preventDefault();
    if (pendingAttachments.length >= MAX_PENDING_ATTACHMENTS) {
      setAttachmentError(`单条消息最多支持 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
      return;
    }
    const attachment = textToPendingAttachment(text);
    if (attachment.sizeBytes > MAX_PENDING_ATTACHMENT_BYTES) {
      setAttachmentError(`粘贴文本超过 ${Math.floor(MAX_PENDING_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
      return;
    }
    setAttachmentError("已将长文本粘贴为文本附件，发送后会进入上下文预览。");
    setPendingAttachments((current) => [...current, attachment]);
  }

  return (
    <ComposerPrimitive.Root className="relative flex w-full flex-col px-4">
      <div
        ref={composerShellRef}
        className="agent-composer-shell flex w-full flex-col rounded-[18px] border border-[#d6d9de] bg-white shadow-[0_4px_18px_rgba(15,23,42,0.12)] transition-shadow hover:shadow-[0_8px_24px_rgba(15,23,42,0.14)] focus-within:shadow-[0_8px_24px_rgba(15,23,42,0.14)] dark:border-white/12 dark:bg-[#2a2b30] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24)]"
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <textarea
          ref={textareaRef}
          value={composerInput.value}
          onChange={(event) => {
            composerInput.setText(event.target.value);
            setSlashMenuOpen(event.target.value.startsWith("/"));
            updateReferenceMenuState(event.target.value, event.target.selectionStart);
          }}
          onClick={(event) => {
            updateReferenceMenuState(composerInput.value, event.currentTarget.selectionStart);
          }}
          onKeyUp={(event) => {
            if (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete") return;
            updateReferenceMenuState(composerInput.value, event.currentTarget.selectionStart);
          }}
          onPaste={handlePaste}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onKeyDown={(event) => {
            const cursorPos = event.currentTarget.selectionStart;
            setReferenceCursorPos(cursorPos);
            if (event.key === "/" && !composerInput.value)
              setSlashMenuOpen(true);
            if (event.key === "@" && !findAgentComposerReferenceTrigger(composerInput.value, cursorPos)) {
              setReferenceMenuOpen(references.length > 0);
              setSlashMenuOpen(false);
            }
            if (event.key === "Escape" && (slashMenuOpen || referenceMenuOpen)) {
              event.preventDefault();
              setSlashMenuOpen(false);
              setReferenceMenuOpen(false);
              return;
            }
            if (referenceMenuOpen && visibleReferences.length > 0) {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setReferenceSelectedIndex((index) => (index + 1) % visibleReferences.length);
                return;
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setReferenceSelectedIndex((index) => (index - 1 + visibleReferences.length) % visibleReferences.length);
                return;
              }
              if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                const selectedReference = visibleReferences[referenceSelectedIndex] ?? visibleReferences[0];
                if (selectedReference) selectReference(selectedReference);
                return;
              }
            }
            if (shouldSubmitAgentComposerInput(event, "enter", composingRef.current)) {
              event.preventDefault();
              void sendComposerMessage();
            }
          }}
          placeholder="提出创意、问题，或随便聊聊..."
          className="max-h-[180px] min-h-[58px] w-full resize-none overflow-y-auto bg-transparent px-4 pt-4 font-sans text-[15px] font-normal leading-relaxed text-[#1f2328] outline-none placeholder:font-normal placeholder:text-[#8b8f97] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 md:text-[15px] dark:text-[#f4f6fb] dark:placeholder:text-[#8f949f]"
          rows={1}
          autoFocus
          aria-label="Agent Message Input"
        />
        <AnimatePresence>
          {slashMenuOpen && visibleSlashCommands.length ? (
            <motion.div
              className="absolute bottom-[calc(100%+8px)] left-4 right-4 z-[10000] max-h-[260px] overflow-y-auto rounded-lg border border-black/10 bg-white p-1 shadow-[0_12px_34px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30] md:right-auto md:w-[440px]"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <div className="grid gap-1">
                {visibleSlashCommands.map((option) => (
                  <button
                    key={option.command}
                    type="button"
                    title={option.description}
                    disabled={!option.enabled}
                    className={cn(
                      "flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-45 dark:hover:bg-white/5",
                      !option.enabled && "hover:bg-transparent dark:hover:bg-transparent"
                    )}
                    onClick={() => selectSlashCommand(option)}
                  >
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-agent-text">
                      {option.command}
                    </span>
                    <span className="min-w-0 flex-[2] truncate text-[12px] text-agent-muted">
                      {option.description}
                    </span>
                    <option.icon className="h-4 w-4 shrink-0 text-agent-subtle" />
                  </button>
                ))}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {referenceMenuOpen && visibleReferences.length ? (
            <motion.div
              className="absolute bottom-[calc(100%+8px)] left-4 right-4 z-[10000] max-h-[260px] overflow-y-auto rounded-lg border border-black/10 bg-white p-1 shadow-[0_12px_34px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30] md:right-auto md:w-[440px]"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <div className="grid gap-1">
                {visibleReferences.map((reference, index) => {
                  const ReferenceIcon = referenceKindIcons[reference.kind];
                  return (
                    <button
                      key={reference.id}
                      type="button"
                      title={`${reference.label} · ${reference.detail}`}
                      className={cn(
                        "flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5",
                        index === referenceSelectedIndex && "bg-black/5 dark:bg-white/5",
                      )}
                      onMouseEnter={() => setReferenceSelectedIndex(index)}
                      onClick={() => selectReference(reference)}
                    >
                      <ReferenceIcon className="h-4 w-4 shrink-0 text-agent-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-agent-text">
                          {reference.label}
                        </span>
                        <span className="block truncate text-[10px] text-agent-muted">
                          {reference.detail}
                        </span>
                      </span>
                      <span className="max-w-[72px] shrink-0 truncate font-mono text-[11px] font-medium text-agent-muted">
                        {reference.insertText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.currentTarget.value = "";
            void addFiles(files);
          }}
        />
        <PendingAttachmentTray attachments={pendingAttachments} error={attachmentError} onRemove={removePendingAttachment} />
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
                    <motion.div
                      className="absolute bottom-full left-0 z-[10000] mb-2 flex w-36 flex-col overflow-hidden rounded-xl border border-black/10 bg-white p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] dark:border-white/10 dark:bg-[#2b2c30]"
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      transition={{ type: "spring", stiffness: 400, damping: 25 }}
                    >
                      <button
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] text-agent-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                        onClick={() => { setIsExpanded(false); void chooseAttachmentFiles(); }}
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
                    <motion.div
                      className="absolute bottom-full left-0 z-[10000] mb-2 w-[330px] overflow-hidden rounded-2xl border border-black/10 bg-white p-2 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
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
                            onPermissionModeChange(mode.value);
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
            {workStatusMode !== "default" ? (
            <div className="relative">
              <div className="flex h-7 items-center overflow-hidden rounded-full bg-black/[0.04] text-agent-muted transition-colors hover:bg-black/[0.06] dark:bg-white/[0.06] dark:hover:bg-white/[0.08]">
                <button
                  type="button"
                  className="flex h-full items-center gap-1.5 px-2.5 text-[12px] font-medium"
                  onClick={() => {
                    setWorkStatusMenuOpen((open) => !open);
                    setPermissionMenuOpen(false);
                    setModelMenuOpen(false);
                  }}
                >
                  <selectedWorkStatusMode.icon className="h-3.5 w-3.5 shrink-0" />
                  {selectedWorkStatusMode.label}
                </button>
                <button
                  type="button"
                  className="flex h-full w-6 items-center justify-center border-l border-black/5 text-agent-subtle transition-colors hover:bg-black/5 hover:text-agent-text dark:border-white/5 dark:hover:bg-white/5"
                  aria-label="恢复默认模式"
                  title="恢复默认模式"
                  onClick={() => setWorkStatusMode("default")}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <AnimatePresence>
                {workStatusMenuOpen && (
                  <>
                    <motion.div
                      className="absolute bottom-full left-0 z-[10000] mb-2 max-h-[310px] w-[286px] overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 420, damping: 28 }}
                    >
                      <div className="px-3 py-2 text-[12px] font-semibold text-agent-muted">
                        工作状态
                      </div>
                      <div className="custom-scrollbar max-h-[252px] overflow-y-auto pr-1">
                        {workStatusModes.map((mode) => (
                          <button
                            key={mode.value}
                            type="button"
                            className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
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
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <AgentModelMenu
              settings={modelSettings}
              busy={modelSettingsBusy}
              modelIds={runtimeModelIds}
              modelListLoading={runtimeModelListLoading}
              modelListError={runtimeModelListError}
              onRefreshModels={() => refreshRuntimeModels(true)}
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
              <TooltipIconButton
                tooltip="发送消息"
                className="h-9 w-9 rounded-full bg-[#00d1bf] text-[#062421] shadow-[0_0_12px_rgba(0,209,191,0.4)] transition-all hover:bg-[#00e2cf] hover:shadow-[0_0_16px_rgba(0,209,191,0.6)] disabled:opacity-60"
                disabled={sendingWithAttachments || (!composerInput.value.trim() && pendingAttachments.length === 0)}
                onClick={() => void sendComposerMessage()}
              >
                {sendingWithAttachments ? <Loader2Icon className="h-5 w-5 shrink-0 animate-spin" /> : <ArrowUpIcon className="h-5 w-5 shrink-0" />}
              </TooltipIconButton>
            </AuiIf>
            <AuiIf condition={(state) => state.thread.isRunning}>
              <ComposerPrimitive.Cancel asChild>
                <TooltipIconButton tooltip="停止生成" className="h-8 w-8 rounded-full border border-agent-border bg-agent-panel text-agent-text shadow-sm hover:bg-agent-surface" onClick={() => onStopGeneration()}>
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
  return agentModelMetadata[modelId.trim()]?.label ?? modelId.trim();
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
  modelIds: string[];
  modelListLoading: boolean;
  modelListError: string;
  onRefreshModels: () => void | Promise<void>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectModel: (modelId: string) => Promise<void>;
  onSelectReasoningEffort: (reasoningEffort: AgentReasoningEffort) => Promise<void>;
}> = ({ settings, busy, modelIds, modelListLoading, modelListError, onRefreshModels, open, onOpenChange, onSelectModel, onSelectReasoningEffort }) => {
  const selectedModelId = settings?.modelId?.trim() || "gpt-5.5";
  const selectedReasoningEffort = settings?.reasoningEffort ?? "high";
  const [reasoningPanelOpen, setReasoningPanelOpen] = useState(false);
  const modelRows = useMemo(() => {
    const ids = modelIds.length ? modelIds : [selectedModelId];
    const uniqueIds = ids.includes(selectedModelId) ? ids : [selectedModelId, ...ids];
    return uniqueIds.map((modelId) => ({
      value: modelId,
      label: formatModelLabel(modelId),
      description: agentModelMetadata[modelId]?.description ?? "由 /models 接口返回"
    }));
  }, [modelIds, selectedModelId]);

  function selectModel(modelId: string) {
    flushSync(() => {
      onOpenChange(false);
      setReasoningPanelOpen(false);
    });
    void onSelectModel(modelId).catch(() => undefined);
  }

  function selectReasoningEffort(reasoningEffort: AgentReasoningEffort) {
    flushSync(() => {
      onOpenChange(false);
      setReasoningPanelOpen(false);
    });
    void onSelectReasoningEffort(reasoningEffort).catch(() => undefined);
  }

  return (
    <div className="relative">
      <button
        type="button"
        className={cn(
          "flex h-7 w-[86px] items-center gap-1 rounded-full border px-2 text-[12px] font-medium transition-colors",
          "border-black/5 bg-gray-50/50 text-agent-muted hover:bg-black/5 hover:text-agent-text dark:border-white/5 dark:bg-[#323337]/50 dark:hover:bg-white/5",
          open && "border-[#00d1bf]/30 bg-[#00d1bf]/10 text-[#00d1bf]",
          busy && "opacity-80"
        )}
        onClick={() => {
          setReasoningPanelOpen(false);
          onOpenChange(!open);
        }}
        title={`模型：${formatModelLabel(selectedModelId)}，推理：${formatReasoningLabel(selectedReasoningEffort)}`}
      >
        <span className="min-w-0 flex-1 truncate text-left">{formatCompactModelLabel(selectedModelId)}</span>
        <span className="shrink-0 text-agent-subtle">{formatReasoningLabel(selectedReasoningEffort)}</span>
        <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="absolute bottom-full right-0 z-[10000] mb-2 flex w-[220px] flex-col overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-agent-muted">
                <span>{modelIds.length ? "模型" : "当前模型"}</span>
                <button
                  type="button"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-agent-muted transition-colors hover:bg-black/5 hover:text-agent-text disabled:opacity-60 dark:hover:bg-white/5"
                  title="刷新模型列表"
                  disabled={modelListLoading}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRefreshModels();
                  }}
                >
                  <RefreshCwIcon className={cn("h-3.5 w-3.5", modelListLoading && "animate-spin")} />
                </button>
              </div>
              <div className="scrollbar-none max-h-[230px] overflow-y-auto pb-1">
                {modelListError ? (
                  <div className="mx-1 mb-1 rounded-xl border border-[#ff6b6b]/20 bg-[#ff4d4f]/10 px-2.5 py-2 text-[12px] leading-5 text-[#ffb4b4]">
                    {modelListError}
                  </div>
                ) : null}
                {modelRows.map((model) => {
                  const selected = selectedModelId === model.value;
                  return (
                    <button
                      key={model.value}
                      type="button"
                      className={cn(
                        "flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-[13px] transition-colors hover:bg-black/5 dark:hover:bg-white/5",
                        selected ? "text-[#00a99b] dark:text-[#00d1bf]" : "text-agent-text"
                      )}
                      onMouseEnter={() => setReasoningPanelOpen(false)}
                      onFocus={() => setReasoningPanelOpen(false)}
                      onClick={() => selectModel(model.value)}
                      title={`${model.label} · ${model.description}`}
                    >
                      <span className="min-w-0 flex-1 truncate">{model.label}</span>
                      {selected ? <CheckIcon className="h-3.5 w-3.5 shrink-0" /> : null}
                    </button>
                  );
                })}
              </div>
              <div className="border-t border-black/10 pt-1 dark:border-white/10">
                <button
                  type="button"
                  className="flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-left text-[12px] text-agent-muted transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
                  onMouseEnter={() => setReasoningPanelOpen(true)}
                  onFocus={() => setReasoningPanelOpen(true)}
                  onClick={() => setReasoningPanelOpen((value) => !value)}
                >
                  <span className="min-w-0 flex-1">思考程度</span>
                  <span className="shrink-0 font-medium text-agent-text">{formatReasoningLabel(selectedReasoningEffort)}</span>
                  <ChevronLeftIcon className="h-3.5 w-3.5 shrink-0 text-agent-subtle" />
                </button>
              </div>
            </motion.div>
            <AnimatePresence>
              {reasoningPanelOpen ? (
                <motion.div
                  className="absolute bottom-full right-[228px] z-[10001] mb-2 w-[108px] overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#2b2c30]"
                  initial={{ opacity: 0, x: 8, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 8, y: 8, scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 420, damping: 28 }}
                >
                  {reasoningEffortOptions.map((option) => {
                    const selected = selectedReasoningEffort === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={cn(
                          "flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-[13px] transition-colors hover:bg-black/5 dark:hover:bg-white/5",
                          selected ? "text-[#00a99b] dark:text-[#00d1bf]" : "text-agent-text"
                        )}
                        onClick={() => selectReasoningEffort(option.value)}
                        title={option.description}
                      >
                        <span className="min-w-0 flex-1 truncate">{option.displayLabel}</span>
                        {selected ? <CheckIcon className="h-3.5 w-3.5 shrink-0" /> : null}
                      </button>
                    );
                  })}
                </motion.div>
              ) : null}
            </AnimatePresence>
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
  <MessagePrimitive.Root className="group relative mx-auto mb-5 flex w-full max-w-[var(--thread-max-width)] gap-4 px-5" data-role="assistant">
    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
      <img
        src="/taptap-maker/tap-BM8wfTgR.webp"
        alt="Bot Avatar"
        className="h-full w-full rounded-full object-cover"
      />
    </div>
    <div className="min-w-0 flex-1 pt-1">
      <SharedAssistantMessage
        actionBar={<AssistantActionBar />}
        branchPicker={<BranchPicker />}
        contentClassName="[contain-intrinsic-size:auto_24px] [content-visibility:auto]"
      >
        <MessagePrimitive.Parts>
          {({ part }) => {
            if (part.type === "text") return <MarkdownText />;
            if (part.type === "tool-call") return part.toolUI ?? <ToolFallback {...part} />;
            return null;
          }}
        </MessagePrimitive.Parts>
        <MessageError />
      </SharedAssistantMessage>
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
    <SharedUserBubble
      className="col-start-2 min-w-0"
      bubbleClassName="max-w-[min(800px,82%)]"
      actionBar={
        <div className="absolute top-1/2 left-0 -translate-x-full -translate-y-1/2 pr-2 peer-empty:hidden">
          <UserActionBar />
        </div>
      }
      branchPicker={<BranchPicker className="col-span-full col-start-1 row-start-3 -mr-1 justify-end" />}
    >
      <div className="min-h-0 min-w-0 max-w-full break-words rounded-none p-0 shadow-none">
        <div className="whitespace-pre-wrap text-[15px] leading-relaxed">
          <MessagePrimitive.Parts />
        </div>
      </div>
    </SharedUserBubble>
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
