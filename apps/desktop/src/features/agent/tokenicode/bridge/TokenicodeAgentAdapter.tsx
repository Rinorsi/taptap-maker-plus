import { useCallback, useEffect, useMemo } from "react";
import type {
  AgentMessageAttachmentInput,
  AgentMessageRecord,
  AgentPageState,
  AgentSessionRecord,
} from "../../api";
import type { ProjectSummary } from "../../../../api";
import { useAgentWorkspace } from "../../hooks/useAgentWorkspace";
import {
  registerTokenicodeAgentDeleteHandler,
  registerTokenicodeAgentPermissionHandler,
  registerTokenicodeAgentStopHandler,
  registerTokenicodeAgentSubmitHandler,
  type TokenicodeAgentPermissionPayload,
  type TokenicodeAgentSubmitPayload,
} from "./TokenicodeAgentSubmitBridge";
import type { FileAttachment } from "../upstream/hooks/useFileAttachments";
import { isSessionBusy, useChatStore } from "../upstream/stores/chatStore";
import type { ActivityStatus, ChatMessage, SessionStatus, TabSession } from "../upstream/stores/chatStore";
import { useFileStore } from "../upstream/stores/fileStore";
import { useSessionStore } from "../upstream/stores/sessionStore";
import { useSettingsStore } from "../upstream/stores/settingsStore";
import type { SessionListItem } from "../upstream/lib/tauri-bridge";
import { toTokenicodeChatMessages } from "./TokenicodeAgentMessageAdapter";
import { agentRuntimeSessionManager } from "./AgentRuntimeSessionManager";
import { applyTokenicodeAgentSessionEvent } from "./TokenicodeAgentRuntimeEventSink";

const DRAFT_SESSION_PREFIX = "taptap-agent-draft:";

