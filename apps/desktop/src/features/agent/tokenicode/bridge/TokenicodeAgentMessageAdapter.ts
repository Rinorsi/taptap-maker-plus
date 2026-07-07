import type { AgentActionPreviewRecord, AgentMessageRecord } from "../../api";
import type { ChatMessage, MessageAttachment, PermissionRequestData } from "../upstream/stores/chatStore";

export function toTokenicodeChatMessages(records: AgentMessageRecord[], actionPreviews: AgentActionPreviewRecord[] = []): ChatMessage[] {
  const result: ChatMessage[] = [];
  const actionPreviewsById = new Map(actionPreviews.map((preview) => [preview.id, preview]));
  const toolMessagesByPreviewId = new Map<string, ChatMessage>();
  let timestampOffset = 0;
  const orderedTimestamp = (base: number) => {
    timestampOffset += 1;
    return base + timestampOffset / 1000;
  };
  for (const preview of actionPreviews) {
    const toolMessage = toActionPreviewToolMessage(preview, normalizedTimestamp(preview.createdAt));
    if (toolMessage) toolMessagesByPreviewId.set(preview.id, toolMessage);
  }
  for (const record of records) {
    if (isLegacyAgentControlSurfaceNotice(record)) continue;
    const timestamp = normalizedTimestamp(record.createdAt);
    if (record.role === "user") {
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

    const thinkingText = typeof record.metadata.thinkingText === "string" ? record.metadata.thinkingText.trim() : "";
    const permissionData = readPendingPermission(record.metadata);
    const resolvedPermission = readResolvedPermission(record.metadata);
    const displayContent = stripMakerAgentActionBlocks(record.content);
    const recordActionPreviewId = readMetadataString(record.metadata, "actionPreviewId");
    const linkedActionPreview = recordActionPreviewId ? actionPreviewsById.get(recordActionPreviewId) : undefined;
    if (linkedActionPreview && isAutoRenderedActionPreviewMessage(record.metadata, linkedActionPreview)) continue;
    const hasAssistantText = displayContent.length > 0 && !isExecutedFileActionMessage(record.metadata);
    if (thinkingText && hasAssistantText) {
      result.push({
        id: `${record.id}:thinking`,
        role: "assistant",
        type: "thinking",
        content: thinkingText,
        timestamp: orderedTimestamp(timestamp),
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
          timestamp: orderedTimestamp(timestamp),
          permissionData,
          interactionState: "pending",
          resolved: false,
          owner: {
            tabId: record.sessionId,
            stdinId: record.sessionId,
          },
        });
        result.push(...readRuntimeToolMessages(record, timestamp, orderedTimestamp));
        if (hasAssistantText) {
          result.push({
            id: record.id,
            role: "assistant",
            type: "text",
            content: displayContent,
            timestamp: orderedTimestamp(timestamp),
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
          timestamp: orderedTimestamp(timestamp),
          permissionData,
          interactionState: "pending",
          resolved: false,
        });
        result.push(...readRuntimeToolMessages(record, timestamp, orderedTimestamp));
        continue;
      }
      result.push({
        id: `${record.id}:permission:${permissionData.requestId}`,
        role: "assistant",
        type: "permission",
        content: permissionData.description ?? permissionData.toolName,
        timestamp: orderedTimestamp(timestamp),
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
        timestamp: orderedTimestamp(timestamp),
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
        timestamp: orderedTimestamp(timestamp),
        permissionData: {
          requestId: resolvedPermission.requestId,
          toolName: resolvedPermission.toolName,
          input: isRecord(resolvedPermission.input) ? resolvedPermission.input : {},
          toolUseId: resolvedPermission.toolUseId,
        },
        interactionState: "resolved",
        resolved: true,
      });
      result.push(...readRuntimeToolMessages(record, timestamp, orderedTimestamp));
      continue;
    }
    result.push(...readRuntimeToolMessages(record, timestamp, orderedTimestamp));
    if (hasAssistantText) {
      result.push({
        id: record.id,
        role: "assistant",
        type: "text",
        content: displayContent,
        timestamp: orderedTimestamp(timestamp),
        isPartial: record.metadata.runtimeStatus === "running",
      });
    }
  }

  const lastTimestamp = result.reduce((max, message) => Math.max(max, message.timestamp), 0);
  for (const preview of actionPreviews) {
    const toolMessage = toolMessagesByPreviewId.get(preview.id);
    if (toolMessage && preview.status !== "pending") result.push(toolMessage);
    if (preview.status !== "pending") continue;
    if (toolMessage) result.push({ ...toolMessage, id: `action-preview:${preview.id}:tool-preview`, timestamp: orderedTimestamp(lastTimestamp || normalizedTimestamp(preview.createdAt)) });
    result.push({
      id: `action-preview:${preview.id}:permission`,
      role: "assistant",
      type: "permission",
      content: preview.summary || preview.title,
      timestamp: orderedTimestamp(lastTimestamp || normalizedTimestamp(preview.createdAt)),
      permissionTool: preview.toolName ?? preview.actionKind,
      permissionDescription: preview.title,
      permissionData: {
        requestId: `action-preview:${preview.id}`,
        toolName: preview.toolName ?? preview.actionKind,
        input: {
          actionKind: preview.actionKind,
          title: preview.title,
          summary: preview.summary,
          args: preview.args,
          affectedPaths: preview.affectedPaths,
          riskLevel: preview.riskLevel,
          expectedCostText: preview.expectedCostText,
          expectedDurationText: preview.expectedDurationText,
        },
      },
      interactionState: "pending",
      resolved: false,
    });
  }

  return result.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
}

function isLegacyAgentControlSurfaceNotice(record: AgentMessageRecord) {
  return record.role === "system"
    && record.metadata.phase === "phase-6-stage-1"
    && record.content === "Agent 控制面已创建。当前阶段为 Phase 6 Stage 1：只读上下文、会话记录和动作预览，不自动执行。";
}
const MAKER_AGENT_ACTION_BLOCK_RE = /MAKER_AGENT_ACTIONS\s*```json\s*[\s\S]*?```/gi;

function stripMakerAgentActionBlocks(content: string) {
  return content.replace(MAKER_AGENT_ACTION_BLOCK_RE, "").trim();
}

function isExecutedFileActionMessage(metadata: Record<string, unknown>) {
  if (metadata.executed !== true) return false;
  return metadata.actionKind === "file_create"
    || metadata.actionKind === "file_write"
    || metadata.actionKind === "file_edit";
}

function isAutoRenderedActionPreviewMessage(metadata: Record<string, unknown>, preview: AgentActionPreviewRecord) {
  if (preview.status === "pending") return false;
  if (metadata.actionKind !== preview.actionKind) return false;
  if (preview.actionKind === "file_create" || preview.actionKind === "file_write" || preview.actionKind === "file_edit" || preview.actionKind === "file_read") {
    return true;
  }
  return false;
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
      toolResultContent: preview.status === "executed" ? preview.summary : undefined,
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
      toolResultContent: preview.status === "executed" ? preview.summary : undefined,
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
      toolResultContent: preview.status === "executed" ? preview.summary : undefined,
      timestamp,
    };
  }

  return undefined;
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
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (item.type === "tool_use_complete") {
      const toolUseId = typeof item.toolUseId === "string" ? item.toolUseId : "";
      const toolName = typeof item.toolName === "string" ? item.toolName : "";
      if (!toolUseId || !toolName) continue;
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

