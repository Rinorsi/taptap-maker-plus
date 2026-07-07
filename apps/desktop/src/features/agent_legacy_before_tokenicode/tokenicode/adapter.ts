import type { AgentActionPreviewRecord, AgentMessageAttachmentRecord, AgentMessageRecord } from "../api";
import { getAgentTimelineEventsFromMetadata } from "../components/AgentProcessTimeline";
import type { AgentTimelineEvent } from "../components/AgentProcessTimeline";
import type { TokenicodeActivity, TokenicodeAttachment, TokenicodeMessage } from "./types";

export function toTokenicodeMessages(
  messages: AgentMessageRecord[],
  actionPreviews: AgentActionPreviewRecord[],
): TokenicodeMessage[] {
  const result: TokenicodeMessage[] = [];
  for (const message of messages) {
    if (message.role === "system" && !message.content.trim()) continue;
    const metadata = message.metadata ?? {};
    const timelineEvents = getAgentTimelineEventsFromMetadata(metadata);
    const attachments = readAttachments(metadata);
    const runtimeStatus = stringField(metadata, "runtimeStatus");
    const runtimeError = metadata.runtimeError === true || runtimeStatus === "failed";

    if (timelineEvents.length > 0 && !message.content.trim()) {
      result.push({
        id: `${message.id}:timeline`,
        role: "assistant",
        type: timelineEvents.some((event) => event.status === "running") ? "thinking" : "tool_result",
        content: summarizeTimeline(timelineEvents),
        createdAt: message.createdAt,
        source: message,
        timelineEvents,
        runtimeStatus,
        runtimeError,
      });
      continue;
    }

    result.push({
      id: message.id,
      role: message.role,
      type: message.role === "assistant" && runtimeError ? "tool_result" : "text",
      content: message.content,
      createdAt: message.createdAt,
      source: message,
      attachments,
      timelineEvents: timelineEvents.length > 0 ? timelineEvents : undefined,
      runtimeStatus,
      runtimeError,
    });
  }

  for (const preview of actionPreviews) {
    if (preview.status !== "pending" && preview.status !== "approved") continue;
    result.push({
      id: `permission:${preview.id}`,
      role: "assistant",
      type: "permission",
      content: preview.summary,
      createdAt: preview.createdAt,
      permission: {
        preview,
        canExecute: preview.status === "approved",
      },
      resolved: false,
    });
  }

  return result;
}

export function getTokenicodeActivity(messages: AgentMessageRecord[], actionPreviews: AgentActionPreviewRecord[], activeRunCount: number, error: string): TokenicodeActivity {
  if (error.trim()) return { isRunning: false, phase: "error", label: error.trim() };
  const pendingPreview = actionPreviews.find((preview) => preview.status === "pending" || preview.status === "approved");
  if (pendingPreview) return { isRunning: false, phase: "permission", label: pendingPreview.status === "approved" ? "动作已批准，等待执行" : "等待动作审批" };
  const runningMessage = [...messages].reverse().find((message) => message.role === "assistant" && stringField(message.metadata, "runtimeStatus") === "running");
  if (runningMessage || activeRunCount > 0) {
    const events = runningMessage ? getAgentTimelineEventsFromMetadata(runningMessage.metadata) : [];
    const runningEvent = events.find((event) => event.status === "running");
    if (runningEvent?.type === "tool") return { isRunning: true, phase: "tool", label: runningEvent.toolName };
    if (runningEvent?.type === "file") return { isRunning: true, phase: "tool", label: runningEvent.path };
    if (runningMessage?.content.trim()) return { isRunning: true, phase: "writing", label: "正在输出" };
    return { isRunning: true, phase: "thinking", label: "思考中" };
  }
  return { isRunning: false, phase: "idle", label: "就绪" };
}

function readAttachments(metadata: Record<string, unknown>): TokenicodeAttachment[] | undefined {
  const raw = metadata.attachments;
  if (!Array.isArray(raw)) return undefined;
  const attachments = raw.flatMap((item): TokenicodeAttachment[] => {
    if (!isRecord(item)) return [];
    const id = stringField(item, "id");
    const fileName = stringField(item, "fileName");
    const mimeType = stringField(item, "mimeType");
    const kind = stringField(item, "kind");
    const url = stringField(item, "url");
    const sizeBytes = numberField(item, "sizeBytes");
    if (!id || !fileName || !mimeType || !isAttachmentKind(kind) || !url || sizeBytes < 0) return [];
    return [{
      id,
      fileName,
      mimeType,
      sizeBytes,
      kind,
      url,
      textPreview: optionalStringField(item, "textPreview"),
      textTruncated: item.textTruncated === true,
    } satisfies TokenicodeAttachment];
  });
  return attachments.length > 0 ? attachments : undefined;
}

function summarizeTimeline(events: AgentTimelineEvent[]) {
  const running = events.find((event) => event.status === "running");
  if (running) return timelineEventTitle(running);
  const failed = events.find((event) => event.status === "failed");
  if (failed) return timelineEventTitle(failed);
  const latest = events[events.length - 1];
  return latest ? timelineEventTitle(latest) : "执行过程";
}

function timelineEventTitle(event: AgentTimelineEvent) {
  if (event.type === "reasoning") return event.title;
  if (event.type === "file") return `${event.action} ${event.path}`;
  if (event.type === "command") return event.command;
  if (event.type === "tool") return event.serverName ? `${event.serverName}.${event.toolName}` : event.toolName;
  if (event.type === "fileChange") return event.title ?? `文件变更 ${event.files.length}`;
  if (event.type === "approval") return event.title;
  if (event.type === "error") return event.summary;
  if (event.type === "validation") return event.title;
  if (event.type === "final_report") return event.title;
  return "执行过程";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "string" ? field : "";
}

function optionalStringField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "string" && field.trim() ? field : undefined;
}

function numberField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "number" && Number.isFinite(field) ? field : -1;
}

function isAttachmentKind(value: string): value is AgentMessageAttachmentRecord["kind"] {
  return value === "image" || value === "text" || value === "file";
}
