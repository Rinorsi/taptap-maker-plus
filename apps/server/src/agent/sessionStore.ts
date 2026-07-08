import {
  addAgentMessage,
  archiveAgentSession,
  createAgentSession,
  decideAgentActionPreview,
  getAgentSession,
  ensureAgentConversationSummaries,
  getAgentMessage,
  listAgentConversationSummaries,
  listAgentActionPreviews,
  listAgentContextSnapshots,
  listAgentMessageIndex,
  listAgentMessagesPage,
  listAgentMessages,
  listAgentSessions,
  saveAgentContextSnapshot,
  truncateAgentMessagesFrom,
  updateAgentMessage,
  updateAgentSession
} from "./sessionRepository.js";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createAgentSessionActionPreview, executeAgentSessionActionPreview, getAllowedMakerToolSchema, type AgentActionKind } from "./actionExecutor.js";
import { buildAgentContext, type BuildAgentContextInput } from "./contextBuilder.js";
import { compressAgentContext } from "./contextCompressor.js";
import { getAgentRuntimeStatus } from "./agentRuntimeStatus.js";
import { runAgentRuntime } from "./agentRuntimeBridge.js";
import { config } from "../lib/config.js";
import { getProject } from "../lib/db.js";
import type { AgentActionPreviewRecord, AgentMessageAttachmentInput, AgentMessageAttachmentKind, AgentMessageAttachmentRecord, AgentMessageReferenceInput, AgentMessageRecord, AgentMode, AgentPageState } from "../types.js";
import { createInitialHarnessTurn, type AgentEvidenceItem, type AgentHarnessAction, type AgentTimelineEvent } from "./harnessTypes.js";
import { parseHarnessActions, stripHarnessActionBlock } from "./harnessActionParser.js";
import type { AgentRuntimeEvent } from "./agentRuntimeTypes.js";
import { emitAgentSessionEvent } from "./sessionEvents.js";


function runtimeErrorRawMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  return [raw, cause].filter(Boolean).join(" · ");
}

function formatRuntimeFailureDetail(error: unknown) {
  const detail = runtimeErrorRawMessage(error).trim() || "未知错误";
  if (/fetch failed|failed to fetch|networkerror/i.test(detail)) {
    return [
      "原因：模型服务连接失败（fetch failed）。",
      "",
      "请检查：",
      "1. 设置里的 Base URL 是否是 API 根路径，通常以 /v1 结尾。",
      "2. 当前 API 协议是否匹配服务能力；不支持 Responses 时切到 Chat。",
      "3. API Key、网络、代理或中转站服务是否可用。",
      "",
      `原始错误：${detail}`
    ].join("\n");
  }
  return `原因：${detail}`;
}

function formatRuntimeFailureMessage(error: unknown) {
  const detail = formatRuntimeFailureDetail(error);
  return [
    "这次 Agent 运行失败了。",
    "",
    detail
  ].join("\n");
}

function runtimeFailureMetadata(error: unknown) {
  return {
    runtimeError: true,
    runtimeStatus: "failed",
    runtimeStage: "Agent 运行失败",
    errorMessage: formatRuntimeFailureDetail(error),
    rawErrorMessage: runtimeErrorRawMessage(error),
    errorName: error instanceof Error ? error.name : undefined
  };
}

function isAgentRuntimeAbort(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return true;
  if (error && typeof error === "object" && "isCanceled" in error && (error as { isCanceled?: unknown }).isCanceled === true) return true;
  return false;
}

function formatRuntimeCanceledMessage() {
  return [
    "已停止生成。",
    "",
    "这次回复被手动中止，前面的用户消息和附件已经保留；你可以编辑后重新发送，或直接重试。"
  ].join("\n");
}

function buildHarnessVisibleContent(input: {
  runtimeContent: string;
  gateErrors: string[];
  actionPreviewIds: string[];
}) {
  const baseContent = stripAssistantWrittenFileDiff(stripHarnessActionBlock(input.runtimeContent)).trim();
  if (input.gateErrors.length) {
    return [
      "我还不能生成动作预览。",
      ...input.gateErrors
    ].join("\n");
  }
  if (input.actionPreviewIds.length) {
    const previewNotice = "已生成动作预览，尚未执行；请确认后执行。";
    return baseContent ? [baseContent, "", previewNotice].join("\n") : previewNotice;
  }
  return baseContent || "Agent 没有返回可显示内容。";
}

function looksLikeAssistantWrittenFileDiff(content: string) {
  return /(^|\n)\s*预期\s*diff\s*[:：]?/i.test(content)
    || /```diff[\s\S]*?```/i.test(content)
    || /(^|\n)--- a\/[^\n]+\n\+\+\+ b\/[^\n]+/.test(content);
}

function looksLikePromisedFileActionWithoutAction(content: string) {
  const text = stripHarnessActionBlock(content);
  return /(实际|直接|现在|这次|马上|继续)?\s*(发|执行|调用|生成|创建)\s*(一个|一次|真正的)?[^。\n]{0,24}`?(file_edit|file_write|file_create)`?/i.test(text)
    || /`?(file_edit|file_write|file_create)`?[^。\n]{0,24}(动作|修改|改写|覆盖|新增|追加|执行|调用)/i.test(text)
    || /(直接|现在|这次|马上|继续).{0,30}(修改|改写|覆盖|新增|追加).{0,30}(文件|文档|test\.md|\.md|\.lua|\.ts|\.tsx)/i.test(text);
}

function isMissingFileActionReply(content: string, actionRequests: AgentHarnessAction[]) {
  return actionRequests.length === 0
    && (looksLikeAssistantWrittenFileDiff(content) || looksLikePromisedFileActionWithoutAction(content));
}

