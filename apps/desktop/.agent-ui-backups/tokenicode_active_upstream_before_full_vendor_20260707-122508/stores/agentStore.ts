export type AgentPhase = "spawning" | "thinking" | "writing" | "tool" | "completed" | "error";

export interface AgentNode {
  id: string;
  parentId: string | null;
  description: string;
  phase: AgentPhase;
  currentTool?: string;
  startTime: number;
  endTime?: number;
  isMain: boolean;
}

interface AgentState {
  agents: Map<string, AgentNode>;
  saveToCache: (tabId: string) => void;
  restoreFromCache: (tabId: string) => boolean;
  clearCacheForTab: (tabId: string) => void;
  clearAgents: () => void;
}

const snapshot: AgentState = {
  agents: new Map(),
  saveToCache: () => undefined,
  restoreFromCache: () => false,
  clearCacheForTab: () => undefined,
  clearAgents: () => undefined,
};

export const useAgentStore = Object.assign(
  function useAgentStore<T>(selector: (state: AgentState) => T): T {
    return selector(snapshot);
  },
  {
    getState(): AgentState {
      return snapshot;
    },
  },
);

export function resolveAgentId(parentToolUseId: string | null | undefined, agents: Map<string, AgentNode>): string {
  if (!parentToolUseId) return "main";
  if (agents.has(parentToolUseId)) return parentToolUseId;
  return "main";
}

export function getAgentDepth(agentId: string, agents: Map<string, AgentNode>): number {
  let depth = 0;
  let current = agents.get(agentId);
  while (current && !current.isMain && current.parentId) {
    depth++;
    current = agents.get(current.parentId);
    if (depth > 10) break;
  }
  return depth;
}
