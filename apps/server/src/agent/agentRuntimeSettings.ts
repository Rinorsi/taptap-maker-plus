import { config } from "../lib/config.js";
import { deleteAppSetting, getAppSetting, setAppSetting } from "../lib/db.js";
import type { AgentReasoningEffort, AgentRuntimeApiProtocol, AgentRuntimeProvider, AgentRuntimeSettings, AgentRuntimeSettingsUpdate } from "./agentRuntimeTypes.js";
import { normalizeOpenAiCompatibleBaseUrl } from "./agentRuntimeUrl.js";

const SETTING_PROVIDER = "taptap.agent.provider";
const SETTING_API_PROTOCOL = "taptap.agent.model.apiProtocol";
const SETTING_BASE_URL = "taptap.agent.model.baseUrl";
const SETTING_MODEL_ID = "taptap.agent.model.modelId";
const SETTING_REASONING_EFFORT = "taptap.agent.model.reasoningEffort";
const SETTING_API_KEY = "taptap.agent.model.apiKey";

const DEFAULT_PROVIDER: AgentRuntimeProvider = "openai-compatible";
const DEFAULT_API_PROTOCOL: AgentRuntimeApiProtocol = "responses";
const DEFAULT_REASONING_EFFORT: AgentReasoningEffort = "high";

function normalizeProvider(value?: string): AgentRuntimeProvider {
  if (value === "anthropic") return "anthropic";
  return value === "codex-cli" ? "codex-cli" : "openai-compatible";
}

function normalizeApiProtocol(value?: string): AgentRuntimeApiProtocol {
  return value === "chat-completions" ? "chat-completions" : "responses";
}

function normalizeReasoningEffort(value?: string): AgentReasoningEffort {
  if (value === "low" || value === "medium" || value === "high" || value === "xhigh") return value;
  return DEFAULT_REASONING_EFFORT;
}

function readBaseUrl() {
  return getAppSetting(SETTING_BASE_URL) ?? config.agentModelUrl ?? "";
}

function readModelId() {
  return getAppSetting(SETTING_MODEL_ID) ?? config.agentModelId ?? "";
}

function readReasoningEffort() {
  return normalizeReasoningEffort(getAppSetting(SETTING_REASONING_EFFORT) ?? config.agentReasoningEffort);
}

export function getAgentRuntimeApiKey() {
  return getAppSetting(SETTING_API_KEY) ?? config.agentModelApiKey ?? "";
}

export function getAgentRuntimeSettings(): AgentRuntimeSettings {
  const apiKey = getAgentRuntimeApiKey();
  return {
    provider: normalizeProvider(getAppSetting(SETTING_PROVIDER) ?? DEFAULT_PROVIDER),
    apiProtocol: normalizeApiProtocol(getAppSetting(SETTING_API_PROTOCOL) ?? DEFAULT_API_PROTOCOL),
    baseUrl: readBaseUrl(),
    modelId: readModelId(),
    reasoningEffort: readReasoningEffort(),
    apiKeyConfigured: Boolean(apiKey)
  };
}

export function saveAgentRuntimeSettings(input: AgentRuntimeSettingsUpdate): AgentRuntimeSettings {
  const nextProvider = input.provider ? normalizeProvider(input.provider) : normalizeProvider(getAppSetting(SETTING_PROVIDER) ?? DEFAULT_PROVIDER);
  if (input.provider) setAppSetting(SETTING_PROVIDER, nextProvider);
  if (input.apiProtocol) setAppSetting(SETTING_API_PROTOCOL, normalizeApiProtocol(input.apiProtocol));
  if (input.baseUrl !== undefined) {
    const trimmedBaseUrl = input.baseUrl.trim();
    setAppSetting(SETTING_BASE_URL, nextProvider === "openai-compatible" ? normalizeOpenAiCompatibleBaseUrl(trimmedBaseUrl) : trimmedBaseUrl);
  }
  if (input.modelId !== undefined) setAppSetting(SETTING_MODEL_ID, input.modelId.trim());
  if (input.reasoningEffort !== undefined) setAppSetting(SETTING_REASONING_EFFORT, normalizeReasoningEffort(input.reasoningEffort));
  if (input.clearApiKey) deleteAppSetting(SETTING_API_KEY);
  if (input.apiKey !== undefined && input.apiKey.trim()) setAppSetting(SETTING_API_KEY, input.apiKey.trim());
  return getAgentRuntimeSettings();
}

export function getOpenAiCompatibleConfig() {
  return {
    apiProtocol: normalizeApiProtocol(getAppSetting(SETTING_API_PROTOCOL) ?? DEFAULT_API_PROTOCOL),
    baseUrl: readBaseUrl().trim(),
    modelId: readModelId().trim(),
    reasoningEffort: readReasoningEffort(),
    apiKey: getAgentRuntimeApiKey().trim()
  };
}

export function getMissingOpenAiCompatibleFields() {
  const modelConfig = getOpenAiCompatibleConfig();
  const missing: string[] = [];
  if (!modelConfig.baseUrl) missing.push("TAPTAP_AGENT_MODEL_URL 或设置页 API Base URL");
  if (!modelConfig.modelId) missing.push("TAPTAP_AGENT_MODEL_ID 或设置页模型 ID");
  if (!modelConfig.apiKey) missing.push("TAPTAP_AGENT_MODEL_API_KEY 或设置页 API Key");
  return missing;
}
