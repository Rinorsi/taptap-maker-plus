import {
  addAgentMessage,
  archiveAgentSession,
  createAgentSession,
  decideAgentActionPreview,
  getAgentSession,
  ensureAgentConversationSummaries,
  listAgentConversationSummaries,
  listAgentActionPreviews,
  listAgentContextSnapshots,
  listAgentMessageIndex,
  listAgentMessagesPage,
  listAgentMessages,
  listAgentSessions,
  saveAgentContextSnapshot,
  updateAgentSession
} from "./sessionRepository.js";
import { createAgentSessionActionPreview, executeAgentSessionActionPreview, type AgentActionKind } from "./actionExecutor.js";
import { buildAgentContext, type BuildAgentContextInput } from "./contextBuilder.js";
import { compressAgentContext } from "./contextCompressor.js";
import { getAgentRuntimeStatus } from "./agentRuntimeStatus.js";
import { runAgentRuntime } from "./agentRuntimeBridge.js";
import type { AgentMessageRecord, AgentMode, AgentPageState } from "../types.js";


function formatRuntimeFailureMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  const detail = raw.trim() || "未知错误";
  return [
    "这次 Agent 运行失败了。",
    "",
    `原因：${detail}`,
    "",
    "你可以调整模型/思考程度后重试，或打开运行日志查看 Codex 输出。"
  ].join("\n");
}

function runtimeFailureMetadata(error: unknown) {
  return {
    runtimeError: true,
    errorMessage: error instanceof Error ? error.message : String(error),
    errorName: error instanceof Error ? error.name : undefined
  };
}
function toCompatPiStatus(connected: boolean) {
  return {
    connected,
    integrationMode: "rpc" as const,
    packageName: "@openai/codex",
    sdkPreferred: false,
    rpcFallbackAvailable: true
  };
}

export async function getAgentControlSurface() {
  const sessions = listAgentSessions();
  const activeSession = sessions[0];
  const runtime = await getAgentRuntimeStatus(activeSession?.projectId);
  return {
    sessions,
    activeSession,
    messages: activeSession ? listAgentMessages(activeSession.id) : [],
    messagePage: activeSession ? listAgentMessagesPage({ sessionId: activeSession.id }) : undefined,
    messageIndex: activeSession ? listAgentMessageIndex(activeSession.id) : undefined,
    contextSnapshots: activeSession ? listAgentContextSnapshots(activeSession.id) : [],
    actionPreviews: activeSession ? listAgentActionPreviews(activeSession.id) : [],
    runtime,
    pi: toCompatPiStatus(runtime.ready)
  };
}

export async function startAgentSession(input: { title?: string; mode?: AgentMode; projectId?: string }) {
  const session = createAgentSession(input);
  addAgentMessage({
    sessionId: session.id,
    role: "system",
    content: "Agent 控制面已创建。当前阶段为 Phase 6 Stage 1：只读上下文、会话记录和动作预览，不自动执行。",
    metadata: { phase: "phase-6-stage-1" }
  });
  return {
    session,
    messages: listAgentMessages(session.id),
    messagePage: listAgentMessagesPage({ sessionId: session.id }),
    messageIndex: listAgentMessageIndex(session.id),
    contextSnapshots: listAgentContextSnapshots(session.id),
    actionPreviews: listAgentActionPreviews(session.id),
    runtime: await getAgentRuntimeStatus(session.projectId),
    pi: toCompatPiStatus(false)
  };
}

export async function readAgentSession(sessionId: string) {
  const session = getAgentSession(sessionId);
  if (!session) return undefined;
  return {
    session,
    messages: listAgentMessages(session.id),
    messagePage: listAgentMessagesPage({ sessionId: session.id }),
    messageIndex: listAgentMessageIndex(session.id),
    contextSnapshots: listAgentContextSnapshots(session.id),
    actionPreviews: listAgentActionPreviews(session.id),
    runtime: await getAgentRuntimeStatus(session.projectId),
    pi: toCompatPiStatus(false)
  };
}

export function readCompressedAgentContext(sessionId: string) {
  const session = getAgentSession(sessionId);
  if (!session) return undefined;
  const snapshots = listAgentContextSnapshots(session.id);
  const context = snapshots[0]?.snapshot ?? buildAgentContext({ projectId: session.projectId });
  const messages = listAgentMessages(session.id);
  const summaries = ensureAgentConversationSummaries(session.id);
  return {
    compressedContext: compressAgentContext(context, messages, summaries),
    sourceSnapshotId: snapshots[0]?.id
  };
}

export async function reviseAgentSession(input: { id: string; title?: string; mode?: AgentMode; projectId?: string | null }) {
  const session = updateAgentSession(input);
  if (!session) return undefined;
  return readAgentSession(session.id);
}

