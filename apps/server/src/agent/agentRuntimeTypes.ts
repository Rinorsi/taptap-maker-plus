export type AgentRuntimeProvider = "openai-compatible" | "anthropic" | "codex-cli";
export type AgentRuntimeApiProtocol = "responses" | "chat-completions";
export type AgentReasoningEffort = "low" | "medium" | "high" | "xhigh";

export type AgentRuntimeSettings = {
  provider: AgentRuntimeProvider;
  apiProtocol: AgentRuntimeApiProtocol;
  baseUrl: string;
  modelId: string;
  reasoningEffort: AgentReasoningEffort;
  apiKeyConfigured: boolean;
};

export type AgentRuntimeSettingsUpdate = {
  provider?: AgentRuntimeProvider;
  apiProtocol?: AgentRuntimeApiProtocol;
  baseUrl?: string;
  modelId?: string;
  reasoningEffort?: AgentReasoningEffort;
  apiKey?: string;
  clearApiKey?: boolean;
};

export type AgentModelListResult = {
  ok: boolean;
  models: string[];
  baseUrl: string;
  checkedAt: string;
  cached?: boolean;
  stale?: boolean;
  cacheUpdatedAt?: string;
  error?: string;
};

export type AgentFirstByteTestResult = {
  ok: boolean;
  firstByteMs?: number;
  status?: number;
  statusText?: string;
  modelId: string;
  baseUrl: string;
  checkedAt: string;
  error?: string;
};

export type CodexRuntimeStatus = {
  cliAvailable: boolean;
  authDetected: boolean;
  command?: string;
  version?: string;
  setupRequired: boolean;
  lastError?: string;
};

export type AgentRuntimeProjectStatus = {
  projectId?: string;
  rootPath?: string;
  agentsMdPath?: string;
  agentsMdDetected: boolean;
};

export type AgentRuntimeStatus = {
  selectedProvider: AgentRuntimeProvider;
  ready: boolean;
  openaiCompatible: {
    configured: boolean;
    apiProtocol: AgentRuntimeApiProtocol;
    baseUrl?: string;
    modelId?: string;
    reasoningEffort: AgentReasoningEffort;
    apiKeyConfigured: boolean;
  };
  codex: CodexRuntimeStatus;
  project: AgentRuntimeProjectStatus;
  checkedAt: string;
};

export type AgentRuntimeReply = {
  content: string;
  metadata: Record<string, unknown>;
};

export type AgentRuntimeEvent =
  | { type: "status"; state: "thinking" | "streaming" | "tool_executing" | "permission_pending" | "idle"; verb?: string }
  | { type: "content_delta"; text?: string; toolInput?: string }
  | { type: "thinking"; text: string }
  | { type: "tool_use_complete"; toolName: string; toolUseId: string; input: unknown; parentToolUseId?: string }
  | { type: "tool_result"; toolUseId: string; content: string; isError?: boolean; parentToolUseId?: string }
  | { type: "permission_request"; requestId: string; toolName: string; toolUseId?: string; input: unknown; description?: string }
  | { type: "metadata"; metadata: Record<string, unknown> };

export type AgentRuntimeEventSink = (event: AgentRuntimeEvent) => void | Promise<void>;
