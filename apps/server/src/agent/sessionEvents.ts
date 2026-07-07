import { EventEmitter } from "node:events";
import type { AgentMessageRecord } from "../types.js";

export type AgentSessionEvent =
  | { type: "message_upsert"; sessionId: string; message: AgentMessageRecord }
  | { type: "message_remove"; sessionId: string; messageId: string }
  | { type: "status"; sessionId: string; state: "thinking" | "streaming" | "tool_executing" | "permission_pending" | "idle"; verb?: string };

const emitter = new EventEmitter();
emitter.setMaxListeners(200);

export function emitAgentSessionEvent(event: AgentSessionEvent) {
  emitter.emit(event.sessionId, event);
}

export function subscribeAgentSessionEvents(sessionId: string, listener: (event: AgentSessionEvent) => void) {
  emitter.on(sessionId, listener);
  return () => emitter.off(sessionId, listener);
}
