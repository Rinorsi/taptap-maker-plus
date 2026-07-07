import type { AgentContextSnapshot, AgentMessageRecord } from "../types.js";
import { loadAgentProjectInstruction } from "./agentInstructionLoader.js";
import { getAgentRuntimeSettings } from "./agentRuntimeSettings.js";
import type { AgentRuntimeEventSink, AgentRuntimeReply } from "./agentRuntimeTypes.js";
import { runAnthropicChat } from "./anthropicProvider.js";
import { runCodexCliChat } from "./codexRuntimeBridge.js";
import { runOpenAiCompatibleChat } from "./openaiCompatibleProvider.js";
import type { AgentMessageSegmentSummary } from "./sessionRepository.js";

export async function runAgentRuntime(input: {
  sessionId: string;
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries?: AgentMessageSegmentSummary[];
  projectId?: string;
  signal?: AbortSignal;
  onEvent?: AgentRuntimeEventSink;
}): Promise<AgentRuntimeReply> {
  const fixtureReply = process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY;
  if (fixtureReply !== undefined) {
    return {
      content: fixtureReply,
      metadata: {
        runtime: "fixture",
        sessionId: input.sessionId,
        projectId: input.projectId ?? input.context.project?.id,
        ready: true
      }
    };
  }
  const settings = getAgentRuntimeSettings();
  const instruction = loadAgentProjectInstruction(input.projectId ?? input.context.project?.id);
  const payload = {
    sessionId: input.sessionId,
    context: input.context,
    messages: input.messages,
    conversationSummaries: input.conversationSummaries ?? [],
    instruction,
    signal: input.signal,
    onEvent: input.onEvent
  };
  if (settings.provider === "codex-cli") {
    return runCodexCliChat(payload);
  }
  if (settings.provider === "anthropic") {
    return runAnthropicChat(payload);
  }
  return runOpenAiCompatibleChat(payload);
}
