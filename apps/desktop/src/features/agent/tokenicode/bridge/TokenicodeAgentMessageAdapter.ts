import type { AgentActionPreviewRecord, AgentMessageRecord } from "../../api";
import type { ChatMessage, FileChangeData, MessageAttachment, PermissionRequestData } from "../upstream/stores/chatStore";

type ProjectFileChange = Pick<FileChangeData, "relativePath" | "status" | "diff" | "summary">;

export function toTokenicodeChatMessages(records: AgentMessageRecord[], actionPreviews: AgentActionPreviewRecord[] = []): ChatMessage[] {
  const result: ChatMessage[] = [];
  const actionPreviewsById = new Map(actionPreviews.map((preview) => [preview.id, preview]));
  const toolMessagesByPreviewId = new Map<string, ChatMessage>();
  const userRecordTimestampsById = new Map(
    records
      .filter((record) => record.role === "user")
      .map((record) => [record.id, normalizedTimestamp(record.createdAt)] as const),
  );
  let timestampOffset = 0;
  let latestUserRecordTimestamp: number | undefined;
  const orderedTimestamp = (base: number) => {
    timestampOffset += 1;
    return base + timestampOffset / 1000;
  };
  for (const preview of actionPreviews) {
    const toolMessage = toActionPreviewToolMessage(preview, readActionPreviewEventTimestamp(preview));
    if (toolMessage) toolMessagesByPreviewId.set(preview.id, toolMessage);
  }
  for (const record of records) {
    if (isLegacyAgentControlSurfaceNotice(record)) continue;
    const timestamp = normalizedTimestamp(record.createdAt);
    if (record.role === "user") {
      latestUserRecordTimestamp = timestamp;
      result.push({
        id: record.id,
        role: "user",
        type: "text",
        content: record.content,
        timestamp: orderedTimestamp(timestamp),
        attachments: readTokenicodeAttachments(record.metadata),
      });
      continue;
    }
    if (record.role === "system") {
      result.push({
        id: record.id,
        role: "system",
        type: "text",
        content: record.content,
        timestamp: orderedTimestamp(timestamp),
        commandType: record.metadata.runtimeError ? "error" : "info",
      });
      continue;
    }

    if (record.metadata.runtimeError === true || record.metadata.runtimeStatus === "failed") {
      const turnUserMessageId = readMetadataString(record.metadata, "runtimeTurnUserMessageId");
      const turnUserTimestamp = turnUserMessageId ? userRecordTimestampsById.get(turnUserMessageId) : undefined;
      const fallbackUserTimestamp = latestUserRecordTimestamp;
      const anchorUserTimestamp = turnUserTimestamp ?? fallbackUserTimestamp;
      const failureTimestamp = anchorUserTimestamp !== undefined ? Math.max(timestamp, anchorUserTimestamp + 1) : timestamp;
      result.push({
        id: record.id,
        role: "system",
        type: "text",
        content: formatRuntimeFailureContent(record),
        timestamp: orderedTimestamp(failureTimestamp),
        commandType: "error",
      });
      continue;
    }

    const turnUserMessageId = readMetadataString(record.metadata, "runtimeTurnUserMessageId");
    const turnUserTimestamp = turnUserMessageId ? userRecordTimestampsById.get(turnUserMessageId) : undefined;
    const anchorUserTimestamp = turnUserTimestamp ?? latestUserRecordTimestamp;
    const baseAssistantTimestamp = record.role === "assistant" && anchorUserTimestamp !== undefined
      ? Math.max(timestamp, anchorUserTimestamp + 1)
      : timestamp;
    const autoExecutedActionIds = readAutoExecutedActionPreviewIds(record.metadata);
    const assistantTimestamp = baseAssistantTimestamp;
    const thinkingText = typeof record.metadata.thinkingText === "string" ? record.metadata.thinkingText.trim() : "";
    const permissionData = readPendingPermission(record.metadata);
    const resolvedPermission = readResolvedPermission(record.metadata);
    const displayContent = stripAutoExecutedPreviewNotice(
      stripMakerAgentActionBlocks(record.content),
      autoExecutedActionIds.size > 0,
    );
    const recordActionPreviewId = readMetadataString(record.metadata, "actionPreviewId");
    const linkedActionPreview = recordActionPreviewId ? actionPreviewsById.get(recordActionPreviewId) : undefined;
    if (linkedActionPreview && isAutoRenderedActionPreviewMessage(record.metadata, linkedActionPreview)) continue;
    const hasAssistantText = displayContent.length > 0
      && !isExecutedAutoActionMessage(record.metadata)
      && !isEmptyActionPlaceholder(displayContent, autoExecutedActionIds.size > 0);
    if (thinkingText && hasAssistantText) {
      result.push({
        id: `${record.id}:thinking`,
        role: "assistant",
        type: "thinking",
        content: thinkingText,
        timestamp: orderedTimestamp(assistantTimestamp),
      });
    }
    if (permissionData) {
      if (permissionData.toolName === "AskUserQuestion") {
        const questions = readAskUserQuestions(permissionData.input);
        result.push({
          id: permissionData.toolUseId || `${record.id}:question:${permissionData.requestId}`,
          role: "assistant",
          type: "question",
          content: "",
          toolName: "AskUserQuestion",
          toolInput: permissionData.input,
          questions,
          timestamp: orderedTimestamp(assistantTimestamp),
          permissionData,
          interactionState: "pending",
          resolved: false,
          owner: {
            tabId: record.sessionId,
            stdinId: record.sessionId,
          },
        });
        result.push(...readRuntimeToolMessages(record, assistantTimestamp, orderedTimestamp));
        if (hasAssistantText) {
          result.push({
            id: record.id,
            role: "assistant",
            type: "text",
            content: displayContent,
            timestamp: orderedTimestamp(assistantTimestamp),
            isPartial: record.metadata.runtimeStatus === "running",
          });
        }
        continue;
      }
      if (permissionData.toolName === "ExitPlanMode") {
        const planContent = hasAssistantText ? displayContent : readLastPlanContent(record.metadata);
        result.push({
          id: `${record.id}:plan-review:${permissionData.requestId}`,
          role: "assistant",
          type: "plan_review",
          content: planContent,
          planContent,
          timestamp: orderedTimestamp(assistantTimestamp),
          permissionData,
          interactionState: "pending",
          resolved: false,
        });
        result.push(...readRuntimeToolMessages(record, assistantTimestamp, orderedTimestamp));
        continue;
      }
      result.push({
        id: `${record.id}:permission:${permissionData.requestId}`,
        role: "assistant",
        type: "permission",
        content: permissionData.description ?? permissionData.toolName,
        timestamp: orderedTimestamp(assistantTimestamp),
        permissionTool: permissionData.toolName,
        permissionDescription: permissionData.description,
        permissionData,
        interactionState: "pending",
        resolved: false,
      });
    }
    if (resolvedPermission?.toolName === "AskUserQuestion") {
      const input = isRecord(resolvedPermission.input) ? resolvedPermission.input : {};
      const questions = readAskUserQuestions(input);
      result.push({
        id: resolvedPermission.toolUseId || `${record.id}:question:${resolvedPermission.requestId}`,
        role: "assistant",
        type: "question",
        content: "",
        toolName: "AskUserQuestion",
        toolInput: input,
        questions,
        timestamp: orderedTimestamp(assistantTimestamp),
        permissionData: {
          requestId: resolvedPermission.requestId,
          toolName: resolvedPermission.toolName,
          input,
          toolUseId: resolvedPermission.toolUseId,
        },
        interactionState: "resolved",
        resolved: true,
      });
    } else if (resolvedPermission?.toolName === "ExitPlanMode") {
      const planContent = hasAssistantText ? displayContent : readLastPlanContent(record.metadata);
      result.push({
        id: `${record.id}:plan-review:${resolvedPermission.requestId}`,
        role: "assistant",
        type: "plan_review",
        content: planContent,
        planContent,
        timestamp: orderedTimestamp(assistantTimestamp),
        permissionData: {
          requestId: resolvedPermission.requestId,
          toolName: resolvedPermission.toolName,
          input: isRecord(resolvedPermission.input) ? resolvedPermission.input : {},
          toolUseId: resolvedPermission.toolUseId,
        },
        interactionState: "resolved",
        resolved: true,
      });
      result.push(...readRuntimeToolMessages(record, assistantTimestamp, orderedTimestamp));
      continue;
    }
    result.push(...readRuntimeToolMessages(record, assistantTimestamp, orderedTimestamp));
    if (hasAssistantText) {
      result.push({
        id: record.id,
        role: "assistant",
        type: "text",
        content: displayContent,
        timestamp: orderedTimestamp(assistantTimestamp),
        isPartial: record.metadata.runtimeStatus === "running",
      });
    }
    const executedRecordFileChange = toExecutedRecordFileChangeMessage(record, orderedTimestamp(assistantTimestamp));
    if (executedRecordFileChange) result.push(executedRecordFileChange);
  }

  for (const preview of actionPreviews) {
    const toolMessage = toolMessagesByPreviewId.get(preview.id);
    const basePreviewTimestamp = readActionPreviewEventTimestamp(preview);
    if (toolMessage && !shouldHideActionPreviewToolMessage(preview) && preview.status !== "pending") {
      result.push({ ...toolMessage, timestamp: orderedTimestamp(basePreviewTimestamp) });
    }
    if (toolMessage && !shouldHideActionPreviewToolMessage(preview) && preview.status === "pending") {
      result.push({ ...toolMessage, id: `action-preview:${preview.id}:tool-preview`, timestamp: orderedTimestamp(basePreviewTimestamp) });
    }
    const fileChangeMessage = toActionPreviewFileChangeMessage(preview, orderedTimestamp(basePreviewTimestamp));
    if (fileChangeMessage) result.push(fileChangeMessage);
  }

  return result.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
}