export function TokenicodeAgentAdapter({
  project,
  page,
}: {
  project?: ProjectSummary;
  page: AgentPageState;
}) {
  const agent = useAgentWorkspace({ project, page, subscribeToSessionEvents: false });
  const selectedSessionId = useSessionStore((state) => state.selectedSessionId);

  const draftSessionId = useMemo(() => {
    const key = project?.id ?? "global";
    return `${DRAFT_SESSION_PREFIX}${key}`;
  }, [project?.id]);

  useEffect(() => {
    const rootPath = agent.viewModel.selectedProject?.rootPath ?? project?.rootPath ?? "";
    useSettingsStore.getState().setSetupCompleted(true);
    useSettingsStore.getState().setWorkingDirectory(rootPath);
    if (rootPath) useFileStore.getState().setRootPath(rootPath);
    const settings = useSettingsStore.getState();
    if (!settings.sidebarOpen) settings.toggleSidebar();
    if (!settings.secondaryPanelOpen) settings.toggleSecondaryPanel();
    if (settings.secondaryPanelTab !== "gamePreview") settings.setSecondaryTab("gamePreview");
  }, [agent.viewModel.selectedProject?.rootPath, project?.rootPath, selectedSessionId]);

  useEffect(() => {
    const upstreamSessions = agent.sessions.map((session) => toSessionListItem(session, agent.context?.projects ?? [], project));
    const knownSessionIds = new Set(upstreamSessions.map((session) => session.id));
    if (agent.activeSession && !knownSessionIds.has(agent.activeSession.id)) {
      upstreamSessions.unshift(toSessionListItem(agent.activeSession, agent.context?.projects ?? [], project));
      knownSessionIds.add(agent.activeSession.id);
    }
    const state = useSessionStore.getState();
    const currentSelected = state.selectedSessionId;
    const selectedTab = currentSelected ? useChatStore.getState().getTab(currentSelected) : undefined;
    const shouldKeepCurrent = shouldPreserveSelectedSession(currentSelected, selectedTab, knownSessionIds);
    const nextSelectedSessionId = shouldKeepCurrent
      ? currentSelected
      : agent.activeSession?.id ?? draftSessionId;
    const localSelectedSession = nextSelectedSessionId && !knownSessionIds.has(nextSelectedSessionId)
      ? toLocalSessionListItem(nextSelectedSessionId, project, selectedTab)
      : undefined;
    const sessions = localSelectedSession
      ? [localSelectedSession, ...upstreamSessions]
      : upstreamSessions;

    useSessionStore.setState({
      sessions,
      isLoading: agent.loading,
      selectedSessionId: nextSelectedSessionId,
    });

    if (nextSelectedSessionId) useChatStore.getState().ensureTab(nextSelectedSessionId);
  }, [agent.activeSession, agent.context?.projects, agent.loading, agent.sessions, draftSessionId, project, selectedSessionId]);

  useEffect(() => {
    if (!selectedSessionId) return;
    if (isDraftSessionId(selectedSessionId)) return;
    if (agent.activeSession?.id === selectedSessionId) return;
    const exists = agent.sessions.some((session) => session.id === selectedSessionId);
    if (!exists) return;
    void agent.loadSession(selectedSessionId, false);
  }, [agent, agent.activeSession?.id, agent.sessions, selectedSessionId]);

  useEffect(() => {
    const sessionId = resolveRuntimeEventSessionId(selectedSessionId, agent.activeSession?.id);
    if (!sessionId) return undefined;
    return agentRuntimeSessionManager.subscribeEvents(sessionId, (event) => {
      applyTokenicodeAgentSessionEvent(sessionId, event);
    });
  }, [agent.activeSession?.id, selectedSessionId]);

  useEffect(() => {
    const targetSessionId = selectedSessionId ?? agent.activeSession?.id ?? draftSessionId;
    if (!targetSessionId) return;

    useChatStore.getState().ensureTab(targetSessionId);
    if (isDraftSessionId(targetSessionId)) return;
    if (agent.activeSession?.id !== targetSessionId) return;

    const existing = useChatStore.getState().getTab(targetSessionId);
    const runtimeBusy = agent.sending || Boolean(
      existing
      && isSessionBusy(existing.sessionStatus)
      && hasRunningRuntimeMessage(agent.messages),
    );
    const chatMessages = filterSnapshotMessagesForRunningRuntime(
      toTokenicodeChatMessages(agent.messages, agent.actionPreviews),
      runtimeBusy,
    );
    const status: SessionStatus = runtimeBusy ? "running" : agent.error ? "error" : agent.messages.length ? "completed" : "idle";
    const activity: ActivityStatus = resolveSnapshotActivity(agent.messages, runtimeBusy, Boolean(agent.error));
    useChatStore.setState((state) => {
      const current = state.tabs.get(targetSessionId) ?? existing;
      if (!current) return {};
      const nextMeta = {
        ...current.sessionMeta,
        sessionId: agent.activeSession?.id,
        cwdSnapshot: agent.viewModel.selectedProject?.rootPath ?? project?.rootPath,
      };
      const shouldClearPartial = isTerminalSessionStatus(status)
        && (current.isStreaming || current.partialText.length > 0 || current.partialThinking.length > 0);
      const nextTab: TabSession = {
        ...current,
        messages: mergePendingOptimisticTurnMessages(chatMessages, current),
        isStreaming: runtimeBusy,
        ...(shouldClearPartial ? { partialText: "", partialThinking: "" } : {}),
        sessionStatus: status,
        activityStatus: activity,
        sessionMeta: nextMeta,
      };
      if (areTokenicodeTabsEquivalent(current, nextTab)) return {};
      const tabs = new Map(state.tabs);
      tabs.set(targetSessionId, nextTab);
      return { tabs, sessionCache: tabs };
    });
    const sessionStore = useSessionStore.getState();
    if (sessionStore.isSessionRunning(targetSessionId) !== runtimeBusy) {
      sessionStore.setSessionRunning(targetSessionId, runtimeBusy);
    }
  }, [agent.activeSession?.id, agent.actionPreviews, agent.error, agent.messages, agent.sending, agent.viewModel.selectedProject?.rootPath, draftSessionId, project?.rootPath, selectedSessionId]);

  const handleSubmit = useCallback(async (payload: TokenicodeAgentSubmitPayload) => {
    const text = payload.text.trim();
    if (!text && payload.files.length === 0) return true;
    useChatStore.getState().setSessionStatus(payload.tabId, "running");
    useChatStore.getState().setActivityStatus(payload.tabId, { phase: "thinking" });
    const spawned = await agentRuntimeSessionManager.spawn({
      sessionId: isDraftSessionId(payload.tabId) ? undefined : payload.tabId,
      title: project?.name ? `${project.name} Agent 会话` : "新 Agent 会话",
      projectId: project?.id,
    });
    const runtimeSessionId = spawned.runtimeSessionId;
    if (runtimeSessionId) {
      promoteDraftTabToRuntimeSession(payload.tabId, runtimeSessionId);
      useChatStore.getState().setSessionMeta(runtimeSessionId, {
        stdinId: runtimeSessionId,
        stdinReady: true,
        sessionId: runtimeSessionId,
      });
    }
    agent.applySessionDetail(spawned.detail);
    const inputResult = await agentRuntimeSessionManager.sendInput({
      runtimeSessionId,
      content: text || payload.rawInput.trim(),
      projectId: project?.id,
      page,
      attachments: payload.files.map(toAgentAttachment),
    });
    if (!inputResult.accepted) {
      agent.applySessionDetail(inputResult.detail);
    }
    return true;
  }, [agent, page, project?.id, project?.name]);

  const handleStop = useCallback(async (tabId: string) => {
    const runtimeSessionId = isDraftSessionId(tabId) ? agent.activeSession?.id : tabId;
    if (runtimeSessionId) {
      const result = await agentRuntimeSessionManager.stop(runtimeSessionId);
      agent.applySessionDetail(result.detail);
    }
    useChatStore.getState().setSessionStatus(tabId, "stopped");
    useChatStore.getState().setActivityStatus(tabId, { phase: "completed" });
    return true;
  }, [agent]);

  const handleDelete = useCallback(async (sessionId: string) => {
    if (isDraftSessionId(sessionId)) return false;
    const exists = agent.sessions.some((session) => session.id === sessionId) || agent.activeSession?.id === sessionId;
    if (!exists) return false;
    await agent.archiveSession(sessionId);
    useChatStore.getState().removeFromCache(sessionId);
    useSessionStore.setState((state) => ({
      sessions: state.sessions.filter((session) => session.id !== sessionId),
      selectedSessionId: state.selectedSessionId === sessionId ? null : state.selectedSessionId,
    }));
    return true;
  }, [agent]);

  const handlePermission = useCallback(async (payload: TokenicodeAgentPermissionPayload) => {
    const previewId = readActionPreviewId(payload.requestId);
    useChatStore.getState().setInteractionState(payload.tabId, payload.messageId, "sending");
    if (previewId) {
      const preview = agent.actionPreviews.find((item) => item.id === previewId && item.status === "pending");
      if (!preview) return false;
    }
    const runtimeSessionId = isDraftSessionId(payload.tabId) ? agent.activeSession?.id : payload.tabId;
    if (!runtimeSessionId) return false;
    const result = await agentRuntimeSessionManager.respondControlRequest({
      runtimeSessionId,
      requestId: payload.requestId,
      allow: payload.allow,
      messageId: payload.messageId,
      toolName: payload.toolName,
      toolUseId: payload.toolUseId,
      input: payload.input,
    });
    if (result.detail) agent.applySessionDetail(result.detail);
    return result.handled;
  }, [agent]);

  useEffect(() => registerTokenicodeAgentSubmitHandler(handleSubmit), [handleSubmit]);
  useEffect(() => registerTokenicodeAgentStopHandler(handleStop), [handleStop]);
  useEffect(() => registerTokenicodeAgentPermissionHandler(handlePermission), [handlePermission]);
  useEffect(() => registerTokenicodeAgentDeleteHandler(handleDelete), [handleDelete]);

  return null;
}

