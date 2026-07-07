export type ProjectSummary = {
  id: string;
  name: string;
  rootPath: string;
  makerProjectId: string;
  configPath: string;
  configExists?: boolean;
  toolCount?: number;
  createdAt?: string;
  updatedAt?: string;
  lastScannedAt?: string;
  runtime?: RuntimeSummary;
  selected?: boolean;
  iconUrl?: string;
};

export type RuntimeStatus = "idle" | "starting" | "ready" | "disconnected" | "error";

export type RuntimeSummary = {
  projectId: string;
  status: RuntimeStatus;
  processId?: number;
  toolCount: number;
  startedAt?: string;
  cwd?: string;
  toolsListUpdatedAt?: string;
  lastError?: string;
};

export type ToolSummary = {
  name: string;
  description?: string;
  category: "status" | "build" | "image" | "video" | "music" | "model3d" | "other";
  required: string[];
  inputSchema: Record<string, unknown>;
};

export type AssetSummary = {
  id: string;
  projectId: string;
  absolutePath: string;
  relativePath: string;
  fileName: string;
  extension: string;
  assetType: "image" | "video" | "audio" | "model3d" | "other";
  sizeBytes: number;
  mtimeMs: number;
  status: "available" | "missing";
  updatedAt: string;
  provenance?: AssetProvenanceSummary[];
};

export type AssetDirectoryNode = {
  name: string;
  path: string;
  parentPath: string;
  depth: number;
  assetCount: number;
  totalAssetCount: number;
  children: AssetDirectoryNode[];
};

export type AssetReferenceSourceType = "resources_json" | "lua_script" | "flow_json";

export type AssetReferenceEvidence = {
  sourceType: AssetReferenceSourceType;
  sourcePath: string;
  line: number;
  column: number;
  lineText: string;
};

export type AssetReferenceScanResult = {
  relativePath: string;
  referenceCount: number;
  references: AssetReferenceEvidence[];
};

export type AssetReferenceUpdateFileSummary = {
  sourceType: AssetReferenceSourceType;
  sourcePath: string;
  replacements: number;
  backupPath?: string;
};

export type AssetReferenceUpdateSkippedSummary = {
  oldPath: string;
  newPath: string;
  reason: string;
};

export type AssetReferenceUpdateSummary = {
  requested: { oldPath: string; newPath: string }[];
  updatedFiles: AssetReferenceUpdateFileSummary[];
  skipped: AssetReferenceUpdateSkippedSummary[];
  totalReplacements: number;
};

export type ModelPackageGovernanceState = "in_use" | "adopted" | "packaged_unused" | "draft" | "source_orphan" | "runtime_orphan" | "discarded" | "broken";

export type ModelPackageIssue = {
  severity: "error" | "warning" | "info";
  message: string;
};

export type ModelPackageSourceState = "linked" | "missing" | "draft" | "orphan" | "discarded";

export type ModelPackageAction = "preview" | "adopt" | "discard" | "restore" | "organize" | "bind_mdl" | "add_to_resource" | "remove_from_resource" | "copy_lua" | "delete_package";

export type ModelPackageFile = {
  role: "source_glb" | "source_gbm" | "source_meta" | "preview" | "preview_meta" | "multiview" | "multiview_meta" | "runtime_mdl" | "runtime_meta" | "material" | "material_meta" | "texture" | "texture_meta" | "prefab" | "prefab_meta" | "manifest" | "other";
  relativePath: string;
  exists: boolean;
};

export type ModelPackageFileType = {
  type: "GLB" | "GBM" | "MDL" | "MAT" | "TEX" | "PREVIEW" | "MULTIVIEW" | "PREFAB" | "META" | "MANIFEST" | "RES" | "LUA" | "FLOW";
  count: number;
};

export type ModelPackageSummary = {
  id: string;
  projectId: string;
  displayName: string;
  category: string;
  purpose: string;
  sourceGlb?: string;
  previewImage?: string;
  multiviewImages: string[];
  runtimeMdl?: string;
  materialXmls: string[];
  textureFiles: string[];
  prefabFiles: string[];
  resourceEntries: string[];
  fileTypes: ModelPackageFileType[];
  missingParts: string[];
  sourceState: ModelPackageSourceState;
  sourceNotes: string[];
  inResourceTable: boolean;
  isOrganized: boolean;
  canPreview: boolean;
  canRun: boolean;
  sourceTaskId?: string;

  // New fields for governance
  isDiscarded: boolean;
  referencedByScripts: string[];
  referencedByFlows: string[];
  referencedByResources: string[];
  isReferenced: boolean;
  governanceState: ModelPackageGovernanceState;
  issues: ModelPackageIssue[];
  suggestedActions: ModelPackageAction[];
  files: ModelPackageFile[];

  createdAt: string;
  updatedAt: string;
};

export type AssetProvenanceSourceType = "task" | "generation" | "workflow_run";

export type AssetProvenanceSummary = {
  id: string;
  projectId: string;
  assetId: string;
  assetRelativePath: string;
  sourceType: AssetProvenanceSourceType;
  sourceId: string;
  toolName?: string;
  workflowRunId?: string;
  workflowNodeId?: string;
  inputSummary?: string;
  prompt?: string;
  matchedBy: "relative_path" | "absolute_path";
  sourceCreatedAt?: string;
  createdAt: string;
};

