import { useEffect, useMemo, useRef, useState } from "react";
import {
  archiveAgentSession,
  createAgentSession,
  createAgentActionPreview,
  decideAgentActionPreview,
  executeAgentActionPreview,
  getAgentCompressedContext,
  getAgentContext,
  getAgentMessageIndex,
  getAgentMessages,
  getAgentSession,
  listAgentSessions,
  sendAgentMessage,
  sendAgentRuntimeInput,
  spawnAgentRuntimeSession,
  respondAgentRuntimeControlRequest,
  stopAgentRuntimeSession,
  subscribeAgentSessionEvents,
  updateAgentSession,
  getAgentRuntimeSettings,
  type AgentActionPreviewRecord,
  type AgentActionKind,
  type AgentContextSnapshot,
  type AgentContextSnapshotRecord,
  type AgentMessageAttachmentInput,
  type AgentMessageReferenceInput,
  type AgentMessageIndex,
  type AgentMessagePage,
  type AgentMessageRecord,
  type AgentMode,
  type AgentSessionRecord,
  type CompressedAgentContext,
  type PiAgentRuntimeStatus,
  type AgentRuntimeSettings
} from "../api";
import { getDesktopReadiness, type DesktopReadiness } from "../../../api";
import { buildContextRows } from "../utils";
import type { AgentWorkspaceActions, AgentWorkspaceProps, AgentWorkspaceState, AgentWorkspaceViewModel } from "../types";

