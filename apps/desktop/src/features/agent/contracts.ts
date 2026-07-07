import type {
  AssetSummary,
  CreditRecord,
  GenerationRecord,
  ProjectBuildLogsSummary,
  ProjectSummary,
  RuntimeSummary,
  TaskRecord,
  ToolSummary,
  ToolsListSnapshot,
  WorkflowGraphRecord,
  WorkflowRunRecord
} from "../../api";

export type AgentRightPanelTab = "status" | "tools" | "gameLogs" | "logs" | "errors";

export type AgentSelectionReference =
  | { type: "project"; projectId: string }
  | { type: "tool"; toolName: string }
  | { type: "task"; taskId: string }
  | { type: "asset"; relativePath: string };

export type AgentPageState = {
  activeTab?: AgentRightPanelTab;
  selection?: AgentSelectionReference;
  preview?: {
    active: boolean;
    hidden: boolean;
    muted: boolean;
    projectId?: string;
  };
};

export type AgentColor = "red" | "blue" | "green" | "yellow" | "purple" | "orange" | "pink" | "cyan";

export type AgentTeamMember = {
  agentId: string;
  name?: string;
  role: string;
  status: "running" | "idle" | "completed" | "error";
  currentTask?: string;
  color?: AgentColor;
  sessionId?: string;
  backendType?: "codex-cli" | "tmux" | "iterm2" | "in-process";
  cwd?: string;
  joinedAt?: string;
};

export type AgentTeamSummary = {
  name: string;
  description?: string;
  memberCount: number;
  createdAt?: string;
};

export type AgentTeamDetail = {
  name: string;
  description?: string;
  leadAgentId?: string;
  leadSessionId?: string;
  members: AgentTeamMember[];
  createdAt?: string;
};

export type AgentContextSnapshot = {
  generatedAt: string;
  selectedProjectId?: string;
  page: AgentPageState;
  project?: ProjectSummary;
  projects: ProjectSummary[];
  runtime?: RuntimeSummary;
  knowledgeReferences?: AgentKnowledgeReference[];
  tools: ToolSummary[];
  toolsListSnapshot?: Pick<ToolsListSnapshot, "projectId" | "updatedAt">;
  tasks: TaskRecord[];
  generations: GenerationRecord[];
  assets: AssetSummary[];
  workflows: WorkflowGraphRecord[];
  workflowRuns: WorkflowRunRecord[];
  credits: CreditRecord[];
  buildLogs?: ProjectBuildLogsSummary;
  counts: {
    projects: number;
    tools: number;
    tasks: number;
    generations: number;
    assets: number;
    workflows: number;
    workflowRuns: number;
    credits: number;
    buildLogs: number;
  };
};

export type AgentMode = "observe" | "draft" | "execute";

export type AgentMessageRole = "user" | "assistant" | "system";

export type AgentMessageAttachmentKind = "image" | "text" | "file";

export type AgentMessageAttachmentRecord = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: AgentMessageAttachmentKind;
  url: string;
  textPreview?: string;
  textTruncated?: boolean;
  createdAt: string;
};

export type AgentKnowledgeReference = {
  id: string;
  title: string;
  relativePath: string;
  absolutePath: string;
  category: string;
  summary: string;
  referenceOnly: true;
};

export type AgentMessageAttachmentInput = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  path?: string;
};

export type AgentMessageReferencePayload =
  | { kind: "project"; projectId: string; name: string; rootPath: string }
  | { kind: "tool"; toolName: string; category: string; required: string[] }
  | { kind: "asset"; assetId: string; projectId: string; relativePath: string; absolutePath: string; assetType: string }
  | { kind: "task"; taskId: string; projectId: string; toolName: string; status: string }
  | { kind: "build-log"; projectId: string; relativePath: string; name: string }
  | { kind: "runtime-log"; projectId: string; relativePath: string; name: string }
  | { kind: "preview"; projectId?: string; active: boolean; hidden: boolean; muted: boolean }
  | { kind: "knowledge"; docId: string; title: string; relativePath: string; category: string; summary: string; referenceOnly: true };

export type AgentMessageReferenceInput = {
  id: string;
  kind: AgentMessageReferencePayload["kind"];
  label: string;
  detail: string;
  insertText: string;
  payload: AgentMessageReferencePayload;
};

export type CompressedAgentContext = {
  generatedAt: string;
  selectedProjectId?: string;
  project?: {
    id: string;
    name: string;
    rootPath: string;
    runtime?: RuntimeSummary;
  };
  page: AgentPageState;
  counts: AgentContextSnapshot["counts"];
  runtime?: RuntimeSummary;
  recentMessages: Array<{
    role: AgentMessageRole;
    createdAt: string;
    content: string;
  }>;
  historySummaries: Array<{
    id: string;
    startTurnIndex: number;
    endTurnIndex: number;
    title: string;
    summary: string;
    keywords: string[];
  }>;
  tools: Array<{
    name: string;
    category: string;
    required: string[];
    description?: string;
  }>;
  tasks: Array<{
    taskId: string;
    toolName: string;
    status: string;
    startedAt: string;
    finishedAt?: string;
    errorMessage?: string;
  }>;
  assets: Array<{
    relativePath: string;
    assetType: string;
    status: string;
    sizeBytes: number;
  }>;
  logs: {
    runtimeTail: string[];
    watcherOutTail: string[];
    watcherErrTail: string[];
    buildLogFiles: Array<{
      relativePath: string;
      updatedAt: string;
      flags: string[];
    }>;
  };
};

