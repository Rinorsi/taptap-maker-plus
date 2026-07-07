export interface UnifiedCommand {
  name: string;
  description: string;
  source: "builtin" | "global" | "project";
  category: "builtin" | "command" | "skill";
  has_args: boolean;
  path?: string;
  immediate: boolean;
  execution?: "ui" | "cli" | "session";
}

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

export interface FileNode {
  name: string;
  path: string;
  is_dir: boolean;
  children: FileNode[] | null;
}

export interface RecentProject {
  name: string;
  path: string;
  shortPath: string;
  lastUsed: number;
}

export const bridge = {
  respondPermission: async (_sessionId: string, _requestId: string, _allow: boolean, _message?: string, _toolUseId?: string, _updatedInput?: Record<string, unknown>) => undefined,
  sendRawStdin: async (_sessionId: string, _message: string) => undefined,
  readFileBase64: async (path: string) => path,
  openWithDefaultApp: async (_path: string) => undefined,
  addPathGrant: async (_tabId: string, _path: string) => undefined,
};
