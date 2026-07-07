import {
  addAgentMessage,
  getAgentMessage,
  listAgentMessages,
  updateAgentMessage
} from "./sessionRepository.js";
import {
  appendUserAgentMessage,
  decideAgentSessionActionPreview,
  executeAgentSessionAction,
  readAgentSession,
  startAgentSession
} from "./sessionStore.js";
import { emitAgentSessionEvent, subscribeAgentSessionEvents, type AgentSessionEvent } from "./sessionEvents.js";
import type {
  AgentMessageAttachmentInput,
  AgentMessageReferenceInput,
  AgentMode,
  AgentPageState
} from "../types.js";

export type AgentRuntimeSessionManagerSpawnInput = {
  sessionId?: string;
  title?: string;
  mode?: AgentMode;
  projectId?: string;
};

export type AgentRuntimeSessionManagerSendInput = {
  runtimeSessionId: string;
  content: string;
  projectId?: string;
  page?: AgentPageState;
  attachments?: AgentMessageAttachmentInput[];
  references?: AgentMessageReferenceInput[];
};

export type AgentRuntimeSessionManagerControlResponse = {
  runtimeSessionId: string;
  requestId: string;
  allow: boolean;
  input?: Record<string, unknown>;
  messageId?: string;
  toolName?: string;
  toolUseId?: string;
};

type RunningRuntimeSession = {
  runtimeSessionId: string;
  abortController: AbortController;
  startedAt: string;
};

const ACTION_PREVIEW_REQUEST_PREFIX = "action-preview:";

export class AgentRuntimeSessionManager {
  private readonly running = new Map<string, RunningRuntimeSession>();

  async spawn(input: AgentRuntimeSessionManagerSpawnInput) {
    if (input.sessionId) {
      const existing = await readAgentSession(input.sessionId);
      if (existing) {
        return {
          runtimeSessionId: existing.session.id,
          session: existing.session,
          detail: existing
        };
      }
    }
    const detail = await startAgentSession({
      title: input.title,
      mode: input.mode,
      projectId: input.projectId
    });
    return {
      runtimeSessionId: detail.session.id,
      session: detail.session,
      detail
    };
  }

  async sendInput(input: AgentRuntimeSessionManagerSendInput) {
    const session = await readAgentSession(input.runtimeSessionId);
    if (!session) return undefined;
    const existing = this.running.get(input.runtimeSessionId);
    if (existing) {
      return {
        runtimeSessionId: input.runtimeSessionId,
        accepted: false,
        reason: "runtime_session_busy" as const,
        detail: session
      };
    }

    const abortController = new AbortController();
    this.running.set(input.runtimeSessionId, {
      runtimeSessionId: input.runtimeSessionId,
      abortController,
      startedAt: new Date().toISOString()
    });
    emitAgentSessionEvent({
      type: "status",
      sessionId: input.runtimeSessionId,
      state: "thinking",
      verb: "AgentRuntimeSessionManager"
    });

    void appendUserAgentMessage({
      sessionId: input.runtimeSessionId,
      content: input.content,
      projectId: input.projectId,
      page: input.page,
      attachments: input.attachments,
      references: input.references,
      signal: abortController.signal
    }).catch((error) => {
      const message = addAgentMessage({
        sessionId: input.runtimeSessionId,
        role: "assistant",
        content: [
          "长期 Agent runtime 运行失败。",
          "",
          error instanceof Error ? error.message : String(error)
        ].join("\n"),
        metadata: {
          runtimeError: true,
          runtimeStatus: "failed",
          runtimeSessionManager: true
        }
      });
      emitAgentSessionEvent({ type: "message_upsert", sessionId: input.runtimeSessionId, message });
    }).finally(() => {
      const current = this.running.get(input.runtimeSessionId);
      if (current?.abortController === abortController) {
        this.running.delete(input.runtimeSessionId);
      }
      emitAgentSessionEvent({ type: "status", sessionId: input.runtimeSessionId, state: "idle" });
    });

    return {
      runtimeSessionId: input.runtimeSessionId,
      accepted: true,
      detail: session
    };
  }