function toSessionListItem(session: AgentSessionRecord, projects: ProjectSummary[], fallbackProject?: ProjectSummary): SessionListItem {
  const project = session.projectId
    ? projects.find((item) => item.id === session.projectId) ?? (fallbackProject?.id === session.projectId ? fallbackProject : undefined)
    : fallbackProject;
  const projectPath = project?.rootPath ?? "";
  return {
    id: session.id,
    path: "",
    project: projectPath,
    projectDir: projectPath,
    modifiedAt: normalizedTimestamp(session.updatedAt),
    preview: session.title,
    cliResumeId: null,
  };
}

function toDraftSessionListItem(id: string, project?: ProjectSummary): SessionListItem {
  const projectPath = project?.rootPath ?? "";
  return {
    id,
    path: "",
    project: projectPath,
    projectDir: projectPath,
    modifiedAt: Date.now(),
    preview: project?.name ? `${project.name} Agent 会话` : "新 Agent 会话",
    cliResumeId: null,
  };
}

function toLocalSessionListItem(id: string, project?: ProjectSummary, tab?: TabSession): SessionListItem {
  if (isDraftSessionId(id)) return toDraftSessionListItem(id, project);
  const projectPath = tab?.sessionMeta.cwdSnapshot ?? project?.rootPath ?? "";
  return {
    id,
    path: "",
    project: projectPath,
    projectDir: projectPath,
    modifiedAt: tab?.lastAccessedAt ?? Date.now(),
    preview: project?.name ? `${project.name} Agent 会话` : "新 Agent 会话",
    cliResumeId: null,
  };
}

