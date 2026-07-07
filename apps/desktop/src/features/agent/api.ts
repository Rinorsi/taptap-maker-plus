import { apiFetch, apiUrl, json } from "../../api";
import type {
  AgentActionKind,
  AgentBrowserProbeResult,
  AgentControlSurfaceResponse,
  AgentContextSnapshot,
  AgentGitDiffScope,
  AgentGitDiffSnapshot,
  AgentMode,
  AgentPageState,
  AgentSessionRecord,
  AgentTerminalSnapshot,
  AgentTerminalSnapshotCommandId,
  CompressedAgentContext,
  PiAgentRuntimeStatus,
  AgentMessageRecord,
  AgentRuntimeApiProtocol,
  AgentReasoningEffort,
  AgentRuntimeStatus,
  AgentRuntimeSettings,
  AgentRuntimeSettingsUpdate,
  AgentModelListResult,
  AgentFirstByteTestResult,
  AgentMessageCursor,
  AgentMessageIndex,
  AgentMessagePage,
  AgentMessageAttachmentInput,
  AgentMessageReferenceInput,
  AgentTeamDetail,
  AgentSessionEvent,
  AgentTeamSummary
} from "./contracts";

export type {
  AgentActionKind,
  AgentActionPreviewRecord,
  AgentBrowserProbeResult,
  AgentContextSnapshot,
  AgentContextSnapshotRecord,
  AgentMessageRecord,
  AgentMessageCursor,
  AgentMessageIndex,
  AgentMessageIndexEntry,
  AgentMessagePage,
  AgentMessagePageDirection,
  AgentMessageSegmentSummary,
  AgentRuntimeApiProtocol,
  AgentReasoningEffort,
  AgentGitDiffSnapshot,
  AgentGitDiffScope,
  AgentMode,
  AgentPageState,
  AgentRightPanelTab,
  AgentSelectionReference,
  AgentSessionEvent,
  AgentSessionRecord,
  AgentTerminalSnapshot,
  AgentTerminalSnapshotCommandId,
  CompressedAgentContext,
  PiAgentRuntimeStatus,
  AgentRuntimeStatus,
  AgentRuntimeSettings,
  AgentRuntimeSettingsUpdate,
  AgentModelListResult,
  AgentFirstByteTestResult,
  AgentMessageAttachmentInput,
  AgentMessageReferenceInput,
  AgentMessageReferencePayload,
  AgentMessageAttachmentRecord,
  AgentMessageAttachmentKind,
  AgentTeamDetail,
  AgentTeamMember,
  AgentTeamSummary
} from "./contracts";

type AgentSessionDetailResponse = Omit<AgentControlSurfaceResponse, "sessions" | "activeSession"> & { session: AgentSessionRecord };
export type AgentRuntimeSessionSpawnResponse = {
  runtimeSessionId: string;
  session: AgentSessionRecord;
  detail: AgentSessionDetailResponse;
};

export type AgentRuntimeSessionInputResponse = {
  runtimeSessionId: string;
  accepted: boolean;
  reason?: "runtime_session_busy";
  detail: AgentSessionDetailResponse;
};

export type AgentRuntimeControlResponseResult = {
  runtimeSessionId: string;
  handled: boolean;
  reason?: "control_request_not_found";
  detail?: AgentSessionDetailResponse;
};

export type AgentMessagesQuery = {
  limit?: number;
  before?: AgentMessageCursor;
  after?: AgentMessageCursor;
  anchorMessageId?: string;
  turnIndex?: number;
};

export async function getAgentContext(projectId?: string, page?: AgentPageState): Promise<AgentContextSnapshot> {
  const params = new URLSearchParams();
  if (projectId) params.set("projectId", projectId);
  if (page?.activeTab) params.set("activeTab", page.activeTab);
  if (page?.selection) {
    params.set("selectionType", page.selection.type);
    if (page.selection.type === "project") params.set("projectSelectionId", page.selection.projectId);
    if (page.selection.type === "tool") params.set("toolName", page.selection.toolName);
    if (page.selection.type === "task") params.set("taskId", page.selection.taskId);
    if (page.selection.type === "asset") params.set("assetRelativePath", page.selection.relativePath);
  }
  const query = params.toString();
  const data = await json<{ context: AgentContextSnapshot }>(await apiFetch(`/api/agent/context${query ? `?${query}` : ""}`));
  return data.context;
}

export async function listAgentSessions(): Promise<AgentControlSurfaceResponse> {
  return json<AgentControlSurfaceResponse>(await apiFetch("/api/agent/sessions"));
}