export type GenerationRecord = {
  id: string;
  projectId: string;
  toolName: string;
  status: "running" | "succeeded" | "failed";
  inputJson: string;
  rawResultJson?: string;
  errorMessage?: string;
  createdAt: string;
  finishedAt?: string;
};

export type TaskStatus = "queued" | "running" | "succeeded" | "failed" | "canceled";

export type TaskRecord = {
  taskId: string;
  projectId: string;
  toolName: string;
  status: TaskStatus;
  inputSummary: string;
  inputJson: string;
  rawResultJson?: string;
  errorMessage?: string;
  startedAt: string;
  finishedAt?: string;
};

export type CreditRecord = {
  id: string;
  projectId: string;
  taskId?: string;
  toolName: string;
  credits: number;
  assetPath?: string;
  rawResultJson?: string;
  createdAt: string;
};

export type ToolsListSnapshot = {
  projectId: string;
  rawResultJson: string;
  updatedAt: string;
};

export type ToolCallResponse = {
  task: TaskRecord;
  generation?: GenerationRecord;
  result?: unknown;
  assetsIndexed: number;
};

export type MakerWorkflowGraph = {
  nodes: unknown[];
  edges: unknown[];
  source: "tools-list";
  version: 1;
};

export type WorkflowGraphRecord = {
  id: string;
  projectId: string;
  name: string;
  graph: MakerWorkflowGraph;
  nodeCount: number;
  edgeCount: number;
  toolCount: number;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowNodeRunStatus = "running" | "succeeded" | "failed" | "skipped";

export type WorkflowRunStatus = "running" | "succeeded" | "failed" | "partial";

export type WorkflowNodeRunResult = {
  nodeId: string;
  toolName?: string;
  status: WorkflowNodeRunStatus;
  inputJson?: string;
  taskId?: string;
  rawResultJson?: string;
  errorMessage?: string;
  missingRequired?: string[];
  startedAt?: string;
  finishedAt?: string;
};

export type WorkflowRunRecord = {
  id: string;
  projectId: string;
  workflowId?: string;
  name: string;
  status: WorkflowRunStatus;
  graph: MakerWorkflowGraph;
  nodeResults: WorkflowNodeRunResult[];
  createdAt: string;
  finishedAt?: string;
};

export type ProjectLogFileSummary = {
  name: string;
  relativePath: string;
  sizeBytes: number;
  updatedAt: string;
  exists: boolean;
  tailLines: string[];
  error?: string;
};

export type ProjectLogKeyValue = {
  key: string;
  value: string;
  section?: string;
};

export type ProjectBuildLogEntry = {
  file: ProjectLogFileSummary;
  heading?: string;
  keyValues: ProjectLogKeyValue[];
  rawText: string;
  flags: string[];
};

export type ProjectRuntimeLogSummary = {
  stateFile?: ProjectLogFileSummary;
  state?: Record<string, unknown>;
  stateParseError?: string;
  runtimeLog?: ProjectLogFileSummary;
  watcherOut?: ProjectLogFileSummary;
  watcherErr?: ProjectLogFileSummary;
  levelCounts: Record<string, number>;
};

export type ProjectBuildLogsSummary = {
  projectId: string;
  projectName: string;
  projectRoot: string;
  generatedAt: string;
  runtime: ProjectRuntimeLogSummary;
  buildLogs: ProjectBuildLogEntry[];
};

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

export type AgentTeamFileMember = {
  agentId: string;
  name: string;
  agentType?: string;
  model?: string;
  prompt?: string;
  color?: AgentColor;
  joinedAt: number;
  tmuxPaneId: string;
  cwd: string;
  worktreePath?: string;
  sessionId?: string;
  subscriptions: string[];
  backendType?: "codex-cli" | "tmux" | "iterm2" | "in-process";
  isActive?: boolean;
  mode?: string;
};

export type AgentTeamFile = {
  name: string;
  description?: string;
  createdAt: number;
  leadAgentId: string;
  leadSessionId?: string;
  hiddenPaneIds?: string[];
  teamAllowedPaths?: Array<{ path: string; toolName: string; addedBy: string; addedAt: number }>;
  members: AgentTeamFileMember[];
};

export type AgentTeamMember = {
  agentId: string;
  name?: string;
  role: string;
  status: "running" | "idle" | "completed" | "error";
  currentTask?: string;
  color?: AgentColor;
  sessionId?: string;
  backendType?: AgentTeamFileMember["backendType"];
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

export type AgentContextSnapshotRecord = {
  id: string;
  sessionId: string;
  projectId?: string;
  snapshot: AgentContextSnapshot;
  createdAt: string;
};

export type AgentActionPreviewStatus = "pending" | "approved" | "rejected" | "executed" | "canceled";

export type AgentApprovalDecision = "approved" | "rejected";

export type AgentActionPreviewRecord = {
  id: string;
  sessionId: string;
  projectId?: string;
  status: AgentActionPreviewStatus;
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
  decision?: AgentApprovalDecision;
  decisionReason?: string;
  raw: Record<string, unknown>;
};

export type PiAgentRuntimeStatus = {
  connected: boolean;
  integrationMode: "not_connected" | "sdk" | "rpc";
  packageName: "@earendil-works/pi-coding-agent";
  sdkPreferred: boolean;
  rpcFallbackAvailable: boolean;
  lastError?: string;
};

export type AppSettingsPreferences = Record<string, unknown>;

export type AppSettingsPreferencesResponse = {
  preferences: AppSettingsPreferences;
  updatedAt?: string;
};