function shouldPreserveSelectedSession(
  selectedSessionId: string | null,
  selectedTab: TabSession | undefined,
  knownSessionIds: Set<string>,
) {
  if (!selectedSessionId) return false;
  if (knownSessionIds.has(selectedSessionId)) return true;
  if (isDraftSessionId(selectedSessionId)) return true;
  if (!selectedTab) return false;
  return selectedTab.messages.length > 0
    || selectedTab.isStreaming
    || selectedTab.partialText.length > 0
    || selectedTab.partialThinking.length > 0
    || selectedTab.pendingUserMessages.length > 0
    || selectedTab.inputDraft.trim().length > 0
    || Boolean(selectedTab.sessionMeta.sessionId)
    || selectedTab.sessionStatus !== "idle";
}

function resolveRuntimeEventSessionId(selectedSessionId: string | null, activeSessionId?: string) {
  if (selectedSessionId && !isDraftSessionId(selectedSessionId)) return selectedSessionId;
  return activeSessionId;
}

function isDraftSessionId(value: string | null | undefined) {
  return typeof value === "string" && (value.startsWith(DRAFT_SESSION_PREFIX) || value.startsWith("draft_"));
}

function toAgentAttachment(file: FileAttachment): AgentMessageAttachmentInput {
  const isDataUrl = file.path.startsWith("data:");
  return {
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    path: isDataUrl ? undefined : file.path,
    dataUrl: isDataUrl ? file.path : undefined,
  };
}

function promoteDraftTabToRuntimeSession(draftTabId: string, runtimeSessionId: string) {
  if (!isDraftSessionId(draftTabId) || draftTabId === runtimeSessionId) return;
  useChatStore.setState((state) => {
    const draftTab = state.tabs.get(draftTabId);
    if (!draftTab) return {};
    const existingRuntimeTab = state.tabs.get(runtimeSessionId);
    const runtimeTab: TabSession = {
      ...(existingRuntimeTab ?? draftTab),
      tabId: runtimeSessionId,
      messages: mergePendingOptimisticTurnMessages(existingRuntimeTab?.messages ?? draftTab.messages, draftTab),
      isStreaming: draftTab.isStreaming,
      partialText: draftTab.partialText,
      partialThinking: draftTab.partialThinking,
      sessionStatus: draftTab.sessionStatus,
      activityStatus: draftTab.activityStatus,
      inputDraft: draftTab.inputDraft,
      pendingAttachments: draftTab.pendingAttachments,
      pendingUserMessages: draftTab.pendingUserMessages,
      lastAccessedAt: Date.now(),
      sessionMeta: {
        ...draftTab.sessionMeta,
        ...(existingRuntimeTab?.sessionMeta ?? {}),
        stdinId: runtimeSessionId,
        stdinReady: true,
        sessionId: runtimeSessionId,
      },
    };
    const tabs = new Map(state.tabs);
    tabs.set(runtimeSessionId, runtimeTab);
    return { tabs, sessionCache: tabs };
  });
  useSessionStore.setState({ selectedSessionId: runtimeSessionId });
}

