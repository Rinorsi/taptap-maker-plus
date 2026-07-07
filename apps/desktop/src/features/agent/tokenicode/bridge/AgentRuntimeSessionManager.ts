import {
  respondAgentRuntimeControlRequest,
  sendAgentRuntimeInput,
  spawnAgentRuntimeSession,
  stopAgentRuntimeSession,
  subscribeAgentSessionEvents,
  type AgentMessageAttachmentInput,
  type AgentMessageReferenceInput,
  type AgentMode,
  type AgentPageState,
  type AgentRuntimeControlResponseResult,
  type AgentRuntimeSessionInputResponse,
  type AgentRuntimeSessionSpawnResponse,
  type AgentSessionEvent,
} from "../../api";

const TAURI_AGENT_RUNTIME_EVENT = "taptap:agent-runtime-event";

export type AgentRuntimeSessionSpawnInput = {
  sessionId?: string;
  title?: string;
  mode?: AgentMode;
  projectId?: string;
};

export type AgentRuntimeSessionInput = {
  runtimeSessionId: string;
  content: string;
  projectId?: string;
  page?: AgentPageState;
  attachments?: AgentMessageAttachmentInput[];
  references?: AgentMessageReferenceInput[];
};

export type AgentRuntimeControlResponseInput = {
  runtimeSessionId: string;
  requestId: string;
  allow: boolean;
  messageId?: string;
  toolName?: string;
  toolUseId?: string;
  input?: Record<string, unknown>;
};

type TauriAgentRuntimeEventPayload = {
  runtimeSessionId?: string;
  event?: AgentSessionEvent;
};

export class AgentRuntimeSessionManager {
  async spawn(input: AgentRuntimeSessionSpawnInput): Promise<AgentRuntimeSessionSpawnResponse> {
    const tauri = await tauriAgentRuntimeTransport();
    if (tauri) return tauri.invoke<AgentRuntimeSessionSpawnResponse>("agent_runtime_spawn", { input });
    return spawnAgentRuntimeSession(input);
  }

  async sendInput(input: AgentRuntimeSessionInput): Promise<AgentRuntimeSessionInputResponse> {
    const tauri = await tauriAgentRuntimeTransport();
    if (tauri) {
      return tauri.invoke<AgentRuntimeSessionInputResponse>("agent_runtime_send_input", {
        runtimeSessionId: input.runtimeSessionId,
        input: {
          content: input.content,
          projectId: input.projectId,
          page: input.page,
          attachments: input.attachments,
          references: input.references,
        },
      });
    }
    return sendAgentRuntimeInput(input.runtimeSessionId, {
      content: input.content,
      projectId: input.projectId,
      page: input.page,
      attachments: input.attachments,
      references: input.references,
    });
  }

  async respondControlRequest(input: AgentRuntimeControlResponseInput): Promise<AgentRuntimeControlResponseResult> {
    const tauri = await tauriAgentRuntimeTransport();
    if (tauri) {
      return tauri.invoke<AgentRuntimeControlResponseResult>("agent_runtime_respond_control_request", {
        runtimeSessionId: input.runtimeSessionId,
        input: {
          requestId: input.requestId,
          allow: input.allow,
          messageId: input.messageId,
          toolName: input.toolName,
          toolUseId: input.toolUseId,
          input: input.input,
        },
      });
    }
    return respondAgentRuntimeControlRequest(input.runtimeSessionId, {
      requestId: input.requestId,
      allow: input.allow,
      messageId: input.messageId,
      toolName: input.toolName,
      toolUseId: input.toolUseId,
      input: input.input,
    });
  }

  async stop(runtimeSessionId: string) {
    const tauri = await tauriAgentRuntimeTransport();
    if (tauri) return tauri.invoke<{ runtimeSessionId: string; detail: AgentRuntimeSessionInputResponse["detail"] }>("agent_runtime_stop", { runtimeSessionId });
    return stopAgentRuntimeSession(runtimeSessionId);
  }

  subscribeEvents(runtimeSessionId: string, onEvent: (event: AgentSessionEvent) => void, onError?: (error: Event) => void) {
    void tauriAgentRuntimeTransport().then((tauri) => {
      if (!tauri) return;
      void tauri.invoke<void>("agent_runtime_subscribe_events", { runtimeSessionId }).catch(() => undefined);
    });
    if (isTauriRuntimeAvailable()) {
      let active = true;
      let removeListener: (() => void) | undefined;
      void import("@tauri-apps/api/event")
        .then(({ listen }) => listen<TauriAgentRuntimeEventPayload>(TAURI_AGENT_RUNTIME_EVENT, (payload) => {
          if (!active) return;
          if (payload.payload.runtimeSessionId !== runtimeSessionId) return;
          if (!payload.payload.event) return;
          onEvent(payload.payload.event);
        }))
        .then((unlisten) => {
          removeListener = unlisten;
        })
        .catch((error) => {
          if (onError) onError(new Event(error instanceof Error ? error.message : String(error)));
        });
      return () => {
        active = false;
        if (removeListener) removeListener();
      };
    }
    return subscribeAgentSessionEvents(runtimeSessionId, onEvent, onError);
  }
}

export const agentRuntimeSessionManager = new AgentRuntimeSessionManager();

function isTauriRuntimeAvailable() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function tauriAgentRuntimeTransport() {
  if (!isTauriRuntimeAvailable()) return undefined;
  const { invoke } = await import("@tauri-apps/api/core");
  return { invoke };
}