function buildMissingFileActionRepairMessage(input: {
  sessionId: string;
  userMessage: AgentMessageRecord;
  rejectedContent: string;
}): AgentMessageRecord {
  const now = new Date().toISOString();
  return {
    id: `${input.userMessage.id}:file-action-repair`,
    sessionId: input.sessionId,
    role: "user",
    content: [
      "系统拦截了上一条回复：用户要求修改文件，但你只写了说明、承诺、预期 diff，或没有发送 MAKER_AGENT_ACTIONS 文件动作，所以没有任何文件被修改。",
      "",
      "现在必须重新回复最新用户请求，并且只返回可执行动作块；不要解释，不要写 markdown diff，不要说“我会执行”。",
      "如果要修改文件，必须返回 MAKER_AGENT_ACTIONS JSON，actionKind 只能使用 file_edit、file_write 或 file_create 中合适的一种。",
      "如果确实缺少精确 oldText 或目标文件内容，才可以返回 file_read 动作读取缺失文件；不要重复读取已经有证据的文件。",
      "",
      `最新用户请求：${input.userMessage.content}`,
      "",
      "被拦截的上一条回复：",
      stripHarnessActionBlock(input.rejectedContent).slice(0, 2000)
    ].join("\n"),
    createdAt: now,
    contextSnapshotId: input.userMessage.contextSnapshotId,
    metadata: {
      synthetic: true,
      repairForMessageId: input.userMessage.id,
      repairReason: "missing_file_action"
    }
  };
}

