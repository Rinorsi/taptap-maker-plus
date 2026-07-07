import {
  ArrowDownIcon,
  ChevronDownIcon,
  ClockIcon,
  Loader2Icon,
  MessageSquareIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../../lib/utils";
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
import { toTokenicodeMessages, getTokenicodeActivity } from "./adapter";
import { TokenicodeInputBar } from "./TokenicodeInputBar";
import { TokenicodeMessageList } from "./TokenicodeMessageBubble";
import type { TokenicodeMessage } from "./types";
import { formatAgentStatusError, readMessageReferences, type PermissionMode } from "./utils";

export function TokenicodeChatSurface({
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
  const scrollParentRef = useRef<HTMLDivElement | null>(null);
  const [expandedMessageIds, setExpandedMessageIds] = useState<Set<string>>(() => new Set());
  const [messageActionError, setMessageActionError] = useState("");
  const [busyMessageActionId, setBusyMessageActionId] = useState<string>();
  const [permissionMode, setPermissionMode] = useState<PermissionMode>("full-access");
  const [loadBusy, setLoadBusy] = useState<"earlier" | "later">();
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const visibleMessages = useMemo(() => messages.filter((message) => message.role !== "system" || message.content.trim()), [messages]);
  const tokenicodeMessages = useMemo(() => toTokenicodeMessages(visibleMessages, actionPreviews), [visibleMessages, actionPreviews]);
  const activity = useMemo(() => getTokenicodeActivity(visibleMessages, actionPreviews, activeRunCount, error || messageActionError), [actionPreviews, activeRunCount, error, messageActionError, visibleMessages]);
  const draftScope = activeSession?.id ?? projectId ?? "new";
  const statusError = formatAgentStatusError(error || messageActionError);
  const hasMessages = tokenicodeMessages.length > 0;
  const shouldShowWelcome = showWelcome && !hasMessages;

  useEffect(() => {
    const element = scrollParentRef.current;
    if (!element) return;
    const onScroll = () => {
      const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
      setShowScrollToBottom(distance > 240);
    };
    element.addEventListener("scroll", onScroll);
    onScroll();
    return () => element.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const element = scrollParentRef.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    const shouldStickToBottom = distance < 320 || activeRunCount > 0;
    if (!shouldStickToBottom) return;
    window.requestAnimationFrame(() => {
      element.scrollTo({ top: element.scrollHeight, behavior: activeRunCount > 0 ? "auto" : "smooth" });
    });
  }, [activeRunCount, tokenicodeMessages.length]);

  const toggleExpanded = useCallback((messageId: string) => {
    setExpandedMessageIds((current) => {
      const next = new Set(current);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  }, []);

  const resendMessage = useCallback(async (message: TokenicodeMessage) => {
    const sourceMessage = message.source;
    const content = (sourceMessage?.content ?? message.content).trim();
    if (!sourceMessage || !content) {
      setMessageActionError("消息内容为空，无法重新发送。");
      return;
    }
    setBusyMessageActionId(message.id);
    setMessageActionError("");
    try {
      await onSendMessage(
        content,
        undefined,
        readMessageReferences(sourceMessage.metadata),
        sourceMessage.id,
        undefined,
        sourceMessage.id,
      );
      onSynced();
    } catch (caught) {
      setMessageActionError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusyMessageActionId(undefined);
    }
  }, [onSendMessage, onSynced]);

  const regenerateMessage = useCallback(async (message: TokenicodeMessage) => {
    const sourceMessage = message.source;
    if (!sourceMessage) {
      setMessageActionError("没有找到这条回复对应的原始消息，无法重新生成。");
      return;
    }
    const visibleSourceMessages = visibleMessages.filter((item) => item.role !== "system");
    const sourceIndex = visibleSourceMessages.findIndex((item) => item.id === sourceMessage.id);
    for (let index = sourceIndex - 1; index >= 0; index -= 1) {
      const previous = visibleSourceMessages[index];
      if (previous?.role === "user" && previous.content.trim()) {
        setBusyMessageActionId(message.id);
        setMessageActionError("");
        try {
          await onSendMessage(
            previous.content,
            undefined,
            readMessageReferences(previous.metadata),
            previous.id,
            undefined,
            previous.id,
          );
          onSynced();
        } catch (caught) {
          setMessageActionError(caught instanceof Error ? caught.message : String(caught));
        } finally {
          setBusyMessageActionId(undefined);
        }
        return;
      }
    }
    setMessageActionError("没有找到这条回复对应的上一条用户消息，无法重新生成。");
  }, [onSendMessage, onSynced, visibleMessages]);

  const continueMessage = useCallback(async (message: TokenicodeMessage) => {
    const sourceMessage = message.source;
    if (!sourceMessage) {
      setMessageActionError("没有找到这条回复对应的原始消息，无法继续生成。");
      return;
    }
    setBusyMessageActionId(message.id);
    setMessageActionError("");
    try {
      await onSendMessage("继续生成。", undefined, undefined, undefined, sourceMessage.id);
      onSynced();
    } catch (caught) {
      setMessageActionError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusyMessageActionId(undefined);
    }
  }, [onSendMessage, onSynced]);

  async function loadMessages(direction: "earlier" | "later") {
    setLoadBusy(direction);
    setMessageActionError("");
    try {
      if (direction === "earlier") await onLoadEarlierMessages();
      else await onLoadLaterMessages();
    } catch (caught) {
      setMessageActionError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoadBusy(undefined);
    }
  }

  return (
    <div
      className="tokenicode-agent-surface flex h-full min-h-0 flex-col bg-[var(--color-bg-chat)] text-[var(--color-text-primary)]"
      data-tokenicode-agent-page
      data-agent-page-active-tab={page.activeTab ?? ""}
    >
      <TokenicodeChatHeader
        sessionTitle={activeSession?.title}
        projectName={projectName}
        activityLabel={activity.label}
        activityPhase={activity.phase}
        activeRunCount={activeRunCount}
        pendingPreviewCount={pendingPreviewCount}
        messageTotal={messagePage?.total}
        onJumpToMessage={onJumpToMessage}
        messageIndex={messageIndex}
      />

      <div ref={scrollParentRef} className="relative min-h-0 flex-1 overflow-y-auto">
        {shouldShowWelcome ? (
          <TokenicodeWelcome projectName={projectName} />
        ) : (
          <div className="mx-auto flex w-full max-w-3xl flex-col px-5 py-6">
            {messagePage?.hasMoreBefore ? (
              <LoadMoreButton
                label="加载更早对话"
                busy={loadBusy === "earlier"}
                onClick={() => void loadMessages("earlier")}
              />
            ) : null}
            <TokenicodeMessageList
              messages={tokenicodeMessages}
              expandedMessageIds={expandedMessageIds}
              busyMessageActionId={busyMessageActionId}
              autoExecute={permissionMode === "full-access"}
              onToggleExpanded={toggleExpanded}
              onResend={(message) => void resendMessage(message)}
              onRegenerate={(message) => void regenerateMessage(message)}
              onContinue={(message) => void continueMessage(message)}
              onDecideActionPreview={onDecideActionPreview}
              onExecuteActionPreview={onExecuteActionPreview}
            />
            {messagePage?.hasMoreAfter ? (
              <LoadMoreButton
                label="加载更新对话"
                busy={loadBusy === "later"}
                onClick={() => void loadMessages("later")}
              />
            ) : null}
            {activeRunCount > 0 && !tokenicodeMessages.some((message) => message.runtimeStatus === "running") ? (
              <div className="mt-3 inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] px-3 py-2 text-[12px] text-[var(--color-text-muted)]">
                <Loader2Icon className="h-3.5 w-3.5 animate-spin text-[var(--color-accent)]" />
                Agent 正在处理…
              </div>
            ) : null}
          </div>
        )}

        {showScrollToBottom ? (
          <button
            type="button"
            className="absolute bottom-4 left-1/2 z-20 inline-flex h-9 -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] px-3 text-[12px] text-[var(--color-text-muted)] shadow-lg backdrop-blur transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
            onClick={() => scrollParentRef.current?.scrollTo({ top: scrollParentRef.current.scrollHeight, behavior: "smooth" })}
          >
            <ArrowDownIcon className="h-3.5 w-3.5" />
            回到底部
          </button>
        ) : null}
      </div>

      <div className="relative shrink-0 bg-[var(--color-bg-chat)]/95 backdrop-blur">
        <ComposerStatus activityPhase={activity.phase} error={statusError} pendingPreviewCount={pendingPreviewCount} autoExecute={permissionMode === "full-access"} />
        <TokenicodeInputBar
          draftScope={draftScope}
          context={context}
          activeRunCount={activeRunCount}
          permissionMode={permissionMode}
          onPermissionModeChange={setPermissionMode}
          onOpenWorkspaceTab={onOpenWorkspaceTab}
          onSendMessage={async (content, attachments, references) => {
            await onSendMessage(content, attachments, references);
            onSynced();
          }}
          onStopGeneration={onStopGeneration}
        />
      </div>
    </div>
  );
}

function TokenicodeChatHeader({
  sessionTitle,
  projectName,
  activityLabel,
  activityPhase,
  activeRunCount,
  pendingPreviewCount,
  messageTotal,
  messageIndex,
  onJumpToMessage,
}: {
  sessionTitle?: string;
  projectName?: string;
  activityLabel: string;
  activityPhase: string;
  activeRunCount: number;
  pendingPreviewCount: number;
  messageTotal?: number;
  messageIndex?: AgentMessageIndex;
  onJumpToMessage: (messageId: string) => Promise<void>;
}) {
  const [indexOpen, setIndexOpen] = useState(false);
  const visibleEntries = messageIndex?.entries.slice(-8).reverse() ?? [];
  return (
    <div className="relative flex h-[58px] shrink-0 items-center justify-between border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-chat)] px-8">
      <div className="flex min-w-0 items-center gap-3">
        <div className="truncate text-[18px] font-medium tracking-[-0.03em] text-[var(--color-text-primary)]">
          {sessionTitle ?? "新任务"}
        </div>
        <div className="hidden min-w-0 items-center gap-3 text-[12px] text-[var(--color-text-tertiary)] sm:flex">
          {projectName ? <span className="truncate max-w-[180px]">{projectName}</span> : null}
          <span className="inline-flex items-center gap-1.5 text-[var(--color-success)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-success)]" />
            Agent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-tertiary)]/40" />
            Codex
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium",
          activityPhase === "error" && "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-300",
          activityPhase === "permission" && "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
          activityPhase !== "error" && activityPhase !== "permission" && "border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] text-[var(--color-text-muted)]",
        )}>
          {activeRunCount > 0 ? <Loader2Icon className="h-3 w-3 animate-spin text-[var(--color-accent)]" /> : <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-success)]" />}
          <span className="max-w-[220px] truncate">{activityLabel}</span>
          {pendingPreviewCount > 0 ? <span className="rounded-full bg-amber-500/15 px-1.5 text-[10px]">{pendingPreviewCount}</span> : null}
        </span>
        {visibleEntries.length ? (
          <div className="relative">
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] px-3 text-[12px] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
              onClick={() => setIndexOpen((open) => !open)}
            >
              <ClockIcon className="h-3 w-3" />
              {messageTotal ?? messageIndex?.total ?? 0}
              <ChevronDownIcon className={cn("h-3 w-3 transition-transform", indexOpen && "rotate-180")} />
            </button>
            {indexOpen ? (
              <div className="absolute right-0 top-full z-30 mt-2 w-[320px] overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-1.5 shadow-[var(--shadow-lg)]">
                {visibleEntries.map((entry) => (
                  <button
                    key={entry.messageId}
                    type="button"
                    className="flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--color-bg-secondary)]"
                    onClick={() => {
                      setIndexOpen(false);
                      void onJumpToMessage(entry.messageId);
                    }}
                  >
                    <span className="truncate text-[12px] font-semibold text-[var(--color-text-primary)]">{entry.title}</span>
                    <span className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-[var(--color-text-muted)]">{entry.preview}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TokenicodeWelcome({ projectName }: { projectName?: string }) {
  return (
    <div className="flex h-full min-h-[360px] items-center justify-center px-6">
      <div className="w-full max-w-2xl text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-accent)] text-[var(--color-text-inverse)] shadow-[var(--shadow-glow)]">
          <SparklesIcon className="h-6 w-6" />
        </div>
        <h2 className="mt-5 text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">用 Agent 修改你的游戏</h2>
        <p className="mx-auto mt-2 max-w-lg text-[14px] leading-6 text-[var(--color-text-muted)]">
          当前项目：{projectName ?? "未选择项目"}。可以直接描述想改的玩法、UI、资源或构建问题；右侧游戏预览会继续保留在同一个桌面布局里。
        </p>
        <div className="mx-auto mt-6 grid max-w-xl gap-2 text-left sm:grid-cols-2">
          {[
            "帮我检查当前预览里最明显的体验问题",
            "读取项目结构，给出下一步最小修改计划",
            "修改玩法脚本后构建，并把日志证据发我",
            "对比最近改动，生成可执行的修复清单",
          ].map((text) => (
            <div key={text} className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-3 text-[13px] text-[var(--color-text-muted)] shadow-sm">
              <MessageSquareIcon className="mb-2 h-4 w-4 text-[var(--color-accent)]" />
              {text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function LoadMoreButton({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={busy}
      className="mx-auto mb-4 inline-flex h-8 items-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] px-3 text-[12px] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
      onClick={onClick}
    >
      {busy ? <Loader2Icon className="h-3.5 w-3.5 animate-spin" /> : <RefreshCwIcon className="h-3.5 w-3.5" />}
      {label}
    </button>
  );
}

function ComposerStatus({
  activityPhase,
  error,
  pendingPreviewCount,
  autoExecute,
}: {
  activityPhase: string;
  error: string;
  pendingPreviewCount: number;
  autoExecute: boolean;
}) {
  if (error) {
    return (
      <div className="pointer-events-none absolute -top-10 left-4 z-20 flex h-7 max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border border-rose-500/25 bg-rose-500/10 px-3 text-[11px] text-rose-700 shadow-sm backdrop-blur-md dark:text-rose-200">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
        <span className="truncate">Needs input · {error}</span>
      </div>
    );
  }
  if (pendingPreviewCount > 0 || activityPhase === "permission") {
    return (
      <div className="pointer-events-none absolute -top-10 left-4 z-20 flex h-7 max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 text-[11px] text-amber-700 shadow-sm backdrop-blur-md dark:text-amber-200">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
        <span className="truncate">{autoExecute ? "Ready" : "Needs input"} · {pendingPreviewCount} 个动作{autoExecute ? "可执行" : "待审批"}</span>
      </div>
    );
  }
  return null;
}
