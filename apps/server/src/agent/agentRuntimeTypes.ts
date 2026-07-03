export type AgentRuntimeProvider = "openai-compatible" | "codex-cli";
export type AgentRuntimeApiProtocol = "responses" | "chat-completions";

export type AgentRuntimeSettings = {
  provider: AgentRuntimeProvider;
  apiProtocol: AgentRuntimeApiProtocol;
  baseUrl: string;
  modelId: string;
  apiKeyConfigured: boolean;
};

export type AgentRuntimeSettingsUpdate = {
  provider?: AgentRuntimeProvider;
  apiProtocol?: AgentRuntimeApiProtocol;
  baseUrl?: string;
  modelId?: string;
  apiKey?: string;
  clearApiKey?: boolean;
};

export type AgentModelListResult = {
  ok: boolean;
  models: string[];
  baseUrl: string;
  checkedAt: string;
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