export type AgentSessionRecord = {
  id: string;
  title: string;
  mode: AgentMode;
  projectId?: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
};

export type AgentMessageRecord = {
  id: string;
  sessionId: string;
  role: AgentMessageRole;
  content: string;
  createdAt: string;
  contextSnapshotId?: string;
  metadata: Record<string, unknown>;
};

export type AgentSessionEvent =
  | { type: "connected"; sessionId: string }
  | { type: "message_upsert"; sessionId: string; message: AgentMessageRecord }
  | { type: "message_remove"; sessionId: string; messageId: string }
  | { type: "action_preview_upsert"; sessionId: string; preview: AgentActionPreviewRecord }
  | { type: "status"; sessionId: string; state: "thinking" | "streaming" | "tool_executing" | "permission_pending" | "idle"; verb?: string };

export type AgentMessageCursor = {
  createdAt: string;
  id: string;
};

export type AgentMessagePageDirection = "latest" | "before" | "after" | "around";

export type AgentMessagePage = {
  messages: AgentMessageRecord[];
  total: number;
  window: {
    direction: AgentMessagePageDirection;
    limit: number;
    anchorMessageId?: string;
    turnIndex?: number;
  };
  hasMoreBefore: boolean;
  hasMoreAfter: boolean;
  oldestCursor?: AgentMessageCursor;
  newestCursor?: AgentMessageCursor;
};

export type AgentMessageIndexEntry = {
  messageId: string;
  turnIndex: number;
  role: AgentMessageRole;
  createdAt: string;
  title: string;
  answerPreview: string;
  preview: string;
  bucketKey: string;
  bucketLabel: string;
  sparse: boolean;
};

export type AgentMessageSegmentSummary = {
  id: string;
  startMessageId: string;
  endMessageId: string;
  startTurnIndex: number;
  endTurnIndex: number;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  title: string;
  summary: string;
  preview: string;
  keywords: string[];
  source: string;
};

export type AgentMessageIndex = {
  total: number;
  sparseStep: number;
  entries: AgentMessageIndexEntry[];
  segments: AgentMessageSegmentSummary[];
};

export type AgentContextSnapshotRecord = {
  id: string;
  sessionId: string;
  projectId?: string;
  snapshot: AgentContextSnapshot;
  createdAt: string;
};

export type AgentActionPreviewRecord = {
  id: string;
  sessionId: string;
  projectId?: string;
  status: "pending" | "approved" | "rejected" | "executed" | "canceled";
  actionKind: string;
  toolName?: string;
  title: string;
  summary: string;
  args: Record<string, unknown>;
  affectedPaths: string[];
  riskLevel: "low" | "medium" | "high";
  expectedCostText?: string;
  expectedDurationText?: string;
  createdAt: string;
  decidedAt?: string;
  decision?: "approved" | "rejected";
  decisionReason?: string;
  raw: Record<string, unknown>;
};

export type AgentActionKind =
  | "refresh_tools"
  | "create_diagnostic_bundle"
  | "mcp_package_status"
  | "terminal_snapshot"
  | "browser_probe"
  | "file_list"
  | "file_read"
  | "file_search"
  | "file_create"
  | "file_edit"
  | "file_write"
  | "maker_tool_call"
  | "maker_build";

export type PiAgentRuntimeStatus = {
  connected: boolean;
  integrationMode: "not_connected" | "sdk" | "rpc";
  packageName: "@earendil-works/pi-coding-agent";
  sdkPreferred: boolean;
  rpcFallbackAvailable: boolean;
  lastError?: string;
};

export type AgentControlSurfaceResponse = {
  sessions: AgentSessionRecord[];
  activeSession?: AgentSessionRecord;
  messages: AgentMessageRecord[];
  messagePage?: AgentMessagePage;
  messageIndex?: AgentMessageIndex;
  contextSnapshots: AgentContextSnapshotRecord[];
  actionPreviews: AgentActionPreviewRecord[];
  pi?: PiAgentRuntimeStatus;
};

export type AgentTerminalSnapshotCommandId = "workspace_status" | "node_version" | "npm_version" | "git_status" | "where_node_npm_npx" | "npm_cache_config";

export type AgentTerminalSnapshot = {
  commandId: AgentTerminalSnapshotCommandId;
  label: string;
  cwd: string;
  command: string;
  args: string[];
  displayCommand?: string;
  displayArgs?: string[];
  exitCode?: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  generatedAt: string;
};

export type AgentBrowserProbeResult = {
  requestedUrl: string;
  finalUrl?: string;
  ok: boolean;
  status?: number;
  statusText?: string;
  contentType?: string;
  title?: string;
  error?: string;
  durationMs: number;
  checkedAt: string;
};

export type AgentGitDiffScope = "workspace" | "project";

export type AgentGitDiffSnapshot = {
  scope: AgentGitDiffScope;
  cwd: string;
  generatedAt: string;
  status: string;
  stat: string;
  diff: string;
  truncated: boolean;
  exitCode?: number;
  stderr: string;
  durationMs: number;
};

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
  codex: {
    cliAvailable: boolean;
    authDetected: boolean;
    command?: string;
    version?: string;
    setupRequired: boolean;
    lastError?: string;
  };
  project: {
    projectId?: string;
    rootPath?: string;
    agentsMdPath?: string;
    agentsMdDetected: boolean;
  };
  checkedAt: string;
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
