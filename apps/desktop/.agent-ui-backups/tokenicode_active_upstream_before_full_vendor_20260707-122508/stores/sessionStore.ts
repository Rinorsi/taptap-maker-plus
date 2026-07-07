export interface SessionListItem {
  id: string;
  path: string;
  project: string;
  projectDir: string;
  modifiedAt: number;
  preview: string;
  cliResumeId: string | null;
}

export interface ContentSearchResult {
  session_id: string;
  snippet: string;
  match_count: number;
  match_role: "user" | "assistant";
}

export interface SessionStateBridge {
  sessions: SessionListItem[];
  isLoading: boolean;
  searchQuery: string;
  selectedSessionId: string | null;
  customPreviews: Record<string, string>;
  runningSessions: Set<string>;
  contentSearchResults: Map<string, ContentSearchResult>;
  isContentSearching: boolean;
  fetchSessions: () => Promise<void>;
  setSearchQuery: (query: string) => void;
  setSelectedSession: (id: string | null) => void;
  setCustomPreview: (sessionId: string, name: string) => void;
  setSessionRunning: (sessionId: string, running: boolean) => void;
  getTabForStdin: (stdinId: string) => string | undefined;
  searchSessionContent: (query: string) => Promise<void>;
  clearContentSearch: () => void;
}

let snapshot: SessionStateBridge = {
  sessions: [],
  isLoading: false,
  searchQuery: "",
  selectedSessionId: null,
  customPreviews: {},
  runningSessions: new Set(),
  contentSearchResults: new Map(),
  isContentSearching: false,
  fetchSessions: async () => undefined,
  setSearchQuery: () => undefined,
  setSelectedSession: () => undefined,
  setCustomPreview: () => undefined,
  setSessionRunning: () => undefined,
  getTabForStdin: () => undefined,
  searchSessionContent: async () => undefined,
  clearContentSearch: () => undefined,
};

export function installSessionStoreBridge(nextSnapshot: SessionStateBridge) {
  snapshot = nextSnapshot;
}

export const useSessionStore = Object.assign(
  function useSessionStore<T>(selector: (state: SessionStateBridge) => T): T {
    return selector(snapshot);
  },
  {
    getState(): SessionStateBridge {
      return snapshot;
    },
  },
);

export function setOrphanDrainCallback(_cb: (stdinId: string, tabId: string) => void) {
  // Runtime stream orphan draining belongs to upstream Claude backend. This adapter
  // keeps the real TOKENICODE store API shape while TapTap Maker uses server SSE.
}