export function useAgentWorkspace({ project, page, subscribeToSessionEvents = true }: AgentWorkspaceProps): AgentWorkspaceState & AgentWorkspaceActions & { viewModel: AgentWorkspaceViewModel } {
  const [context, setContext] = useState<AgentContextSnapshot>();
  const [readiness, setReadiness] = useState<DesktopReadiness>();
  const [sessions, setSessions] = useState<AgentSessionRecord[]>([]);
  const [activeSession, setActiveSession] = useState<AgentSessionRecord>();
  const [messages, setMessages] = useState<AgentMessageRecord[]>([]);
  const [messagePage, setMessagePage] = useState<AgentMessagePage>();
  const [messageIndex, setMessageIndex] = useState<AgentMessageIndex>();
  const [contextSnapshots, setContextSnapshots] = useState<AgentContextSnapshotRecord[]>([]);
  const [actionPreviews, setActionPreviews] = useState<AgentActionPreviewRecord[]>([]);
  const [compressedContext, setCompressedContext] = useState<CompressedAgentContext>();
  const [compressedContextSnapshotId, setCompressedContextSnapshotId] = useState<string>();
  const [pi, setPi] = useState<PiAgentRuntimeStatus>();
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [runtimeSettings, setRuntimeSettings] = useState<AgentRuntimeSettings>();
  const activeSendControllerRef = useRef<AbortController | null>(null);
  const runtimeSessionIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    void refreshWorkspace();
  }, [project?.id, page.activeTab, page.selection]);
  useEffect(() => {
    let cancelled = false;
    void getAgentRuntimeSettings()
      .then((settings) => {
        if (!cancelled) setRuntimeSettings(settings);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!subscribeToSessionEvents) return undefined;
    if (!activeSession?.id) return undefined;
    return subscribeAgentSessionEvents(activeSession.id, (event) => {
      if (event.type === "message_upsert") {
        setMessages((current) => mergeMessages(
          current.filter((message) => !shouldDropOptimisticRuntimeMessage(message, event.message)),
          [event.message]
        ));
        setMessagePage((current) => upsertMessagePage(current, event.message));
      }
      if (event.type === "message_remove") {
        setMessages((current) => current.filter((message) => message.id !== event.messageId));
        setMessagePage((current) => removeOptimisticMessagePage(current, event.messageId));
      }
    });
  }, [activeSession?.id, subscribeToSessionEvents]);


  async function refreshWorkspace(sessionId = activeSession?.id) {
    setLoading(true);
    setError("");
    try {
      const [nextContext, nextReadiness, surface] = await Promise.all([
        getAgentContext(project?.id, page),
        getDesktopReadiness().catch(() => undefined),
        listAgentSessions()
      ]);
      setContext(nextContext);
      setReadiness(nextReadiness);
      setPi(surface.pi);
      setSessions(surface.sessions);
      const nextSession = sessionId
        ? surface.sessions.find((item) => item.id === sessionId) ?? surface.activeSession
        : surface.activeSession;
      if (nextSession) {
        await loadSession(nextSession.id, false);
      } else {
        clearSessionDetail();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }

  async function loadSession(sessionId: string, withSpinner = true) {
    const cachedSession = sessions.find((item) => item.id === sessionId);
    if (cachedSession) setActiveSession(cachedSession);
    if (withSpinner) {
      setLoading(true);
      setError("");
    }
    try {
      const detail = await getAgentSession(sessionId);
      setActiveSession(detail.session);
      const page = detail.messagePage ?? await getAgentMessages(sessionId);
      const index = detail.messageIndex ?? await getAgentMessageIndex(sessionId);
      setMessages(page.messages);
      setMessagePage(page);
      setMessageIndex(index);
      setContextSnapshots(detail.contextSnapshots);
      setActionPreviews(detail.actionPreviews);
      setPi(detail.pi);
      const compressed = await getAgentCompressedContext(sessionId);
      setCompressedContext(compressed.compressedContext);
      setCompressedContextSnapshotId(compressed.sourceSnapshotId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (withSpinner) setLoading(false);
    }
  }

  function clearSessionDetail() {
    setActiveSession(undefined);
    setMessages([]);
    setMessagePage(undefined);
    setMessageIndex(undefined);
    setContextSnapshots([]);
    setActionPreviews([]);
    setCompressedContext(undefined);
    setCompressedContextSnapshotId(undefined);
  }

  async function createSession() {
    setLoading(true);
    setError("");
    try {
      const created = await createAgentSession({
        title: project?.name ? `${project.name} Agent 会话` : "新 Agent 会话",
        projectId: project?.id
      });
      setPi(created.pi);
      await refreshWorkspace(created.session.id);
      await loadSession(created.session.id, false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }

  async function changeMode(mode: AgentMode) {
    if (!activeSession) return;
    setError("");
    try {
      const detail = await updateAgentSession(activeSession.id, { mode });
      setActiveSession(detail.session);
      setMessages(detail.messagePage?.messages ?? detail.messages);
      setMessagePage(detail.messagePage);
      setMessageIndex(detail.messageIndex);
      setContextSnapshots(detail.contextSnapshots);
      setActionPreviews(detail.actionPreviews);
      setPi(detail.pi);
      const compressed = await getAgentCompressedContext(activeSession.id);
      setCompressedContext(compressed.compressedContext);
      setCompressedContextSnapshotId(compressed.sourceSnapshotId);
      setSessions((items) => items.map((item) => item.id === detail.session.id ? detail.session : item));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function renameSession(sessionId: string, title: string) {
    const nextTitle = title.trim();
    if (!nextTitle) return;
    setError("");
    setActiveSession((current) => current?.id === sessionId ? { ...current, title: nextTitle, updatedAt: new Date().toISOString() } : current);
    setSessions((items) => items.map((item) => item.id === sessionId ? { ...item, title: nextTitle, updatedAt: new Date().toISOString() } : item));
    try {
      const detail = await updateAgentSession(sessionId, { title: nextTitle });
      setActiveSession((current) => current?.id === detail.session.id ? detail.session : current);
      setSessions((items) => items.map((item) => item.id === detail.session.id ? detail.session : item));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      void refreshWorkspace(activeSession?.id);
    }
  }

  async function archiveSession(sessionId = activeSession?.id) {
    if (!sessionId) return;
    const wasActive = activeSession?.id === sessionId;
    setError("");
    setSessions((items) => items.filter((item) => item.id !== sessionId));
    if (wasActive) clearSessionDetail();
    try {
      const result = await archiveAgentSession(sessionId);
      setSessions(result.sessions);
      setPi(result.pi);
      if (wasActive && result.activeSession) {
        await loadSession(result.activeSession.id, false);
      } else if (wasActive) {
        clearSessionDetail();
      } else {
        setSessions(result.sessions);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      await refreshWorkspace(activeSession?.id);
    }
  }

  async function sendMessage(contentOverride?: string, attachments: AgentMessageAttachmentInput[] = [], references: AgentMessageReferenceInput[] = [], attachmentSourceMessageId?: string, continueSourceMessageId?: string, replaceFromMessageId?: string) {
    const controller = new AbortController();
    activeSendControllerRef.current = controller;
    const content = contentOverride?.trim() || draft.trim();
    if (!content && attachments.length === 0 && !attachmentSourceMessageId && !continueSourceMessageId) return;
    setDraft("");
    setSending(true);
    setError("");
    let targetSessionId = activeSession?.id;
    const optimisticSessionId = targetSessionId ?? createOptimisticSessionId();
    const currentRuntimeSettings = await getAgentRuntimeSettings().catch(() => runtimeSettings);
    if (currentRuntimeSettings) setRuntimeSettings(currentRuntimeSettings);
    const optimisticMessage = createOptimisticUserMessage(optimisticSessionId, content, project?.id, attachments, references, continueSourceMessageId);
    const optimisticAssistantMessage = createOptimisticAssistantRuntimeMessage(optimisticSessionId, {
      projectId: project?.id,
      projectName: project?.name,
      runtimeSettings: currentRuntimeSettings ?? runtimeSettings,
      content: content || "请查看附件。",
      page,
      attachmentCount: attachments.length,
      referenceCount: references.length
    });
    setMessages((current) => mergeMessages(replaceFromMessageId ? truncateMessagesFrom(current, replaceFromMessageId) : current, [optimisticMessage, optimisticAssistantMessage]));
    setMessagePage((current) => {
      const basePage = replaceFromMessageId ? truncateMessagePageFrom(current, replaceFromMessageId) : current;
      return appendOptimisticMessagePage(appendOptimisticMessagePage(basePage, optimisticMessage), optimisticAssistantMessage);
    });
    try {
      if (!targetSessionId) {
        const created = await createAgentSession({
          title: project?.name ? `${project.name} Agent 会话` : "新 Agent 会话",
          projectId: project?.id
        });
        targetSessionId = created.session.id;
        setActiveSession(created.session);
        setSessions((items) => items.some((item) => item.id === created.session.id) ? items : [created.session, ...items]);
      }
      const result = await sendAgentMessage(targetSessionId, { content: content || "请查看附件。", projectId: project?.id, page, attachments, references, attachmentSourceMessageId, continueSourceMessageId, replaceFromMessageId }, { signal: controller.signal });
      if (result.session) setActiveSession(result.session);
      setMessages(result.messagePage?.messages ?? result.messages);
      setMessagePage(result.messagePage);
      setMessageIndex(result.messageIndex);
      setPi(result.pi);
      const detail = await getAgentSession(targetSessionId);
      setContextSnapshots(detail.contextSnapshots);
      setActionPreviews(detail.actionPreviews);
      setMessageIndex(detail.messageIndex ?? result.messageIndex);
      setPi(detail.pi);
      setSessions((items) => {
        const existingIndex = items.findIndex(item => item.id === targetSessionId);
        if (existingIndex >= 0) {
          return items.map((item) => item.id === targetSessionId ? (result.session ?? detail.session ?? item) : item);
        }
        return [result.session ?? detail.session, ...items];
      });
      setContext(await getAgentContext(project?.id, page));
      const compressed = await getAgentCompressedContext(targetSessionId);
      setCompressedContext(compressed.compressedContext);
      setCompressedContextSnapshotId(compressed.sourceSnapshotId);
    } catch (caught) {
      const stopped = isAbortError(caught);
      const statusMessage = stopped
        ? createOptimisticRuntimeCanceledMessage(targetSessionId ?? optimisticSessionId, project?.id)
        : createOptimisticRuntimeErrorMessage(targetSessionId ?? optimisticSessionId, caught, project?.id);
      setMessages((current) => mergeMessages(current.filter((message) => message.id !== optimisticAssistantMessage.id), [statusMessage]));
      setMessagePage((current) => appendOptimisticMessagePage(removeOptimisticMessagePage(current, optimisticAssistantMessage.id), statusMessage));
      if (stopped) {
        setError("");
        const stoppedSessionId = targetSessionId;
        if (stoppedSessionId) window.setTimeout(() => void loadSession(stoppedSessionId, false), 350);
      } else {
        setError(caught instanceof Error ? caught.message : String(caught));
      }
    } finally {
      if (activeSendControllerRef.current === controller) activeSendControllerRef.current = null;
      setSending(false);
    }
  }

  async function spawnRuntimeSession(sessionId = activeSession?.id) {
    setError("");
    const spawned = await spawnAgentRuntimeSession({
      sessionId,
      title: project?.name ? `${project.name} Agent 会话` : "新 Agent 会话",
      projectId: project?.id
    });
    runtimeSessionIdRef.current = spawned.runtimeSessionId;
    applySessionDetail(spawned.detail);
    return spawned.runtimeSessionId;
  }

  async function sendRuntimeInput(content: string, attachments: AgentMessageAttachmentInput[] = [], references: AgentMessageReferenceInput[] = []) {
    const text = content.trim();
    if (!text && attachments.length === 0) return;
    setSending(true);
    setError("");
    try {
      const runtimeSessionId = runtimeSessionIdRef.current ?? await spawnRuntimeSession(activeSession?.id);
      if (!runtimeSessionId) return;
      const result = await sendAgentRuntimeInput(runtimeSessionId, {
        content: text || "请查看附件。",
        projectId: project?.id,
        page,
        attachments,
        references
      });
      runtimeSessionIdRef.current = result.runtimeSessionId;
      applySessionDetail(result.detail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSending(false);
    }
  }

  async function respondRuntimeControlRequest(input: { requestId: string; allow: boolean; messageId?: string; toolName?: string; toolUseId?: string; input?: Record<string, unknown> }) {
    const runtimeSessionId = runtimeSessionIdRef.current ?? activeSession?.id;
    if (!runtimeSessionId) return false;
    setError("");
    try {
      const result = await respondAgentRuntimeControlRequest(runtimeSessionId, input);
      if (result.detail) applySessionDetail(result.detail);
      return result.handled;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      return false;
    }
  }

  async function stopRuntimeSession(runtimeSessionId = runtimeSessionIdRef.current ?? activeSession?.id) {
    if (!runtimeSessionId) return;
    setError("");
    try {
      const result = await stopAgentRuntimeSession(runtimeSessionId);
      applySessionDetail(result.detail);
      if (runtimeSessionIdRef.current === runtimeSessionId) runtimeSessionIdRef.current = undefined;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSending(false);
    }
  }

  async function stopGeneration() {
    activeSendControllerRef.current?.abort();
    await stopRuntimeSession();
    setSending(false);
  }

  async function loadEarlierMessages() {
    if (!activeSession || !messagePage?.hasMoreBefore || !messagePage.oldestCursor) return;
    setError("");
    try {
      const olderPage = await getAgentMessages(activeSession.id, {
        before: messagePage.oldestCursor,
        limit: messagePage.window.limit
      });
      const merged = mergeMessages(olderPage.messages, messages);
      setMessages(merged);
      setMessagePage({
        ...olderPage,
        messages: merged,
        hasMoreAfter: messagePage.hasMoreAfter,
        newestCursor: messagePage.newestCursor
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function loadLaterMessages() {
    if (!activeSession || !messagePage?.hasMoreAfter || !messagePage.newestCursor) return;
    setError("");
    try {
      const laterPage = await getAgentMessages(activeSession.id, {
        after: messagePage.newestCursor,
        limit: messagePage.window.limit
      });
      const merged = mergeMessages(messages, laterPage.messages);
      setMessages(merged);
      setMessagePage({
        ...laterPage,
        messages: merged,
        hasMoreBefore: messagePage.hasMoreBefore,
        oldestCursor: messagePage.oldestCursor
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function jumpToMessage(messageId: string) {
    if (!activeSession) return;
    setLoading(true);
    setError("");
    try {
      const page = await getAgentMessages(activeSession.id, {
        anchorMessageId: messageId,
        limit: 120
      });
      setMessages(page.messages);
      setMessagePage(page);
      if (!messageIndex) setMessageIndex(await getAgentMessageIndex(activeSession.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }

  async function jumpToTurn(turnIndex: number) {
    if (!activeSession) return;
    setLoading(true);
    setError("");
    try {
      const page = await getAgentMessages(activeSession.id, {
        turnIndex,
        limit: 120
      });
      setMessages(page.messages);
      setMessagePage(page);
      if (!messageIndex) setMessageIndex(await getAgentMessageIndex(activeSession.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }

  async function decideActionPreview(previewId: string, decision: "approved" | "rejected") {
    if (!activeSession) return;
    setError("");
    try {
      const detail = await decideAgentActionPreview(activeSession.id, previewId, { decision });
      setActiveSession(detail.session);
      setMessages(detail.messagePage?.messages ?? detail.messages);
      setMessagePage(detail.messagePage);
      setMessageIndex(detail.messageIndex);
      setContextSnapshots(detail.contextSnapshots);
      setActionPreviews(detail.actionPreviews);
      setPi(detail.pi);
      setSessions((items) => items.map((item) => item.id === detail.session.id ? detail.session : item));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function createActionPreview(input: { actionKind: AgentActionKind; projectId?: string; args?: Record<string, unknown> }) {
    if (!activeSession) return;
    setError("");
    try {
      const detail = await createAgentActionPreview(activeSession.id, input);
      applySessionDetail(detail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function executeActionPreview(previewId: string) {
    if (!activeSession) return;
    setError("");
    try {
      const detail = await executeAgentActionPreview(activeSession.id, previewId);
      applySessionDetail(detail);
      setContext(await getAgentContext(project?.id, page));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function applySessionDetail(detail: {
    session: AgentSessionRecord;
    messages: AgentMessageRecord[];
    messagePage?: AgentMessagePage;
    messageIndex?: AgentMessageIndex;
    contextSnapshots: AgentContextSnapshotRecord[];
    actionPreviews: AgentActionPreviewRecord[];
    pi?: PiAgentRuntimeStatus;
  }) {
    setActiveSession(detail.session);
    setMessages(detail.messagePage?.messages ?? detail.messages);
    setMessagePage(detail.messagePage);
    setMessageIndex(detail.messageIndex);
    setContextSnapshots(detail.contextSnapshots);
    setActionPreviews(detail.actionPreviews);
    setPi(detail.pi);
    setSessions((items) => items.map((item) => item.id === detail.session.id ? detail.session : item));
  }

  const viewModel = useMemo<AgentWorkspaceViewModel>(() => {
    const selectedProject = context?.project ?? project;
    return {
      selectedProject,
      runtimeStatus: context?.runtime?.status ?? project?.runtime?.status ?? "idle",
      latestSnapshot: contextSnapshots[0],
      pendingPreviews: actionPreviews.filter((preview) => preview.status === "pending"),
      contextRows: buildContextRows(context)
    };
  }, [actionPreviews, context, contextSnapshots, project]);

  return {
    context,
    readiness,
    sessions,
    activeSession,
    messages,
    messagePage,
    messageIndex,
    contextSnapshots,
    actionPreviews,
    compressedContext,
    compressedContextSnapshotId,
    pi,
    draft,
    loading,
    sending,
    error,
    setDraft,
    refreshWorkspace,
    loadSession,
    loadEarlierMessages,
    loadLaterMessages,
    jumpToMessage,
    jumpToTurn,
    createSession,
    renameSession,
    archiveSession,
    sendMessage,
    spawnRuntimeSession,
    sendRuntimeInput,
    respondRuntimeControlRequest,
    stopRuntimeSession,
    applySessionDetail,
    stopGeneration,
    changeMode,
    decideActionPreview,
    createActionPreview,
    executeActionPreview,
    viewModel
  };
}

function mergeMessages(...groups: AgentMessageRecord[][]) {
  const map = new Map<string, AgentMessageRecord>();
  for (const group of groups) {
    for (const message of group) {
      map.set(message.id, message);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const byDate = a.createdAt.localeCompare(b.createdAt);
    if (byDate !== 0) return byDate;
    return a.id.localeCompare(b.id);
  });
}

function createOptimisticUserMessage(sessionId: string, content: string, projectId?: string, attachments: AgentMessageAttachmentInput[] = [], references: AgentMessageReferenceInput[] = [], continueSourceMessageId?: string): AgentMessageRecord {
  const createdAt = new Date().toISOString();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    id: `optimistic:user:${id}`,
    sessionId,
    role: "user",
    content,
    createdAt,
    metadata: {
      optimistic: true,
      projectId,
      attachments: attachments.map((attachment, index) => ({
        id: `optimistic:attachment:${index}`,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        kind: optimisticAttachmentKind(attachment),
        url: attachment.dataUrl ?? attachment.path ?? `agent-path-attachment:${index}`,
        createdAt
      })),
      references,
      ...(continueSourceMessageId ? { continueSourceMessageId } : {})
    }
  };
}

function optimisticAttachmentKind(attachment: AgentMessageAttachmentInput) {
  if (attachment.mimeType.startsWith("image/")) return "image";
  if (attachment.mimeType.startsWith("text/") || /\.(txt|md|markdown|json|log|csv|xml|yaml|yml|lua|js|ts|tsx|jsx|css|html)$/i.test(attachment.fileName)) return "text";
  return "file";
}


function summarizePageSelection(page: AgentWorkspaceProps["page"]) {
  if (!page.selection) return "";
  if (page.selection.type === "project") return `project:${page.selection.projectId}`;
  if (page.selection.type === "tool") return `tool:${page.selection.toolName}`;
  if (page.selection.type === "task") return `task:${page.selection.taskId}`;
  if (page.selection.type === "asset") return `asset:${page.selection.relativePath}`;
  return "";
}

function summarizeUserRequest(content: string) {
  return content.replace(/\s+/g, " ").trim().slice(0, 120);
}

function createOptimisticAssistantRuntimeMessage(
  sessionId: string,
  input: {
    projectId?: string;
    projectName?: string;
    runtimeSettings?: AgentRuntimeSettings;
    content: string;
    page: AgentWorkspaceProps["page"];
    attachmentCount: number;
    referenceCount: number;
  }
): AgentMessageRecord {
  const createdAt = new Date(Date.now() + 1).toISOString();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    id: `optimistic:assistant:runtime:${id}`,
    sessionId,
    role: "assistant",
    content: "",
    createdAt,
    metadata: {
      optimistic: true,
      runtimeStatus: "running",
      runtimeStage: "Agent 正在思考",
      runtimeProvider: input.runtimeSettings?.provider ?? "codex-cli",
      modelId: input.runtimeSettings?.modelId?.trim() || "gpt-5.5",
      reasoningEffort: input.runtimeSettings?.reasoningEffort ?? "high",
      projectId: input.projectId,
      projectName: input.projectName,
      userRequestSummary: summarizeUserRequest(input.content),
      activeTab: input.page.activeTab,
      selectionSummary: summarizePageSelection(input.page),
      attachmentCount: input.attachmentCount,
      referenceCount: input.referenceCount
    }
  };
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function rawErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function formatRuntimeErrorMessage(error: unknown) {
  const raw = rawErrorMessage(error).trim() || "未知错误";
  if (/fetch failed|failed to fetch|networkerror/i.test(raw)) {
    return [
      "原因：模型服务连接失败（fetch failed）。",
      "",
      "请检查：",
      "1. 设置里的 Base URL 是否是 API 根路径，通常以 /v1 结尾。",
      "2. 当前 API 协议是否匹配服务能力；不支持 Responses 时切到 Chat。",
      "3. API Key、网络、代理或中转站服务是否可用。",
      "",
      `原始错误：${raw}`
    ].join("\n");
  }
  return `原因：${raw}`;
}

function createOptimisticRuntimeCanceledMessage(sessionId: string, projectId?: string): AgentMessageRecord {
  const createdAt = new Date(Date.now() + 2).toISOString();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    id: `optimistic:assistant:canceled:${id}`,
    sessionId,
    role: "assistant",
    content: [
      "已停止生成。",
      "",
      "这次回复被手动中止，前面的用户消息和附件已经保留；你可以编辑后重新发送，或直接重试。"
    ].join("\n"),
    createdAt,
    metadata: {
      optimistic: true,
      runtimeCanceled: true,
      runtimeStatus: "canceled",
      projectId
    }
  };
}

function createOptimisticRuntimeErrorMessage(sessionId: string, error: unknown, projectId?: string): AgentMessageRecord {
  const createdAt = new Date(Date.now() + 2).toISOString();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const errorMessage = formatRuntimeErrorMessage(error);
  return {
    id: `optimistic:assistant:error:${id}`,
    sessionId,
    role: "assistant",
    content: [
      "这次 Agent 运行失败了。",
      "",
      errorMessage
    ].join("\n"),
    createdAt,
    metadata: {
      optimistic: true,
      runtimeError: true,
      errorMessage,
      runtimeStatus: "failed",
      projectId
    }
  };
}

function createOptimisticSessionId() {
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `optimistic:session:${id}`;
}

function appendOptimisticMessagePage(page: AgentMessagePage | undefined, message: AgentMessageRecord): AgentMessagePage | undefined {
  if (!page) return undefined;
  const messages = mergeMessages(page.messages, [message]);
  const newestCursor = { id: message.id, createdAt: message.createdAt };
  return {
    ...page,
    messages,
    total: message.role === "user" && message.content.trim() ? page.total + 1 : page.total,
    hasMoreAfter: false,
    newestCursor
  };
}

function upsertMessagePage(page: AgentMessagePage | undefined, message: AgentMessageRecord): AgentMessagePage | undefined {
  if (!page) return undefined;
  const messages = mergeMessages(
    page.messages.filter((item) => !shouldDropOptimisticRuntimeMessage(item, message)),
    [message]
  );
  const newest = messages[messages.length - 1];
  return {
    ...page,
    messages,
    hasMoreAfter: false,
    newestCursor: newest ? { id: newest.id, createdAt: newest.createdAt } : page.newestCursor
  };
}

function truncateMessagesFrom(messages: AgentMessageRecord[], messageId: string) {
  const index = messages.findIndex((message) => message.id === messageId);
  return index >= 0 ? messages.slice(0, index) : messages;
}

function truncateMessagePageFrom(page: AgentMessagePage | undefined, messageId: string): AgentMessagePage | undefined {
  if (!page) return undefined;
  const index = page.messages.findIndex((message) => message.id === messageId);
  if (index < 0) return page;
  const removedMessages = page.messages.slice(index);
  const messages = page.messages.slice(0, index);
  const newest = messages[messages.length - 1];
  return {
    ...page,
    messages,
    total: Math.max(0, page.total - removedMessages.filter((message) => message.role === "user" && message.content.trim()).length),
    hasMoreAfter: false,
    newestCursor: newest ? { id: newest.id, createdAt: newest.createdAt } : undefined
  };
}

function shouldDropOptimisticRuntimeMessage(message: AgentMessageRecord, incoming: AgentMessageRecord) {
  if (!message.id.startsWith("optimistic:assistant:runtime:")) return false;
  if (incoming.role !== "assistant") return false;
  if (incoming.id.startsWith("optimistic:")) return false;
  return message.sessionId === incoming.sessionId || message.sessionId.startsWith("optimistic:session:");
}

function removeOptimisticMessagePage(page: AgentMessagePage | undefined, messageId: string): AgentMessagePage | undefined {
  if (!page) return undefined;
  const messages = page.messages.filter((message) => message.id !== messageId);
  const newest = messages[messages.length - 1];
  return {
    ...page,
    messages,
    total: Math.max(0, page.total - (page.messages.some((message) => message.id === messageId && message.role === "user" && message.content.trim()) ? 1 : 0)),
    newestCursor: newest ? { id: newest.id, createdAt: newest.createdAt } : undefined
  };
}