function formatRuntimeFailureContent(record: AgentMessageRecord) {
  const metadataError = typeof record.metadata.errorMessage === "string" ? record.metadata.errorMessage.trim() : "";
  const content = record.content.trim();
  const text = metadataError || content || "模型没有返回有效响应。";
  if (/401|403|unauthorized|forbidden|invalid api key|api key/i.test(text)) {
    return `API 鉴权失败：${text}`;
  }
  if (/404|model.*not.*found|model_not_found|not found/i.test(text)) {
    return `模型不可用：${text}`;
  }
  if (/fetch failed|failed to fetch|networkerror|connection|timeout|ECONNREFUSED|ENOTFOUND/i.test(text)) {
    return `Agent Runtime 连接失败：${text}`;
  }
  return `Agent Runtime 运行失败：${text}`;
}

function isLegacyAgentControlSurfaceNotice(record: AgentMessageRecord) {
  return record.role === "system"
    && record.metadata.phase === "phase-6-stage-1"
    && record.content === "Agent 控制面已创建。当前阶段为 Phase 6 Stage 1：只读上下文、会话记录和动作预览，不自动执行。";
}
const MAKER_AGENT_ACTION_BLOCK_RE = /MAKER_AGENT_ACTIONS\s*```json\s*[\s\S]*?```/gi;
const MAKER_AGENT_PARTIAL_ACTION_BLOCK_RE = /\n?\s*MAKER_AGENT_ACTIONS\s*```json[\s\S]*$/i;
const STALE_AUTO_EXECUTE_PREVIEW_NOTICE_RE = /^\s*已生成动作预览，尚未执行；请确认后执行。\s*$/gm;

export function stripMakerAgentActionBlocks(content: string) {
  return content.replace(MAKER_AGENT_ACTION_BLOCK_RE, "").trim();
}

export function stripMakerAgentActionBlocksForPartial(content: string) {
  return stripMakerAgentActionBlocks(content).replace(MAKER_AGENT_PARTIAL_ACTION_BLOCK_RE, "").trimEnd();
}

function stripAutoExecutedPreviewNotice(content: string, hasAutoExecutedAction: boolean) {
  if (!hasAutoExecutedAction) return content;
  return content
    .replace(STALE_AUTO_EXECUTE_PREVIEW_NOTICE_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isEmptyActionPlaceholder(content: string, hasAutoExecutedAction: boolean) {
  return hasAutoExecutedAction && content.trim() === "Agent 没有返回可显示内容。";
}

function shouldHideActionPreviewToolMessage(preview: AgentActionPreviewRecord) {
  return isAutoExecutedProjectActionKind(preview.actionKind);
}

function readActionPreviewEventTimestamp(preview: AgentActionPreviewRecord) {
  const raw = preview.raw;
  if (isRecord(raw)) {
    const executedAt = typeof raw.executedAt === "string" ? raw.executedAt : "";
    if (executedAt) return normalizedTimestamp(executedAt);
  }
  return normalizedTimestamp(preview.createdAt);
}

function readAutoExecutedActionPreviewIds(metadata: Record<string, unknown>) {
  const ids = new Set<string>();
  const evidenceBundle = metadata.evidenceBundle;
  if (!isRecord(evidenceBundle) || !Array.isArray(evidenceBundle.items)) return ids;
  for (const item of evidenceBundle.items) {
    if (!isRecord(item)) continue;
    const actionId = typeof item.actionId === "string" ? item.actionId : "";
    const kind = typeof item.kind === "string" ? item.kind : "";
    if (!actionId || item.verified !== true) continue;
    if (kind.startsWith("file_") || kind === "maker_build") ids.add(actionId);
  }
  return ids;
}

function isExecutedFileActionMessage(metadata: Record<string, unknown>) {
  if (metadata.executed !== true) return false;
  return metadata.actionKind === "file_create"
    || metadata.actionKind === "file_write"
    || metadata.actionKind === "file_edit";
}

function isExecutedAutoActionMessage(metadata: Record<string, unknown>) {
  if (metadata.executed !== true) return false;
  return typeof metadata.actionKind === "string" && isAutoExecutedProjectActionKind(metadata.actionKind);
}

function isAutoRenderedActionPreviewMessage(metadata: Record<string, unknown>, preview: AgentActionPreviewRecord) {
  if (preview.status === "pending") return false;
  if (metadata.actionKind !== preview.actionKind) return false;
  return isAutoExecutedProjectActionKind(preview.actionKind);
}

function isAutoExecutedProjectActionKind(actionKind: string) {
  return actionKind === "file_list"
    || actionKind === "file_read"
    || actionKind === "file_search"
    || actionKind === "file_create"
    || actionKind === "file_write"
    || actionKind === "file_edit"
    || actionKind === "maker_build";
}

function toActionPreviewToolMessage(preview: AgentActionPreviewRecord, timestamp: number): ChatMessage | undefined {
  if (preview.actionKind === "file_create" || preview.actionKind === "file_write") {
    const path = readString(preview.args, "path");
    const content = readString(preview.args, "content");
    if (!path) return undefined;
    return {
      id: `action-preview:${preview.id}:tool`,
      role: "assistant",
      type: "tool_use",
      content: "",
      toolName: "Write",
      toolInput: {
        file_path: path,
        content: content ?? "",
      },
      toolCompleted: preview.status === "executed",
      toolResultContent: preview.status === "executed" ? readExecutedActionSummary(preview) ?? preview.title : undefined,
      toolResultData: readFileChange(preview),
      timestamp,
    };
  }

  if (preview.actionKind === "file_edit") {
    const path = readString(preview.args, "path");
    const oldText = readString(preview.args, "oldText");
    const newText = readString(preview.args, "newText");
    if (!path) return undefined;
    return {
      id: `action-preview:${preview.id}:tool`,
      role: "assistant",
      type: "tool_use",
      content: "",
      toolName: "Edit",
      toolInput: {
        file_path: path,
        old_string: oldText ?? "",
        new_string: newText ?? "",
        replace_all: preview.args.replaceAll === true,
      },
      toolCompleted: preview.status === "executed",
      toolResultContent: preview.status === "executed" ? readExecutedActionSummary(preview) ?? preview.title : undefined,
      toolResultData: readFileChange(preview),
      timestamp,
    };
  }

  if (preview.actionKind === "file_read") {
    const path = readString(preview.args, "path");
    if (!path) return undefined;
    return {
      id: `action-preview:${preview.id}:tool`,
      role: "assistant",
      type: "tool_use",
      content: "",
      toolName: "Read",
      toolInput: {
        file_path: path,
      },
      toolCompleted: preview.status === "executed",
      toolResultContent: preview.status === "executed" ? readExecutedActionSummary(preview) ?? preview.title : undefined,
      timestamp,
    };
  }

  return undefined;
}

function toExecutedRecordFileChangeMessage(record: AgentMessageRecord, timestamp: number): ChatMessage | undefined {
  if (!isExecutedFileActionMessage(record.metadata)) return undefined;
  const change = readExecutedRecordChange(record.metadata);
  if (!change) return undefined;
  return {
    id: `${record.id}:file-change`,
    role: "assistant",
    type: "file_change",
    content: typeof change.summary === "string" && change.summary.trim() ? change.summary.trim() : "文件已修改",
    timestamp,
    fileChange: {
      relativePath: change.relativePath,
      status: change.status,
      diff: change.diff,
      summary: typeof change.summary === "string" ? change.summary : undefined,
      phase: "executed",
    },
  };
}

function toActionPreviewFileChangeMessage(preview: AgentActionPreviewRecord, timestamp: number): ChatMessage | undefined {
  if (preview.actionKind !== "file_create" && preview.actionKind !== "file_write" && preview.actionKind !== "file_edit") return undefined;
  const change = readFileChange(preview);
  if (!change) return undefined;
  return {
    id: `action-preview:${preview.id}:file-change`,
    role: "assistant",
    type: "file_change",
    content: typeof change.summary === "string" && change.summary.trim() ? change.summary.trim() : preview.title,
    timestamp,
    fileChange: {
      relativePath: change.relativePath,
      status: change.status,
      diff: change.diff,
      summary: typeof change.summary === "string" ? change.summary : undefined,
      phase: preview.status === "executed" ? "executed" : "preview",
    },
  };
}

function readExecutedActionSummary(preview: AgentActionPreviewRecord) {
  const change = readExecutedActionChange(preview);
  const summary = change?.summary;
  return typeof summary === "string" && summary.trim() ? summary.trim() : undefined;
}

function readExecutedActionChange(preview: AgentActionPreviewRecord) {
  const raw = preview.raw;
  if (!isRecord(raw)) return undefined;
  const result = raw.result;
  if (!isRecord(result)) return undefined;
  const change = result.change;
  if (!isRecord(change)) return undefined;
  return change;
}

function readExecutedRecordChange(metadata: Record<string, unknown>): ProjectFileChange | undefined {
  const result = metadata.result;
  if (!isRecord(result)) return undefined;
  const rawChange = result.change;
  if (!isRecord(rawChange)) return undefined;
  const relativePath = typeof rawChange.relativePath === "string" ? rawChange.relativePath : "";
  const status = rawChange.status === "added" || rawChange.status === "modified" ? rawChange.status : undefined;
  const diff = typeof rawChange.diff === "string" ? rawChange.diff : "";
  if (!relativePath || !status || !diff) return undefined;
  return {
    relativePath,
    status,
    diff,
    summary: typeof rawChange.summary === "string" ? rawChange.summary : undefined,
  };
}

function readPreviewActionChange(preview: AgentActionPreviewRecord) {
  const raw = preview.raw;
  if (!isRecord(raw)) return undefined;
  const change = raw.preview;
  if (!isRecord(change)) return undefined;
  return change;
}

function readFileChange(preview: AgentActionPreviewRecord): ProjectFileChange | undefined {
  const rawChange = readExecutedActionChange(preview) ?? readPreviewActionChange(preview);
  if (!rawChange) return undefined;
  const relativePath = typeof rawChange.relativePath === "string" ? rawChange.relativePath : "";
  const status = rawChange.status === "added" || rawChange.status === "modified" ? rawChange.status : undefined;
  const diff = typeof rawChange.diff === "string" ? rawChange.diff : "";
  if (!relativePath || !status || !diff) return undefined;
  return {
    relativePath,
    status,
    diff,
    summary: typeof rawChange.summary === "string" ? rawChange.summary : undefined,
  };
}

function readRuntimeToolMessages(
  record: AgentMessageRecord,
  timestamp: number,
  orderedTimestamp: (base: number) => number,
): ChatMessage[] {
  const raw = record.metadata.runtimeToolEvents;
  if (!Array.isArray(raw)) return [];
  const messages: ChatMessage[] = [];
  const toolNames = new Map<string, string>();
  const hiddenToolUseIds = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (item.type === "tool_use_complete") {
      const toolUseId = typeof item.toolUseId === "string" ? item.toolUseId : "";
      const toolName = typeof item.toolName === "string" ? item.toolName : "";
      if (!toolUseId || !toolName) continue;
      if (isProjectFileRuntimeTool(toolName, item.input)) {
        hiddenToolUseIds.add(toolUseId);
        continue;
      }
      toolNames.set(toolUseId, toolName);
      messages.push({
        id: `${record.id}:tool:${toolUseId}`,
        role: "assistant",
        type: "tool_use",
        content: "",
        toolName,
        toolInput: item.input,
        timestamp: orderedTimestamp(timestamp),
      });
      continue;
    }
    if (item.type === "tool_result") {
      const toolUseId = typeof item.toolUseId === "string" ? item.toolUseId : "";
      if (!toolUseId) continue;
      if (hiddenToolUseIds.has(toolUseId)) continue;
      messages.push({
        id: `${record.id}:tool-result:${toolUseId}`,
        role: "assistant",
        type: "tool_result",
        content: typeof item.content === "string" ? item.content : "",
        toolName: toolNames.get(toolUseId),
        toolResult: typeof item.content === "string" ? item.content : "",
        toolResultContent: typeof item.content === "string" ? item.content : "",
        toolCompleted: true,
        timestamp: orderedTimestamp(timestamp),
      });
    }
  }
  return messages;
}

function isProjectFileRuntimeTool(toolName: string, input: unknown) {
  if (toolName !== "Read" && toolName !== "Write" && toolName !== "Edit") return false;
  if (!isRecord(input)) return false;
  return typeof input.file_path === "string" && input.file_path.length > 0;
}

function readPendingPermission(metadata: Record<string, unknown>): PermissionRequestData | undefined {
  const raw = metadata.pendingPermission;
  if (!isRecord(raw)) return undefined;
  if (raw.type !== "permission_request") return undefined;
  if (typeof raw.requestId !== "string") return undefined;
  if (typeof raw.toolName !== "string") return undefined;
  return {
    requestId: raw.requestId,
    toolName: raw.toolName,
    input: isRecord(raw.input) ? raw.input : {},
    description: typeof raw.description === "string" ? raw.description : undefined,
    toolUseId: typeof raw.toolUseId === "string" ? raw.toolUseId : undefined,
  };
}

function readResolvedPermission(metadata: Record<string, unknown>) {
  const raw = metadata.resolvedPermission;
  if (!isRecord(raw)) return undefined;
  if (typeof raw.requestId !== "string") return undefined;
  if (typeof raw.toolName !== "string") return undefined;
  return {
    requestId: raw.requestId,
    toolName: raw.toolName,
    input: raw.input,
    toolUseId: typeof raw.toolUseId === "string" ? raw.toolUseId : undefined,
  };
}

function readAskUserQuestions(input: Record<string, unknown>) {
  const raw = input.questions;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!isRecord(item)) return [];
    const question = typeof item.question === "string" ? item.question : "";
    if (!question) return [];
    const options = Array.isArray(item.options)
      ? item.options.flatMap((option) => {
        if (!isRecord(option)) return [];
        const label = typeof option.label === "string" ? option.label : "";
        if (!label) return [];
        return [{
          label,
          description: typeof option.description === "string" ? option.description : undefined,
        }];
      })
      : [];
    return [{
      question,
      header: typeof item.header === "string" ? item.header : undefined,
      options,
      multiSelect: item.multiSelect === true,
    }];
  });
}

function readLastPlanContent(metadata: Record<string, unknown>) {
  const raw = metadata.planContent;
  return typeof raw === "string" ? raw : "";
}

function readTokenicodeAttachments(metadata: Record<string, unknown>): MessageAttachment[] | undefined {
  const raw = metadata.attachments;
  if (!Array.isArray(raw)) return undefined;
  const attachments = raw.flatMap((value): MessageAttachment[] => {
    if (!isRecord(value)) return [];
    const name = typeof value.fileName === "string" ? value.fileName : "";
    const path = typeof value.url === "string" ? value.url : typeof value.path === "string" ? value.path : "";
    const kind = typeof value.kind === "string" ? value.kind : "";
    if (!name) return [];
    return [{ name, path, isImage: kind === "image", preview: kind === "image" ? path : undefined }];
  });
  return attachments.length > 0 ? attachments : undefined;
}

function normalizedTimestamp(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function readString(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function readMetadataString(metadata: Record<string, unknown>, key: string) {
  const value = metadata[key];
  return typeof value === "string" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