function normalizedTimestamp(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function isTerminalSessionStatus(status: SessionStatus) {
  return status === "completed" || status === "error" || status === "idle" || status === "stopped";
}

function hasRunningRuntimeMessage(messages: AgentMessageRecord[]) {
  return messages.some((message) => message.role === "assistant" && message.metadata.runtimeStatus === "running");
}

function filterSnapshotMessagesForRunningRuntime(messages: ChatMessage[], runtimeBusy: boolean) {
  if (!runtimeBusy) return messages;
  return messages.filter((message) => message.isPartial !== true && message.type !== "thinking");
}

function mergePendingOptimisticTurnMessages(snapshotMessages: ChatMessage[], current: TabSession) {
  const pendingTurnMessageId = current.sessionMeta.pendingTurnMessageId;
  const pendingTurnInput = current.sessionMeta.pendingTurnInput?.trim();
  if (!pendingTurnMessageId || !pendingTurnInput) return snapshotMessages;
  if (snapshotMessages.some((message) => message.id === pendingTurnMessageId)) return snapshotMessages;
  if (snapshotMessages.some((message) => message.role === "user" && message.content.trim() === pendingTurnInput)) return snapshotMessages;
  const optimisticMessage = current.messages.find((message) => message.id === pendingTurnMessageId);
  if (!optimisticMessage) return snapshotMessages;
  return [...snapshotMessages, optimisticMessage].sort((left, right) => left.timestamp - right.timestamp || left.id.localeCompare(right.id));
}

function resolveSnapshotActivity(messages: AgentMessageRecord[], runtimeBusy: boolean, hasError: boolean): ActivityStatus {
  if (hasError) return { phase: "error" };
  if (!runtimeBusy) return { phase: "idle" };
  const runningMessage = [...messages].reverse().find((message) => message.role === "assistant" && message.metadata.runtimeStatus === "running");
  if (isRecord(runningMessage?.metadata.pendingPermission)) return { phase: "awaiting" };
  if (runningMessage?.content.trim()) return { phase: "writing" };
  return { phase: "thinking" };
}

function areTokenicodeTabsEquivalent(left: TabSession, right: TabSession) {
  return left.isStreaming === right.isStreaming
    && left.partialText === right.partialText
    && left.partialThinking === right.partialThinking
    && left.sessionStatus === right.sessionStatus
    && areActivityStatusesEqual(left.activityStatus, right.activityStatus)
    && areSessionMetaEqual(left.sessionMeta, right.sessionMeta)
    && areChatMessagesEqual(left.messages, right.messages);
}

function areActivityStatusesEqual(left: ActivityStatus, right: ActivityStatus) {
  return left.phase === right.phase && left.toolName === right.toolName;
}

function areSessionMetaEqual(left: TabSession["sessionMeta"], right: TabSession["sessionMeta"]) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function areChatMessagesEqual(left: ChatMessage[], right: ChatMessage[]) {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (JSON.stringify(left[index]) !== JSON.stringify(right[index])) return false;
  }
  return true;
}

function readActionPreviewId(requestId: string) {
  const prefix = "action-preview:";
  if (!requestId.startsWith(prefix)) return undefined;
  const id = requestId.slice(prefix.length);
  return id.trim() || undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
