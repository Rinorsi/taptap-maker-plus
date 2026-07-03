import { loadAgentProjectInstruction } from "./agentInstructionLoader.js";
import { getAgentRuntimeSettings, getMissingOpenAiCompatibleFields } from "./agentRuntimeSettings.js";
import { getCodexRuntimeStatus } from "./codexRuntimeBridge.js";
import type { AgentRuntimeStatus } from "./agentRuntimeTypes.js";

export async function getAgentRuntimeStatus(projectId?: string): Promise<AgentRuntimeStatus> {
  const settings = getAgentRuntimeSettings();
  const instruction = loadAgentProjectInstruction(projectId);
  const codex = await getCodexRuntimeStatus();
  const missing = getMissingOpenAiCompatibleFields();
  const openaiConfigured = missing.length === 0;
  const ready = settings.provider === "openai-compatible" ? openaiConfigured : codex.cliAvailable && codex.authDetected;
  return {
    selectedProvider: settings.provider,
    ready,
    openaiCompatible: {
      configured: openaiConfigured,
      apiProtocol: settings.apiProtocol,
      baseUrl: settings.baseUrl || undefined,
      modelId: settings.modelId || undefined,
      reasoningEffort: settings.reasoningEffort,
      apiKeyConfigured: settings.apiKeyConfigured
    },
    codex,
    project: {
      projectId: instruction.project?.id,
      rootPath: instruction.rootPath,
      agentsMdPath: instruction.agentsMdPath,
      agentsMdDetected: instruction.agentsMdDetected
    },
    checkedAt: new Date().toISOString()
  };
}
