import readline from "node:readline";
import { agentRuntimeSessionManager } from "./agentRuntimeSessionManager.js";
import type { AgentSessionEvent } from "./sessionEvents.js";

const IPC_PREFIX = "TAPTAP_AGENT_RUNTIME_IPC ";

type AgentRuntimeIpcRequest = {
  type?: unknown;
  id?: unknown;
  method?: unknown;
  input?: unknown;
  runtimeSessionId?: unknown;
};

const runtimeEventSubscriptions = new Map<string, () => void>();

export function startAgentRuntimeIpc() {
  if (process.env.TAPTAP_AGENT_RUNTIME_IPC !== "1") return;

  const lines = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity
  });

  lines.on("line", (line) => {
    void handleAgentRuntimeIpcLine(line);
  });
}

async function handleAgentRuntimeIpcLine(line: string) {
  let request: AgentRuntimeIpcRequest;
  try {
    request = JSON.parse(line) as AgentRuntimeIpcRequest;
  } catch (error) {
    writeAgentRuntimeIpcMessage({
      type: "agent_runtime_response",
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
    return;
  }

  if (request.type !== "agent_runtime_request") return;
  if (typeof request.id !== "string") {
    writeAgentRuntimeIpcMessage({
      type: "agent_runtime_response",
      ok: false,
      error: "Agent runtime IPC request id must be a string"
    });
    return;
  }
  if (typeof request.method !== "string") {
    writeAgentRuntimeIpcMessage({
      type: "agent_runtime_response",
      id: request.id,
      ok: false,
      error: "Agent runtime IPC request method must be a string"
    });
    return;
  }

  try {
    const result = await dispatchAgentRuntimeIpcRequest(request);
    writeAgentRuntimeIpcMessage({
      type: "agent_runtime_response",
      id: request.id,
      ok: true,
      result
    });
  } catch (error) {
    writeAgentRuntimeIpcMessage({
      type: "agent_runtime_response",
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

async function dispatchAgentRuntimeIpcRequest(request: AgentRuntimeIpcRequest) {
  if (request.method === "spawn") {
    return agentRuntimeSessionManager.spawn(asRecord(request.input));
  }

  if (request.method === "sendInput") {
    const runtimeSessionId = requireRuntimeSessionId(request.runtimeSessionId);
    const input = asRecord(request.input);
    return agentRuntimeSessionManager.sendInput({
      runtimeSessionId,
      content: requireString(input.content, "Agent runtime IPC sendInput.content must be a string"),
      projectId: optionalString(input.projectId),
      page: asOptionalObject(input.page) as never,
      attachments: Array.isArray(input.attachments) ? input.attachments as never : undefined,
      references: Array.isArray(input.references) ? input.references as never : undefined
    });
  }

  if (request.method === "respondControlRequest") {
    const runtimeSessionId = requireRuntimeSessionId(request.runtimeSessionId);
    const input = asRecord(request.input);
    return agentRuntimeSessionManager.respondControlRequest({
      runtimeSessionId,
      requestId: requireString(input.requestId, "Agent runtime IPC respondControlRequest.requestId must be a string"),
      allow: requireBoolean(input.allow, "Agent runtime IPC respondControlRequest.allow must be a boolean"),
      input: asOptionalObject(input.input),
      messageId: optionalString(input.messageId),
      toolName: optionalString(input.toolName),
      toolUseId: optionalString(input.toolUseId)
    });
  }

  if (request.method === "stop") {
    const runtimeSessionId = requireRuntimeSessionId(request.runtimeSessionId);
    const detail = await agentRuntimeSessionManager.stop(runtimeSessionId);
    return { runtimeSessionId, detail };
  }

  if (request.method === "subscribeEvents") {
    const runtimeSessionId = requireRuntimeSessionId(request.runtimeSessionId);
    if (!runtimeEventSubscriptions.has(runtimeSessionId)) {
      const unsubscribe = agentRuntimeSessionManager.subscribeEvents(
        runtimeSessionId,
        (event) => writeAgentRuntimeIpcEvent(runtimeSessionId, event)
      );
      runtimeEventSubscriptions.set(runtimeSessionId, unsubscribe);
    }
    return { runtimeSessionId, subscribed: true };
  }

  throw new Error(`Unsupported Agent runtime IPC method: ${request.method}`);
}

function writeAgentRuntimeIpcEvent(runtimeSessionId: string, event: AgentSessionEvent) {
  writeAgentRuntimeIpcMessage({
    type: "agent_runtime_event",
    runtimeSessionId,
    event
  });
}

function writeAgentRuntimeIpcMessage(message: Record<string, unknown>) {
  process.stdout.write(`${IPC_PREFIX}${JSON.stringify(message)}\n`);
}

function requireRuntimeSessionId(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Agent runtime IPC runtimeSessionId must be a non-empty string");
  }
  return value;
}

function requireString(value: unknown, message: string) {
  if (typeof value !== "string") throw new Error(message);
  return value;
}

function requireBoolean(value: unknown, message: string) {
  if (typeof value !== "boolean") throw new Error(message);
  return value;
}

function optionalString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asOptionalObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}