  async respondControlRequest(input: AgentRuntimeSessionManagerControlResponse) {
    const session = await readAgentSession(input.runtimeSessionId);
    if (!session) return undefined;
    const previewId = readActionPreviewId(input.requestId);
    if (previewId) {
      const decided = await decideAgentSessionActionPreview({
        sessionId: input.runtimeSessionId,
        previewId,
        decision: input.allow ? "approved" : "rejected"
      });
      if (!decided) return undefined;
      if (!input.allow) {
        return {
          runtimeSessionId: input.runtimeSessionId,
          handled: true,
          detail: decided
        };
      }
      const executed = await executeAgentSessionAction({
        sessionId: input.runtimeSessionId,
        previewId
      });
      return {
        runtimeSessionId: input.runtimeSessionId,
        handled: true,
        detail: executed ?? decided
      };
    }

    const message = input.messageId
      ? getAgentMessage(input.runtimeSessionId, input.messageId)
      : findMessageByPendingPermission(input.runtimeSessionId, input.requestId);
    if (!message) {
      return {
        runtimeSessionId: input.runtimeSessionId,
        handled: false,
        reason: "control_request_not_found" as const,
        detail: session
      };
    }
    const pendingPermission = readPendingPermission(message.metadata);
    const nextMetadata = markControlRequestResolved(message.metadata, {
      requestId: input.requestId,
      allow: input.allow,
      input: input.input,
      toolName: input.toolName ?? pendingPermission?.toolName,
      toolUseId: input.toolUseId ?? pendingPermission?.toolUseId
    });
    const updated = updateAgentMessage({
      sessionId: input.runtimeSessionId,
      messageId: message.id,
      metadata: nextMetadata
    });
    if (updated) {
      emitAgentSessionEvent({ type: "message_upsert", sessionId: input.runtimeSessionId, message: updated });
    }

    if (input.allow && pendingPermission?.toolName === "AskUserQuestion") {
      await this.sendInput({
        runtimeSessionId: input.runtimeSessionId,
        content: formatAskUserQuestionFollowUp(input.input),
        projectId: session.session.projectId
      });
    }
    if (input.allow && pendingPermission?.toolName === "ExitPlanMode") {
      await this.sendInput({
        runtimeSessionId: input.runtimeSessionId,
        content: "计划已批准，请继续按这个计划执行。不要重复展示同一个计划，直接进入下一步。",
        projectId: session.session.projectId
      });
    }

    return {
      runtimeSessionId: input.runtimeSessionId,
      handled: true,
      detail: await readAgentSession(input.runtimeSessionId)
    };
  }

  async stop(runtimeSessionId: string) {
    const running = this.running.get(runtimeSessionId);
    if (running) {
      running.abortController.abort();
      this.running.delete(runtimeSessionId);
    }
    emitAgentSessionEvent({ type: "status", sessionId: runtimeSessionId, state: "idle" });
    return readAgentSession(runtimeSessionId);
  }

  isRunning(runtimeSessionId: string) {
    return this.running.has(runtimeSessionId);
  }

  subscribeEvents(runtimeSessionId: string, listener: (event: AgentSessionEvent) => void) {
    return subscribeAgentSessionEvents(runtimeSessionId, listener);
  }
}

function readActionPreviewId(requestId: string) {
  if (!requestId.startsWith(ACTION_PREVIEW_REQUEST_PREFIX)) return undefined;
  const id = requestId.slice(ACTION_PREVIEW_REQUEST_PREFIX.length).trim();
  return id || undefined;
}

function findMessageByPendingPermission(sessionId: string, requestId: string) {
  return listAgentMessages(sessionId, 500).find((message) => {
    const pendingPermission = readPendingPermission(message.metadata);
    return pendingPermission?.requestId === requestId;
  });
}

function readPendingPermission(metadata: Record<string, unknown>) {
  const raw = metadata.pendingPermission;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  if (typeof record.requestId !== "string") return undefined;
  if (typeof record.toolName !== "string") return undefined;
  return {
    requestId: record.requestId,
    toolName: record.toolName,
    toolUseId: typeof record.toolUseId === "string" ? record.toolUseId : undefined
  };
}

function markControlRequestResolved(
  metadata: Record<string, unknown>,
  response: {
    requestId: string;
    allow: boolean;
    input?: Record<string, unknown>;
    toolName?: string;
    toolUseId?: string;
  }
) {
  const { pendingPermission: _pendingPermission, ...rest } = metadata;
  const previousResponses = Array.isArray(metadata.controlResponses)
    ? metadata.controlResponses
    : [];
  return {
    ...rest,
    runtimeStatus: "success",
    runtimeStage: response.allow ? "用户已允许" : "用户已拒绝",
    resolvedPermission: {
      requestId: response.requestId,
      toolName: response.toolName,
      toolUseId: response.toolUseId,
      allow: response.allow,
      input: response.input,
      resolvedAt: new Date().toISOString()
    },
    controlResponses: [
      ...previousResponses,
      {
        requestId: response.requestId,
        toolName: response.toolName,
        toolUseId: response.toolUseId,
        allow: response.allow,
        input: response.input,
        resolvedAt: new Date().toISOString()
      }
    ]
  };
}

function formatAskUserQuestionFollowUp(input?: Record<string, unknown>) {
  const answers = input?.answers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
    return "我已回答上一个问题，请继续。";
  }
  return [
    "我对上一个问题的回答如下，请基于这些回答继续：",
    "",
    JSON.stringify(answers, null, 2)
  ].join("\n");
}

export const agentRuntimeSessionManager = new AgentRuntimeSessionManager();