function stripAssistantWrittenFileDiff(content: string) {
  return content
    .replace(/(^|\n)\s*预期\s*diff\s*[:：]?\s*```diff[\s\S]*?```/gi, "\n")
    .replace(/```diff[\s\S]*?```/gi, "")
    .replace(/(^|\n)\s*预期\s*diff\s*[:：]?[\s\S]*?(?=\n\s*MAKER_AGENT_ACTIONS|\n{2,}\S|$)/gi, "\n")
    .replace(/(^|\n)--- a\/[^\n]+\n\+\+\+ b\/[^\n]+[\s\S]*?(?=\n\s*MAKER_AGENT_ACTIONS|\n{2,}\S|$)/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function runtimeCanceledMetadata() {
  return {
    runtimeCanceled: true,
    runtimeStatus: "canceled"
  };
}
function toCompatPiStatus(connected: boolean) {
  return {
    connected,
    integrationMode: "rpc" as const,
    packageName: "@openai/codex",
    sdkPreferred: false,
    rpcFallbackAvailable: true
  };
}

const MAX_AGENT_ATTACHMENTS_PER_MESSAGE = 8;
const MAX_AGENT_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MAX_AGENT_PATH_ATTACHMENT_BYTES = 64 * 1024 * 1024;
const MAX_AGENT_ATTACHMENT_TEXT_PREVIEW_CHARS = 4000;

function attachmentKind(mimeType: string, fileName: string): AgentMessageAttachmentKind {
  const normalizedMimeType = mimeType.toLowerCase();
  const extension = path.extname(fileName).toLowerCase();
  if (normalizedMimeType.startsWith("image/")) return "image";
  if (
    normalizedMimeType.startsWith("text/") ||
    ["application/json", "application/javascript", "application/xml"].includes(normalizedMimeType) ||
    [".txt", ".md", ".markdown", ".json", ".log", ".csv", ".xml", ".yaml", ".yml", ".lua", ".js", ".ts", ".tsx", ".jsx", ".css", ".html"].includes(extension)
  ) return "text";
  return "file";
}

function sanitizeAttachmentFileName(fileName: string) {
  return path.basename(fileName).replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").trim().slice(0, 160) || "attachment";
}

function decodeAttachmentDataUrl(dataUrl: string) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("附件 dataUrl 格式无效。");
  const encoded = match[3] ?? "";
  if (match[2]) return Buffer.from(encoded, "base64");
  return Buffer.from(decodeURIComponent(encoded), "utf8");
}

function normalizeResolvedPath(filePath: string) {
  const resolved = path.resolve(filePath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isPathInsideRoot(filePath: string, rootPath: string) {
  const normalizedPath = normalizeResolvedPath(filePath);
  const normalizedRoot = normalizeResolvedPath(rootPath);
  return normalizedPath === normalizedRoot || normalizedPath.startsWith(normalizedRoot + path.sep);
}

function existingAllowedAttachmentRoots(projectId?: string) {
  const roots = [config.workspaceRoot, config.dataDir, config.makerProjectsRoot];
  const project = projectId ? getProject(projectId) : undefined;
  if (project?.rootPath) roots.push(project.rootPath);
  return roots.flatMap((rootPath) => {
    try {
      return fs.existsSync(rootPath) ? [fs.realpathSync(rootPath)] : [];
    } catch {
      return [];
    }
  });
}

function readAttachmentPathBuffer(attachment: AgentMessageAttachmentInput, projectId?: string) {
  const sourcePath = attachment.path?.trim();
  if (!sourcePath) throw new Error(`附件 ${attachment.fileName} 缺少文件路径。`);
  if (!path.isAbsolute(sourcePath)) throw new Error(`附件 ${attachment.fileName} 必须使用绝对路径。`);
  const resolvedPath = path.resolve(sourcePath);
  let realPath: string;
  let stat: fs.Stats;
  try {
    realPath = fs.realpathSync(resolvedPath);
    stat = fs.statSync(realPath);
  } catch {
    throw new Error(`附件 ${attachment.fileName} 路径不存在。`);
  }
  if (!stat.isFile()) throw new Error(`附件 ${attachment.fileName} 不是文件。`);
  const allowedRoots = existingAllowedAttachmentRoots(projectId);
  if (!allowedRoots.some((rootPath) => isPathInsideRoot(realPath, rootPath))) {
    throw new Error(`附件 ${attachment.fileName} 不在允许的项目或工作区目录内。`);
  }
  if (stat.size > MAX_AGENT_PATH_ATTACHMENT_BYTES) {
    throw new Error(`附件 ${attachment.fileName} 超过 ${Math.floor(MAX_AGENT_PATH_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
  }
  return fs.readFileSync(realPath);
}

function readAttachmentInputBuffer(attachment: AgentMessageAttachmentInput, projectId?: string) {
  if (attachment.dataUrl) return decodeAttachmentDataUrl(attachment.dataUrl);
  return readAttachmentPathBuffer(attachment, projectId);
}

function buildAttachmentTextPreview(kind: AgentMessageAttachmentKind, buffer: Buffer) {
  if (kind !== "text") return {};
  const text = buffer.toString("utf8").replace(/\u0000/g, "").trim();
  if (!text) return {};
  return {
    textPreview: text.slice(0, MAX_AGENT_ATTACHMENT_TEXT_PREVIEW_CHARS),
    textTruncated: text.length > MAX_AGENT_ATTACHMENT_TEXT_PREVIEW_CHARS
  };
}

function saveAgentMessageAttachments(sessionId: string, attachments?: AgentMessageAttachmentInput[], projectId?: string): AgentMessageAttachmentRecord[] {
  if (!attachments?.length) return [];
  if (attachments.length > MAX_AGENT_ATTACHMENTS_PER_MESSAGE) {
    throw new Error(`单条消息最多支持 ${MAX_AGENT_ATTACHMENTS_PER_MESSAGE} 个附件。`);
  }
  const now = new Date().toISOString();
  const sessionDir = path.join(config.dataDir, "agent-attachments", sessionId);
  fs.mkdirSync(sessionDir, { recursive: true });
  return attachments.map((attachment) => {
    const fileName = sanitizeAttachmentFileName(attachment.fileName);
    const mimeType = attachment.mimeType.trim() || "application/octet-stream";
    const buffer = readAttachmentInputBuffer(attachment, projectId);
    const maxBytes = attachment.path ? MAX_AGENT_PATH_ATTACHMENT_BYTES : MAX_AGENT_ATTACHMENT_BYTES;
    if (buffer.byteLength > maxBytes) {
      throw new Error(`附件 ${fileName} 超过 ${Math.floor(maxBytes / 1024 / 1024)} MB 限制。`);
    }
    if (attachment.sizeBytes > maxBytes) {
      throw new Error(`附件 ${fileName} 超过 ${Math.floor(maxBytes / 1024 / 1024)} MB 限制。`);
    }
    const id = randomUUID();
    const diskName = `${id}-${fileName}`;
    const kind = attachmentKind(mimeType, fileName);
    const textPreview = buildAttachmentTextPreview(kind, buffer);
    fs.writeFileSync(path.join(sessionDir, diskName), buffer);
    return {
      id,
      fileName,
      mimeType,
      sizeBytes: buffer.byteLength,
      kind,
      url: `/api/agent/sessions/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(diskName)}`,
      ...textPreview,
      createdAt: now
    };
  });
}

function readAttachmentRecords(metadata: Record<string, unknown>): AgentMessageAttachmentRecord[] {
  const raw = metadata.attachments;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.fileName !== "string" || typeof record.url !== "string") return [];
    return [{
      id: record.id,
      fileName: record.fileName,
      mimeType: typeof record.mimeType === "string" ? record.mimeType : "application/octet-stream",
      sizeBytes: typeof record.sizeBytes === "number" ? record.sizeBytes : 0,
      kind: record.kind === "image" || record.kind === "text" || record.kind === "file" ? record.kind : "file",
      url: record.url,
      textPreview: typeof record.textPreview === "string" ? record.textPreview : undefined,
      textTruncated: record.textTruncated === true,
      createdAt: typeof record.createdAt === "string" ? record.createdAt : ""
    }];
  });
}

function cloneAgentMessageAttachments(sessionId: string, sourceMessageId?: string): AgentMessageAttachmentRecord[] {
  if (!sourceMessageId) return [];
  const sourceMessage = getAgentMessage(sessionId, sourceMessageId);
  if (!sourceMessage) throw new Error("找不到要重发附件的原消息。");
  const sourceAttachments = readAttachmentRecords(sourceMessage.metadata);
  if (!sourceAttachments.length) return [];
  const now = new Date().toISOString();
  const sessionDir = path.join(config.dataDir, "agent-attachments", sessionId);
  const resolvedSessionDir = path.resolve(sessionDir);
  fs.mkdirSync(sessionDir, { recursive: true });
  return sourceAttachments.map((attachment) => {
    const marker = "/attachments/";
    const markerIndex = attachment.url.lastIndexOf(marker);
    if (markerIndex < 0) throw new Error(`附件 ${attachment.fileName} 缺少可复用文件引用。`);
    const sourceDiskName = path.basename(decodeURIComponent(attachment.url.slice(markerIndex + marker.length)));
    const sourcePath = path.resolve(path.join(sessionDir, sourceDiskName));
    if (!sourcePath.startsWith(resolvedSessionDir + path.sep) || !fs.existsSync(sourcePath)) {
      throw new Error(`附件 ${attachment.fileName} 原文件不存在，无法重发。`);
    }
    const id = randomUUID();
    const fileName = sanitizeAttachmentFileName(attachment.fileName);
    const diskName = `${id}-${fileName}`;
    const targetPath = path.join(sessionDir, diskName);
    fs.copyFileSync(sourcePath, targetPath);
    const sizeBytes = fs.statSync(targetPath).size;
    return {
      id,
      fileName,
      mimeType: attachment.mimeType,
      sizeBytes,
      kind: attachment.kind,
      url: `/api/agent/sessions/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(diskName)}`,
      textPreview: attachment.textPreview,
      textTruncated: attachment.textTruncated,
      createdAt: now
    };
  });
}

function buildContinueSourceContext(sessionId: string, sourceMessageId: string) {
  const sourceMessage = getAgentMessage(sessionId, sourceMessageId);
  if (!sourceMessage) {
    throw new Error(`继续生成来源消息不存在：${sourceMessageId}`);
  }
  if (sourceMessage.role !== "assistant") {
    throw new Error(`继续生成来源必须是 assistant 消息：${sourceMessageId}`);
  }
  const sourceContent = sourceMessage.content.trim();
  const maxLength = 6000;
  return {
    continueSourceMessageId: sourceMessage.id,
    continueSourceCreatedAt: sourceMessage.createdAt,
    continueSourceContent: sourceContent.slice(0, maxLength),
    continueSourceContentTruncated: sourceContent.length > maxLength,
    continueSourceRuntimeCanceled: sourceMessage.metadata.runtimeCanceled === true || sourceMessage.metadata.runtimeStatus === "canceled"
  };
}

export async function getAgentControlSurface() {
  const sessions = listAgentSessions();
  const activeSession = sessions[0];
  const runtime = await getAgentRuntimeStatus(activeSession?.projectId);
  return {
    sessions,
    activeSession,
    messages: activeSession ? listAgentMessages(activeSession.id) : [],
    messagePage: activeSession ? listAgentMessagesPage({ sessionId: activeSession.id }) : undefined,
    messageIndex: activeSession ? listAgentMessageIndex(activeSession.id) : undefined,
    contextSnapshots: activeSession ? listAgentContextSnapshots(activeSession.id) : [],
    actionPreviews: activeSession ? listAgentActionPreviews(activeSession.id) : [],
    runtime,
    pi: toCompatPiStatus(runtime.ready)
  };
}

export async function startAgentSession(input: { title?: string; mode?: AgentMode; projectId?: string }) {
  const session = createAgentSession(input);
  addAgentMessage({
    sessionId: session.id,
    role: "system",
    content: "Agent 控制面已创建。当前阶段为 Phase 6 Stage 1：只读上下文、会话记录和动作预览，不自动执行。",
    metadata: { phase: "phase-6-stage-1" }
  });
  return {
    session,
    messages: listAgentMessages(session.id),
    messagePage: listAgentMessagesPage({ sessionId: session.id }),
    messageIndex: listAgentMessageIndex(session.id),
    contextSnapshots: listAgentContextSnapshots(session.id),
    actionPreviews: listAgentActionPreviews(session.id),
    runtime: await getAgentRuntimeStatus(session.projectId),
    pi: toCompatPiStatus(false)
  };
}

export async function readAgentSession(sessionId: string) {
  const session = getAgentSession(sessionId);
  if (!session) return undefined;
  return {
    session,
    messages: listAgentMessages(session.id),
    messagePage: listAgentMessagesPage({ sessionId: session.id }),
    messageIndex: listAgentMessageIndex(session.id),
    contextSnapshots: listAgentContextSnapshots(session.id),
    actionPreviews: listAgentActionPreviews(session.id),
    runtime: await getAgentRuntimeStatus(session.projectId),
    pi: toCompatPiStatus(false)
  };
}

export function readCompressedAgentContext(sessionId: string) {
  const session = getAgentSession(sessionId);
  if (!session) return undefined;
  const snapshots = listAgentContextSnapshots(session.id);
  const context = snapshots[0]?.snapshot ?? buildAgentContext({ projectId: session.projectId });
  const messages = listAgentMessages(session.id);
  const summaries = ensureAgentConversationSummaries(session.id);
  return {
    compressedContext: compressAgentContext(context, messages, summaries),
    sourceSnapshotId: snapshots[0]?.id
  };
}

export async function reviseAgentSession(input: { id: string; title?: string; mode?: AgentMode; projectId?: string | null }) {
  const session = updateAgentSession(input);
  if (!session) return undefined;
  return readAgentSession(session.id);
}

export function removeAgentSession(sessionId: string) {
  return archiveAgentSession(sessionId);
}

export async function decideAgentSessionActionPreview(input: {
  sessionId: string;
  previewId: string;
  decision: "approved" | "rejected";
  reason?: string;
}) {
  const preview = decideAgentActionPreview({
    id: input.previewId,
    decision: input.decision,
    reason: input.reason
  });
  if (!preview || preview.sessionId !== input.sessionId) return undefined;
  addAgentMessage({
    sessionId: input.sessionId,
    role: "system",
    content: input.decision === "approved"
      ? `动作预览已审批：${preview.title}。当前阶段只记录审批结果，不自动执行。`
      : `动作预览已拒绝：${preview.title}。`,
    metadata: {
      actionPreviewId: preview.id,
      decision: input.decision,
      reason: input.reason
    }
  });
  return readAgentSession(input.sessionId);
}

export async function createAgentSessionAction(input: {
  sessionId: string;
  actionKind: AgentActionKind;
  projectId?: string;
  args?: Record<string, unknown>;
}) {
  const session = getAgentSession(input.sessionId);
  if (!session) return undefined;
  const preview = createAgentSessionActionPreview({
    sessionId: session.id,
    projectId: input.projectId ?? session.projectId,
    actionKind: input.actionKind,
    args: input.args
  });
  if (shouldAutoExecuteProjectFileAction(preview.actionKind)) {
    return autoExecuteProjectFilePreview(session.id, preview);
  }
  emitAgentSessionEvent({ type: "action_preview_upsert", sessionId: session.id, preview });
  const message = addAgentMessage({
    sessionId: session.id,
    role: "system",
    content: `已创建动作预览：${preview.title}。请先审批，审批后再手动执行。`,
    metadata: {
      actionPreviewId: preview.id,
      actionKind: preview.actionKind,
      requiresApprovalBeforeExecution: true
    }
  });
  emitAgentSessionEvent({ type: "message_upsert", sessionId: session.id, message });
  return readAgentSession(session.id);
}

export async function executeAgentSessionAction(input: {
  sessionId: string;
  previewId: string;
}) {
  const result = await executeAgentSessionActionPreview(input);
  if (!result) return undefined;
  const now = new Date().toISOString();
  const timelineEvents = buildActionExecutionTimeline(result.preview, result.outputText, result.data);
  const evidenceBundle = {
    generatedAt: now,
    projectId: result.preview.projectId,
    items: [
      {
        source: result.preview.actionKind === "maker_build" ? "build" as const : result.preview.actionKind === "maker_tool_call" ? "tool_call" as const : result.preview.actionKind.startsWith("file_") ? "file" as const : "action_preview" as const,
        time: now,
        projectId: result.preview.projectId,
        actionId: result.preview.id,
        kind: result.preview.actionKind,
        summary: result.preview.title,
        rawRef: result.preview.toolName,
        verified: true
      }
    ],
    unverified: result.preview.actionKind === "maker_build" ? [] : ["预览交互未验证"]
  };
  const message = addAgentMessage({
    sessionId: input.sessionId,
    role: "assistant",
    content: `动作已执行：${result.preview.title}\n\n${result.outputText}`.trim(),
    metadata: {
      actionPreviewId: result.preview.id,
      actionKind: result.preview.actionKind,
      executed: true,
      result: result.data,
      timelineEvents,
      evidenceBundle
    }
  });
  emitAgentSessionEvent({ type: "action_preview_upsert", sessionId: input.sessionId, preview: result.preview });
  emitAgentSessionEvent({ type: "message_upsert", sessionId: input.sessionId, message });
  return readAgentSession(input.sessionId);
}

function buildActionExecutionTimeline(preview: { id: string; actionKind: string; toolName?: string; title: string; affectedPaths: string[] }, outputText: string, data: Record<string, unknown>): AgentTimelineEvent[] {
  const validationEvent: AgentTimelineEvent = {
    type: "validation",
    id: `${preview.id}:validation`,
    status: preview.actionKind === "maker_build" ? "success" : "paused",
    title: preview.actionKind === "maker_build" ? "构建与日志验证" : "执行后验证",
    summary: preview.actionKind === "maker_build" ? "已读取构建日志和 runtime 日志摘要" : "仍需预览或用户确认"
  };
  const finalReportEvent: AgentTimelineEvent = {
    type: "final_report",
    id: `${preview.id}:final_report`,
    status: "success",
    title: "完成检查",
    summary: preview.actionKind === "maker_build" ? "动作已执行，构建日志已进入证据包" : "动作已执行，未验证项已标记",
    detail: outputText.slice(0, 4000)
  };
  if (preview.actionKind === "maker_tool_call" || preview.actionKind === "maker_build") {
    return [{
      type: "tool",
      id: preview.id,
      status: "success",
      toolName: preview.toolName ?? preview.actionKind,
      serverName: "maker",
      inputSummary: preview.title,
      outputSummary: outputText.split("\n").find(Boolean),
      raw: JSON.stringify(data, null, 2).slice(0, 12_000)
    }, validationEvent, finalReportEvent];
  }
  if (preview.actionKind === "file_create" || preview.actionKind === "file_write" || preview.actionKind === "file_edit") {
    const change = data.change && typeof data.change === "object" ? data.change as Record<string, unknown> : undefined;
    const relativePath = typeof change?.relativePath === "string" ? change.relativePath : preview.affectedPaths[0] ?? "";
    const status = change?.status === "added" ? "added" : "modified";
    return [{
      type: "fileChange",
      id: preview.id,
      status: "success",
      title: preview.title,
      files: relativePath ? [{ path: relativePath, status }] : [],
      diff: typeof change?.diff === "string" ? change.diff : undefined
    }, validationEvent, finalReportEvent];
  }
  return [{
    type: preview.actionKind.startsWith("file_") ? "file" : "approval",
    id: preview.id,
    status: "success",
    ...(preview.actionKind.startsWith("file_")
      ? { action: preview.actionKind === "file_search" ? "search" : "read", path: preview.affectedPaths[0] ?? ".", detail: outputText.slice(0, 240) }
      : { title: preview.title, detail: outputText.slice(0, 240) })
  } as AgentTimelineEvent, validationEvent, finalReportEvent];
}

export async function appendUserAgentMessage(input: {
  sessionId: string;
  content: string;
  projectId?: string;
  page?: AgentPageState;
  attachments?: AgentMessageAttachmentInput[];
  attachmentSourceMessageId?: string;
  continueSourceMessageId?: string;
  replaceFromMessageId?: string;
  references?: AgentMessageReferenceInput[];
  contextInput?: BuildAgentContextInput;
  signal?: AbortSignal;
}): Promise<{ userMessage: AgentMessageRecord; assistantMessage: AgentMessageRecord; contextSnapshotId: string } | undefined> {
  const session = getAgentSession(input.sessionId);
  if (!session) return undefined;
  if (input.replaceFromMessageId) {
    const sourceMessage = getAgentMessage(session.id, input.replaceFromMessageId);
    if (!sourceMessage || sourceMessage.role !== "user") {
      throw new Error("找不到要重发的用户消息。");
    }
  }
  const clonedAttachments = cloneAgentMessageAttachments(session.id, input.attachmentSourceMessageId);
  if (input.replaceFromMessageId) {
    const removedMessageIds = truncateAgentMessagesFrom(session.id, input.replaceFromMessageId);
    removedMessageIds.forEach((messageId) => emitAgentSessionEvent({ type: "message_remove", sessionId: session.id, messageId }));
  }

  const snapshot = buildAgentContext({
    projectId: input.contextInput?.projectId ?? input.projectId ?? session.projectId,
    page: input.contextInput?.page ?? input.page ?? {}
  });
  const contextRecord = saveAgentContextSnapshot({
    sessionId: session.id,
    projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
    snapshot
  });
  if (clonedAttachments.length + (input.attachments?.length ?? 0) > MAX_AGENT_ATTACHMENTS_PER_MESSAGE) {
    throw new Error(`单条消息最多支持 ${MAX_AGENT_ATTACHMENTS_PER_MESSAGE} 个附件。`);
  }
  const attachments = [
    ...clonedAttachments,
    ...saveAgentMessageAttachments(session.id, input.attachments, input.projectId ?? session.projectId)
  ];
  const references = input.references ?? [];
  const continueContext = input.continueSourceMessageId
    ? buildContinueSourceContext(session.id, input.continueSourceMessageId)
    : undefined;
  const harnessTurn = createInitialHarnessTurn({
    sessionId: session.id,
    context: snapshot,
    attachments
  });
  const userMessage = addAgentMessage({
    sessionId: session.id,
    role: "user",
    content: input.content,
    contextSnapshotId: contextRecord.id,
    metadata: {
      mode: session.mode,
      projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
      counts: snapshot.counts,
      attachments,
      references,
      ...(continueContext ?? {})
    }
  });
  emitAgentSessionEvent({ type: "message_upsert", sessionId: session.id, message: userMessage });
  const assistantPendingMessage = addAgentMessage({
    sessionId: session.id,
    role: "assistant",
    content: "",
    contextSnapshotId: contextRecord.id,
    metadata: {
      runtimeStatus: "running",
      runtimeStage: "Agent 正在思考",
      runtimeTurnUserMessageId: userMessage.id,
      runtimeTurnUserCreatedAt: userMessage.createdAt,
      projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
      timelineEvents: harnessTurn.timelineEvents,
      evidenceBundle: harnessTurn.evidenceBundle,
      requiresApprovalBeforeExecution: session.mode !== "execute"
    }
  });
  emitAgentSessionEvent({ type: "message_upsert", sessionId: session.id, message: assistantPendingMessage });
  const runtimeMessages = listAgentMessages(session.id).filter((message) => message.id !== assistantPendingMessage.id);
  const conversationSummaries = ensureAgentConversationSummaries(session.id);
  let streamedContent = "";
  let streamedThinking = "";
  let runtimeToolEvents: AgentRuntimeEvent[] = [];
  let suppressNextGenericThinkingStatus = false;
  const updatePendingAssistant = (input: { content?: string; metadata?: Record<string, unknown> }) => {
    const updated = updateAgentMessage({
      sessionId: session.id,
      messageId: assistantPendingMessage.id,
      content: input.content,
      metadata: {
        ...assistantPendingMessage.metadata,
        ...input.metadata
      }
    });
    if (updated) emitAgentSessionEvent({ type: "message_upsert", sessionId: session.id, message: updated });
    return updated;
  };
  const onRuntimeEvent = async (event: AgentRuntimeEvent) => {
    const now = new Date().toISOString();
    const appendRuntimeToolEvent = (toolEvent: AgentRuntimeEvent) => {
      runtimeToolEvents = [...runtimeToolEvents, toolEvent];
      return runtimeToolEvents;
    };
    if (event.type === "status") {
      if (suppressNextGenericThinkingStatus && event.state === "thinking" && event.verb === "Thinking") {
        suppressNextGenericThinkingStatus = false;
        return;
      }
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          runtimeStatus: event.state === "idle" ? "success" : "running",
          runtimeStage: event.verb || (event.state === "streaming" ? "Agent 正在输出" : "Agent 正在思考"),
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking
        }
      });
      emitAgentSessionEvent({ type: "status", sessionId: session.id, state: event.state, verb: event.verb });
      return;
    }
    if (event.type === "content_delta" && event.text) {
      streamedContent += event.text;
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          runtimeStatus: "running",
          runtimeStage: "Agent 正在输出",
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking
        }
      });
      emitAgentSessionEvent({ type: "status", sessionId: session.id, state: "streaming" });
      return;
    }
    if (event.type === "thinking") {
      streamedThinking += event.text;
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          runtimeStatus: "running",
          runtimeStage: "Agent 正在思考",
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking
        }
      });
      return;
    }
    if (event.type === "tool_use_complete") {
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          runtimeStatus: "running",
          runtimeStage: `${event.toolName} 正在执行`,
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking,
          runtimeToolEvents: appendRuntimeToolEvent(event)
        }
      });
      emitAgentSessionEvent({ type: "status", sessionId: session.id, state: "tool_executing", verb: event.toolName });
      return;
    }
    if (event.type === "tool_result") {
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          runtimeStatus: "running",
          runtimeStage: "工具执行完成",
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking,
          runtimeToolEvents: appendRuntimeToolEvent(event)
        }
      });
      return;
    }
    if (event.type === "permission_request") {
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          runtimeStatus: "running",
          runtimeStage: "等待用户确认",
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking,
          pendingPermission: event
        }
      });
      emitAgentSessionEvent({ type: "status", sessionId: session.id, state: "permission_pending", verb: event.toolName });
      return;
    }
    if (event.type === "metadata") {
      updatePendingAssistant({
        content: streamedContent,
        metadata: {
          ...event.metadata,
          runtimeStatus: "running",
          runtimeUpdatedAt: now,
          thinkingText: streamedThinking
        }
      });
    }
  };
  try {
    let runtimeReply = await runAgentRuntimeWithReconnect({
      run: () => runAgentRuntime({
        sessionId: session.id,
        context: snapshot,
        messages: runtimeMessages,
        conversationSummaries,
        projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
        signal: input.signal,
        onEvent: onRuntimeEvent
      }),
      sessionId: session.id,
      assistantMessageId: assistantPendingMessage.id,
      updatePendingAssistant,
      signal: input.signal,
      onBeforeRetry: () => {
        suppressNextGenericThinkingStatus = true;
      }
    });
    let actionRequests = parseHarnessActions(runtimeReply.content);
    let repairedMissingFileAction = false;
    if (isMissingFileActionReply(runtimeReply.content, actionRequests)) {
      repairedMissingFileAction = true;
      streamedContent = "";
      updatePendingAssistant({
        content: "",
        metadata: {
          runtimeStatus: "running",
          runtimeStage: "正在重新生成真实文件动作",
          runtimeUpdatedAt: new Date().toISOString(),
          runtimeRepairAttempt: 1,
          runtimeRepairReason: "missing_file_action"
        }
      });
      emitAgentSessionEvent({ type: "status", sessionId: session.id, state: "thinking", verb: "正在重新生成真实文件动作" });
      const repairMessage = buildMissingFileActionRepairMessage({
        sessionId: session.id,
        userMessage,
        rejectedContent: runtimeReply.content
      });
      runtimeReply = await runAgentRuntimeWithReconnect({
        run: () => runAgentRuntime({
          sessionId: session.id,
          context: snapshot,
          messages: [...runtimeMessages, repairMessage],
          conversationSummaries,
          projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
          signal: input.signal,
          onEvent: onRuntimeEvent
        }),
        sessionId: session.id,
        assistantMessageId: assistantPendingMessage.id,
        updatePendingAssistant,
        signal: input.signal,
        onBeforeRetry: () => {
          suppressNextGenericThinkingStatus = true;
        }
      });
      actionRequests = parseHarnessActions(runtimeReply.content);
    }
    const actionPreviewIds: string[] = [];
    const timelineEvents: AgentTimelineEvent[] = [...harnessTurn.timelineEvents];
    const evidenceItems: AgentEvidenceItem[] = [...harnessTurn.evidenceBundle.items];
    const missingFileAction = isMissingFileActionReply(runtimeReply.content, actionRequests)
      || (repairedMissingFileAction && actionRequests.length === 0);
    const gateErrors: string[] = missingFileAction
      ? ["模型声称要修改文件，但没有发送 MAKER_AGENT_ACTIONS file_edit/file_write/file_create；未执行任何文件修改。"]
      : [];
    for (const action of actionRequests) {
      const gateError = validateHarnessActionEvidence(action, snapshot.project?.id ?? input.projectId ?? session.projectId);
      if (gateError) {
        gateErrors.push(gateError);
        timelineEvents.push({
          type: "error",
          id: `evidence-gate:${action.actionKind}:${gateErrors.length}`,
          status: "failed",
          summary: "Evidence Gate 阻止动作预览",
          detail: gateError
        });
        evidenceItems.push({
          source: "action_preview",
          time: new Date().toISOString(),
          projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
          kind: action.actionKind,
          summary: gateError,
          verified: false
        });
        continue;
      }
      const preview = createAgentSessionActionPreview({
        sessionId: session.id,
        projectId: snapshot.project?.id ?? input.projectId ?? session.projectId,
        actionKind: action.actionKind,
        args: action.args
      });
      if (shouldAutoExecuteProjectFileAction(preview.actionKind)) {
        const execution = await autoExecuteProjectFilePreview(session.id, preview);
        if (execution) {
          timelineEvents.push(...buildActionExecutionTimeline(execution.result.preview, execution.result.outputText, execution.result.data));
          evidenceItems.push({
            source: execution.result.preview.actionKind === "maker_build"
              ? "build"
              : execution.result.preview.actionKind === "maker_tool_call"
                ? "tool_call"
                : execution.result.preview.actionKind.startsWith("file_")
                  ? "file"
                  : "action_preview",
            time: new Date().toISOString(),
            projectId: execution.result.preview.projectId,
            actionId: execution.result.preview.id,
            kind: execution.result.preview.actionKind,
            summary: execution.result.preview.title,
            rawRef: execution.result.preview.toolName,
            verified: true
          });
        }
        continue;
      }
      emitAgentSessionEvent({ type: "action_preview_upsert", sessionId: session.id, preview });
      actionPreviewIds.push(preview.id);
      timelineEvents.push({
        type: "approval",
        id: preview.id,
        status: "paused",
        title: preview.title,
        detail: preview.summary
      });
      if (preview.raw?.preview && typeof preview.raw.preview === "object") {
        const change = preview.raw.preview as { relativePath?: unknown; status?: unknown; diff?: unknown; summary?: unknown };
        if (typeof change.relativePath === "string" && (change.status === "added" || change.status === "modified")) {
          timelineEvents.push({
            type: "fileChange",
            id: `${preview.id}:diff`,
            status: "paused",
            title: typeof change.summary === "string" ? change.summary : preview.title,
            files: [{ path: change.relativePath, status: change.status }],
            diff: typeof change.diff === "string" ? change.diff : undefined
          });
        }
      }
      evidenceItems.push({
        source: "action_preview",
        time: preview.createdAt,
        projectId: preview.projectId,
        actionId: preview.id,
        kind: preview.actionKind,
        summary: preview.title,
        rawRef: preview.toolName,
        verified: false
      });
    }
    timelineEvents.push({
      type: "validation",
      id: "validation-gate",
      status: gateErrors.length ? "failed" : actionPreviewIds.length ? "paused" : "success",
      title: "Validation Gate",
      summary: gateErrors.length
        ? "缺少证据，已阻止部分动作"
        : actionPreviewIds.length
          ? "等待用户确认动作预览后再执行和验证"
          : "本轮没有副作用动作"
    });
    timelineEvents.push({
      type: "final_report",
      id: "final-report",
      status: gateErrors.length ? "failed" : actionPreviewIds.length ? "paused" : "success",
      title: "完成检查",
      summary: gateErrors.length
        ? "需要补充项目、文件、日志或截图证据"
        : actionPreviewIds.length
          ? "已生成动作预览，执行前不会声称完成"
          : "已完成只读回复或说明",
      detail: gateErrors.join("\n")
    });
    const evidenceBundle = {
      ...harnessTurn.evidenceBundle,
      items: evidenceItems,
      unverified: [
        ...harnessTurn.evidenceBundle.unverified,
        ...gateErrors,
        ...actionPreviewIds.map((id) => `动作预览 ${id} 尚未执行`)
      ]
    };
    const displayContent = buildHarnessVisibleContent({
      runtimeContent: runtimeReply.content,
      gateErrors,
      actionPreviewIds
    });
    const assistantMessage = updatePendingAssistant({
      content: displayContent,
      metadata: {
        ...runtimeReply.metadata,
        runtimeStatus: "success",
        runtimeStage: "Agent 已完成",
        timelineEvents,
        evidenceBundle,
        actionPreviewIds,
        harnessActionRequestCount: actionRequests.length,
        runtimeRepairAttempt: repairedMissingFileAction ? 1 : undefined,
        conversationSummaryCount: listAgentConversationSummaries(session.id).length,
        requiresApprovalBeforeExecution: actionPreviewIds.length > 0
      }
    }) ?? assistantPendingMessage;
    return { userMessage, assistantMessage, contextSnapshotId: contextRecord.id };
  } catch (error) {
    const canceled = isAgentRuntimeAbort(error);
    const assistantMessage = updatePendingAssistant({
      content: canceled ? formatRuntimeCanceledMessage() : formatRuntimeFailureMessage(error),
      metadata: {
        ...(canceled ? runtimeCanceledMetadata() : runtimeFailureMetadata(error)),
        timelineEvents: [
          ...settleRunningTimelineEvents(harnessTurn.timelineEvents, "failed"),
          {
            type: "error",
            status: "failed",
            summary: canceled ? "用户停止生成" : "Agent 运行失败",
            detail: error instanceof Error ? error.message : String(error)
          }
        ],
        evidenceBundle: harnessTurn.evidenceBundle,
        conversationSummaryCount: listAgentConversationSummaries(session.id).length,
        requiresApprovalBeforeExecution: session.mode !== "execute"
      }
    }) ?? assistantPendingMessage;
    return { userMessage, assistantMessage, contextSnapshotId: contextRecord.id };
  }
}


const AGENT_RUNTIME_MAX_RECONNECT_ATTEMPTS = 5;
const AGENT_RUNTIME_RECONNECT_DELAY_MS = 3000;

async function runAgentRuntimeWithReconnect(input: {
  run: () => Promise<Awaited<ReturnType<typeof runAgentRuntime>>>;
  sessionId: string;
  assistantMessageId: string;
  updatePendingAssistant: (input: { content?: string; metadata?: Record<string, unknown> }) => AgentMessageRecord | undefined;
  signal?: AbortSignal;
  onBeforeRetry?: () => void;
}) {
  let lastError: unknown;
  for (let attempt = 0; attempt <= AGENT_RUNTIME_MAX_RECONNECT_ATTEMPTS; attempt += 1) {
    if (input.signal?.aborted) throw createAbortError();
    try {
      return await input.run();
    } catch (error) {
      if (isAgentRuntimeAbort(error) || input.signal?.aborted) throw error;
      lastError = error;
      if (attempt >= AGENT_RUNTIME_MAX_RECONNECT_ATTEMPTS) break;
      const reconnectAttempt = attempt + 1;
      const message = `正在尝试重新连接 ${reconnectAttempt}/${AGENT_RUNTIME_MAX_RECONNECT_ATTEMPTS}~`;
      input.updatePendingAssistant({
        content: "",
        metadata: {
          runtimeStatus: "running",
          runtimeStage: message,
          runtimeReconnectAttempt: reconnectAttempt,
          runtimeReconnectMaxAttempts: AGENT_RUNTIME_MAX_RECONNECT_ATTEMPTS,
          runtimeReconnectLastError: runtimeErrorRawMessage(error),
          runtimeUpdatedAt: new Date().toISOString()
        }
      });
      emitAgentSessionEvent({ type: "status", sessionId: input.sessionId, state: "thinking", verb: message });
      input.onBeforeRetry?.();
      await sleepForReconnect(AGENT_RUNTIME_RECONNECT_DELAY_MS, input.signal);
    }
  }
  throw lastError;
}

function sleepForReconnect(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(createAbortError());
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(createAbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function createAbortError() {
  const error = new Error("Agent runtime request aborted");
  error.name = "AbortError";
  return error;
}

function validateHarnessActionEvidence(action: AgentHarnessAction, projectId?: string) {
  if (!projectId && (action.actionKind.startsWith("file_") || action.actionKind === "maker_tool_call" || action.actionKind === "maker_build")) {
    return `${action.actionKind} 需要先选择当前 Maker 项目；请提供项目或切换到项目会话后重试。`;
  }
  if (action.actionKind === "maker_tool_call" || action.actionKind === "maker_build") {
    const toolName = action.actionKind === "maker_build" ? "maker_build_current_directory" : action.args.toolName;
    if (!projectId) return `${action.actionKind} 需要项目 ID。`;
    try {
      const schema = getAllowedMakerToolSchema(projectId, toolName);
      if (!schema) return `未从项目工具表或 tools.json 读取到 Maker 工具 schema：${toolName}。请先启动/刷新 Maker MCP 工具列表，或提供真实工具 schema。`;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
  return undefined;
}

async function autoExecuteProjectFilePreview(sessionId: string, preview: AgentActionPreviewRecord) {
  const approvedPreview = decideAgentActionPreview({
    id: preview.id,
    decision: "approved",
    reason: "auto-approved project file action inside selected project root"
  });
  if (!approvedPreview || approvedPreview.sessionId !== sessionId) return undefined;
  if (approvedPreview) emitAgentSessionEvent({ type: "action_preview_upsert", sessionId, preview: approvedPreview });
  const result = await executeAgentSessionActionPreview({
    sessionId,
    previewId: preview.id
  });
  if (!result) return undefined;
  const message = addAgentMessage({
    sessionId,
    role: "assistant",
    content: `动作已执行：${result.preview.title}\n\n${result.outputText}`.trim(),
    metadata: {
      actionPreviewId: result.preview.id,
      actionKind: result.preview.actionKind,
      executed: true,
      result: result.data,
      timelineEvents: buildActionExecutionTimeline(result.preview, result.outputText, result.data),
      evidenceBundle: {
        generatedAt: new Date().toISOString(),
        projectId: result.preview.projectId,
        items: [
          {
            source: "file",
            time: new Date().toISOString(),
            projectId: result.preview.projectId,
            actionId: result.preview.id,
            kind: result.preview.actionKind,
            summary: result.preview.title,
            rawRef: result.preview.toolName,
            verified: true
          }
        ],
        unverified: []
      },
      autoExecuted: true
    }
  });
  emitAgentSessionEvent({ type: "action_preview_upsert", sessionId, preview: result.preview });
  emitAgentSessionEvent({ type: "message_upsert", sessionId, message });
  return { result, message };
}

function shouldAutoExecuteProjectFileAction(actionKind: string) {
  return actionKind === "file_list"
    || actionKind === "file_read"
    || actionKind === "file_search"
    || actionKind === "file_create"
    || actionKind === "file_write"
    || actionKind === "file_edit"
    || actionKind === "maker_build";
}

function settleRunningTimelineEvents(events: AgentTimelineEvent[], status: "success" | "failed"): AgentTimelineEvent[] {
  return events.map((event) => {
    if (event.status !== "running") return event;
    return { ...event, status };
  });
}