export async function createAgentSession(input: { title?: string; projectId?: string }): Promise<AgentSessionDetailResponse> {
  return json<AgentSessionDetailResponse>(
    await apiFetch("/api/agent/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function getAgentSession(sessionId: string): Promise<AgentSessionDetailResponse> {
  return json<AgentSessionDetailResponse>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}`)
  );
}

export async function getAgentMessages(sessionId: string, query: AgentMessagesQuery = {}): Promise<AgentMessagePage> {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.before) {
    params.set("beforeCreatedAt", query.before.createdAt);
    params.set("beforeId", query.before.id);
  }
  if (query.after) {
    params.set("afterCreatedAt", query.after.createdAt);
    params.set("afterId", query.after.id);
  }
  if (query.anchorMessageId) params.set("anchorMessageId", query.anchorMessageId);
  if (query.turnIndex !== undefined) params.set("turnIndex", String(query.turnIndex));
  const suffix = params.toString();
  const data = await json<{ messages: AgentMessageRecord[]; page: AgentMessagePage }>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/messages${suffix ? `?${suffix}` : ""}`)
  );
  return data.page;
}

export async function getAgentMessageIndex(sessionId: string, maxEntries = 180): Promise<AgentMessageIndex> {
  const params = new URLSearchParams();
  params.set("maxEntries", String(maxEntries));
  const data = await json<{ index: AgentMessageIndex }>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/message-index?${params.toString()}`)
  );
  return data.index;
}

export async function updateAgentSession(sessionId: string, input: { title?: string; mode?: AgentMode; projectId?: string | null }): Promise<AgentSessionDetailResponse> {
  return json<AgentSessionDetailResponse>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function archiveAgentSession(sessionId: string): Promise<{ ok: true } & AgentControlSurfaceResponse> {
  return json<{ ok: true } & AgentControlSurfaceResponse>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" })
  );
}

export async function sendAgentMessage(
  sessionId: string,
  input: { content: string; projectId?: string; page?: AgentPageState; attachments?: AgentMessageAttachmentInput[]; references?: AgentMessageReferenceInput[]; attachmentSourceMessageId?: string; continueSourceMessageId?: string; replaceFromMessageId?: string },
  options: { signal?: AbortSignal } = {}
): Promise<{ userMessage: AgentMessageRecord; assistantMessage: AgentMessageRecord; contextSnapshotId: string; session?: AgentSessionRecord; messages: AgentMessageRecord[]; messagePage?: AgentMessagePage; messageIndex?: AgentMessageIndex; pi?: PiAgentRuntimeStatus }> {
  return json<{ userMessage: AgentMessageRecord; assistantMessage: AgentMessageRecord; contextSnapshotId: string; session?: AgentSessionRecord; messages: AgentMessageRecord[]; messagePage?: AgentMessagePage; messageIndex?: AgentMessageIndex; pi?: PiAgentRuntimeStatus }>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: options.signal
    })
  );
}

export async function getAgentCompressedContext(sessionId: string): Promise<{ compressedContext: CompressedAgentContext; sourceSnapshotId?: string }> {
  return json<{ compressedContext: CompressedAgentContext; sourceSnapshotId?: string }>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/compressed-context`)
  );
}