export function removeAgentSession(sessionId: string) {
  return archiveAgentSession(sessionId);
}

export async function decideAgentSessionActionPreview(input: {
  sessionId: string;
  previewId: string;
  decision: "approved" | "rejected";
  reason?: string;
}) {
  const preview = decideAgentActionPreview({
    id: input.previewId,
    decision: input.decision,
    reason: input.reason
  });
  if (!preview || preview.sessionId !== input.sessionId) return undefined;
  addAgentMessage({
    sessionId: input.sessionId,
    role: "system",
    content: input.decision === "approved"
      ? `动作预览已审批：${preview.title}。当前阶段只记录审批结果，不自动执行。`
      : `动作预览已拒绝：${preview.title}。`,
    metadata: {
      actionPreviewId: preview.id,
      decision: input.decision,
      reason: input.reason
    }
  });
  return readAgentSession(input.sessionId);
}

export async function createAgentSessionAction(input: {
  sessionId: string;
  actionKind: AgentActionKind;
  projectId?: string;
  args?: Record<string, unknown>;
}) {
  const session = getAgentSession(input.sessionId);
  if (!session) return undefined;
  const preview = createAgentSessionActionPreview({
    sessionId: session.id,
    projectId: input.projectId ?? session.projectId,
    actionKind: input.actionKind,
    args: input.args
  });
  addAgentMessage({
    sessionId: session.id,
    role: "system",
    content: `已创建动作预览：${preview.title}。请先审批，审批后再手动执行。`,
    metadata: {
      actionPreviewId: preview.id,
      actionKind: preview.actionKind,
      requiresApprovalBeforeExecution: true
    }
  });
  return readAgentSession(session.id);
}

export async function executeAgentSessionAction(input: {
  sessionId: string;
  previewId: string;
}) {
  const result = await executeAgentSessionActionPreview(input);
  if (!result) return undefined;
  addAgentMessage({
    sessionId: input.sessionId,
    role: "system",
    content: `动作已执行：${result.preview.title}\n\n${result.outputText}`,
    metadata: {
      actionPreviewId: result.preview.id,
      actionKind: result.preview.actionKind,
      executed: true,
      result: result.data
    }
  });
  return readAgentSession(input.sessionId);
}

export async function appendUserAgentMessage(input: {
  sessionId: string;
  content: string;
  projectId?: string;
  page?: AgentPageState;
  contextInput?: BuildAgentContextInput;
}): Promise<{ userMessage: AgentMessageRecord; assistantMessage: AgentMessageRecord; contextSnapshotId: string } | undefined> {
  const session = getAgentSession(input.sessionId);
  if (!session) return undefined;

  const snapshot = buildAgentContext({
    projectId: input.contextInput?.projectId ?? input.projectId ?? session.projectId,
    page: input.contextInput?.page ?? input.page ?? {}
  });
  const contextRecord = saveAgentContextSnapshot({
    sessionId: session.id,
    projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
    snapshot
  });
  const userMessage = addAgentMessage({
    sessionId: session.id,
    role: "user",
    content: input.content,
    contextSnapshotId: contextRecord.id,
    metadata: {
      mode: session.mode,
      projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
      counts: snapshot.counts
    }
  });
  const runtimeMessages = listAgentMessages(session.id);
  const conversationSummaries = ensureAgentConversationSummaries(session.id);
  try {
    const runtimeReply = await runAgentRuntime({
      context: snapshot,
      messages: runtimeMessages,
      conversationSummaries,
      projectId: snapshot.project?.id ?? input.projectId ?? session.projectId
    });
    const assistantMessage = addAgentMessage({
      sessionId: session.id,
      role: "assistant",
      content: runtimeReply.content.trim() || "Agent 没有返回可显示内容。",
      contextSnapshotId: contextRecord.id,
      metadata: {
        ...runtimeReply.metadata,
        conversationSummaryCount: listAgentConversationSummaries(session.id).length,
        requiresApprovalBeforeExecution: session.mode !== "execute"
      }
    });
    return { userMessage, assistantMessage, contextSnapshotId: contextRecord.id };
  } catch (error) {
    const assistantMessage = addAgentMessage({
      sessionId: session.id,
      role: "assistant",
      content: formatRuntimeFailureMessage(error),
      contextSnapshotId: contextRecord.id,
      metadata: {
        ...runtimeFailureMetadata(error),
        conversationSummaryCount: listAgentConversationSummaries(session.id).length,
        requiresApprovalBeforeExecution: session.mode !== "execute"
      }
    });
    return { userMessage, assistantMessage, contextSnapshotId: contextRecord.id };
  }
}