export async function decideAgentActionPreview(
  sessionId: string,
  previewId: string,
  input: { decision: "approved" | "rejected"; reason?: string }
): Promise<AgentSessionDetailResponse> {
  return json<AgentSessionDetailResponse>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/action-previews/${encodeURIComponent(previewId)}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function createAgentActionPreview(
  sessionId: string,
  input: { actionKind: AgentActionKind; projectId?: string; args?: Record<string, unknown> }
): Promise<AgentSessionDetailResponse> {
  return json<AgentSessionDetailResponse>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/action-previews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function executeAgentActionPreview(
  sessionId: string,
  previewId: string
): Promise<AgentSessionDetailResponse> {
  return json<AgentSessionDetailResponse>(
    await apiFetch(`/api/agent/sessions/${encodeURIComponent(sessionId)}/action-previews/${encodeURIComponent(previewId)}/execute`, {
      method: "POST"
    })
  );
}

export async function probeAgentBrowserUrl(url: string): Promise<AgentBrowserProbeResult> {
  const data = await json<{ probe: AgentBrowserProbeResult }>(
    await apiFetch("/api/agent/browser/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url })
    })
  );
  return data.probe;
}

export async function runAgentTerminalSnapshot(input: { commandId: AgentTerminalSnapshotCommandId; projectId?: string }): Promise<AgentTerminalSnapshot> {
  const data = await json<{ snapshot: AgentTerminalSnapshot }>(
    await apiFetch("/api/agent/terminal-snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
  return data.snapshot;
}

export async function getAgentGitDiffSnapshot(input: { scope?: AgentGitDiffScope; projectId?: string } = {}): Promise<AgentGitDiffSnapshot> {
  const params = new URLSearchParams();
  if (input.scope) params.set("scope", input.scope);
  if (input.projectId) params.set("projectId", input.projectId);
  const query = params.toString();
  const data = await json<{ snapshot: AgentGitDiffSnapshot }>(
    await apiFetch(`/api/agent/git-diff${query ? `?${query}` : ""}`)
  );
  return data.snapshot;
}

export async function getAgentRuntimeStatus(projectId?: string): Promise<AgentRuntimeStatus> {
  const params = new URLSearchParams();
  if (projectId) params.set("projectId", projectId);
  const data = await json<{ status: AgentRuntimeStatus }>(await apiFetch(`/api/agent/runtime/status${params.toString() ? `?${params.toString()}` : ""}`));
  return data.status;
}

export async function checkAgentRuntime(projectId?: string): Promise<AgentRuntimeStatus> {
  const data = await json<{ status: AgentRuntimeStatus }>(await apiFetch("/api/agent/runtime/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId })
  }));
  return data.status;
}

export async function getAgentRuntimeSettings(): Promise<AgentRuntimeSettings> {
  const data = await json<{ settings: AgentRuntimeSettings }>(await apiFetch("/api/agent/runtime/settings"));
  return data.settings;
}

export async function saveAgentRuntimeSettings(input: AgentRuntimeSettingsUpdate): Promise<{ settings: AgentRuntimeSettings; status: AgentRuntimeStatus }> {
  return json<{ settings: AgentRuntimeSettings; status: AgentRuntimeStatus }>(await apiFetch("/api/agent/runtime/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  }));
}

export async function listAgentRuntimeModels(input: { forceRefresh?: boolean } = {}): Promise<AgentModelListResult> {
  const data = await json<{ result: AgentModelListResult }>(await apiFetch("/api/agent/runtime/models", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  }));
  return data.result;
}

export async function testAgentRuntimeFirstByte(): Promise<AgentFirstByteTestResult> {
  const data = await json<{ result: AgentFirstByteTestResult }>(await apiFetch("/api/agent/runtime/test-first-byte", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}"
  }));
  return data.result;
}

export async function setupAgentCodexRuntime(): Promise<{ result: { ok: boolean; command: string; stdout: string; stderr: string; exitCode?: number }; status: AgentRuntimeStatus }> {
  return json<{ result: { ok: boolean; command: string; stdout: string; stderr: string; exitCode?: number }; status: AgentRuntimeStatus }>(await apiFetch("/api/agent/runtime/open-setup", { method: "POST" }));
}

export async function spawnAgentRuntimeSession(input: { sessionId?: string; title?: string; mode?: AgentMode; projectId?: string }): Promise<AgentRuntimeSessionSpawnResponse> {
  return json<AgentRuntimeSessionSpawnResponse>(
    await apiFetch("/api/agent/runtime-sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function sendAgentRuntimeInput(
  runtimeSessionId: string,
  input: { content: string; projectId?: string; page?: AgentPageState; attachments?: AgentMessageAttachmentInput[]; references?: AgentMessageReferenceInput[] }
): Promise<AgentRuntimeSessionInputResponse> {
  return json<AgentRuntimeSessionInputResponse>(
    await apiFetch(`/api/agent/runtime-sessions/${encodeURIComponent(runtimeSessionId)}/input`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function respondAgentRuntimeControlRequest(
  runtimeSessionId: string,
  input: { requestId: string; allow: boolean; messageId?: string; toolName?: string; toolUseId?: string; input?: Record<string, unknown> }
): Promise<AgentRuntimeControlResponseResult> {
  return json<AgentRuntimeControlResponseResult>(
    await apiFetch(`/api/agent/runtime-sessions/${encodeURIComponent(runtimeSessionId)}/control-response`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function stopAgentRuntimeSession(runtimeSessionId: string): Promise<{ runtimeSessionId: string; detail: AgentSessionDetailResponse }> {
  return json<{ runtimeSessionId: string; detail: AgentSessionDetailResponse }>(
    await apiFetch(`/api/agent/runtime-sessions/${encodeURIComponent(runtimeSessionId)}/stop`, {
      method: "POST"
    })
  );
}

export async function listAgentTeams(): Promise<AgentTeamSummary[]> {
  const data = await json<{ teams: AgentTeamSummary[] }>(await apiFetch("/api/agent/teams"));
  return data.teams;
}

export async function createAgentTeam(input: { teamName: string; description?: string; agentType?: string; leadSessionId?: string }): Promise<AgentTeamDetail> {
  const data = await json<{ team: AgentTeamDetail }>(await apiFetch("/api/agent/teams", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  }));
  return data.team;
}

export async function getAgentTeam(teamName: string): Promise<AgentTeamDetail> {
  const data = await json<{ team: AgentTeamDetail }>(await apiFetch(`/api/agent/teams/${encodeURIComponent(teamName)}`));
  return data.team;
}

export async function deleteAgentTeam(teamName: string): Promise<{ ok: true; team: AgentTeamDetail; teams: AgentTeamSummary[] }> {
  return json<{ ok: true; team: AgentTeamDetail; teams: AgentTeamSummary[] }>(
    await apiFetch(`/api/agent/teams/${encodeURIComponent(teamName)}`, { method: "DELETE" })
  );
}

export function subscribeAgentSessionEvents(
  sessionId: string,
  onEvent: (event: AgentSessionEvent) => void,
  onError?: (error: Event) => void
) {
  const source = new EventSource(apiUrl(`/api/agent/sessions/${encodeURIComponent(sessionId)}/events`));
  source.onmessage = (event) => {
    try {
      onEvent(JSON.parse(event.data) as AgentSessionEvent);
    } catch {
      // Ignore malformed event frames.
    }
  };
  if (onError) source.onerror = onError;
  return () => source.close();
}




