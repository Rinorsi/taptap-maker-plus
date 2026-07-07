import type { AgentMessageRecord } from "../api";
import type { AgentChatAttachment, AgentChatMessage, AgentTimelineEvent } from "./types";

type MetadataRecord = Record<string, unknown>;

export function toAgentChatMessages(messages: AgentMessageRecord[]): AgentChatMessage[] {
  const result: AgentChatMessage[] = [];
  for (const message of messages) {
    const timestamp = Date.parse(message.createdAt);
    const normalizedTimestamp = Number.isFinite(timestamp) ? timestamp : Date.now();
    const metadata = message.metadata;
    if (message.role === "system") {
      result.push({
        id: message.id,
        type: "system",
        content: message.content,
        timestamp: normalizedTimestamp
      });
      continue;
    }
    if (message.role === "user") {
      result.push({
        id: message.id,
        type: "user_text",
        content: message.content,
        timestamp: normalizedTimestamp,
        attachments: readAttachments(metadata),
        pending: metadata.optimistic === true
      });
      continue;
    }
    if (message.role === "assistant") {
      const runtimeStage = typeof metadata.runtimeStage === "string" ? metadata.runtimeStage : "";
      const timelineEvents = getAgentTimelineEventsFromMetadata(metadata);
      if (!message.content.trim() && runtimeStage) {
        result.push({
          id: `${message.id}:thinking`,
          type: "thinking",
          content: runtimeStage,
          timestamp: normalizedTimestamp,
          timelineEvents: timelineEvents.length > 0 ? timelineEvents : undefined
        });
        continue;
      }
      if (!message.content.trim() && timelineEvents.length > 0) {
        result.push({
          id: `${message.id}:timeline`,
          type: "timeline",
          timestamp: normalizedTimestamp,
          timelineEvents
        });
        continue;
      }
      if (!message.content.trim()) continue;
      result.push({
        id: message.id,
        type: "assistant_text",
        content: message.content,
        timestamp: normalizedTimestamp,
        model: typeof metadata.modelId === "string" ? metadata.modelId : undefined,
        pending: metadata.optimistic === true || metadata.runtimeStatus === "running",
        error: metadata.runtimeError === true || metadata.runtimeStatus === "failed",
        timelineEvents: timelineEvents.length > 0 ? timelineEvents : undefined
      });
    }
  }
  return result;
}

function readAttachments(metadata: MetadataRecord): AgentChatAttachment[] | undefined {
  const raw = metadata.attachments;
  if (!Array.isArray(raw)) return undefined;
  const attachments = raw.flatMap((item): AgentChatAttachment[] => {
    if (!item || typeof item !== "object") return [];
    const record = item as MetadataRecord;
    const fileName = typeof record.fileName === "string" ? record.fileName : "";
    if (!fileName) return [];
    const mimeType = typeof record.mimeType === "string" ? record.mimeType : undefined;
    const kind = record.kind === "image" ? "image" : "file";
    return [{
      type: kind,
      name: fileName,
      url: typeof record.url === "string" ? record.url : undefined,
      mimeType,
      sizeBytes: typeof record.sizeBytes === "number" ? record.sizeBytes : undefined,
      textPreview: typeof record.textPreview === "string" ? record.textPreview : undefined
    }];
  });
  return attachments.length > 0 ? attachments : undefined;
}

function getAgentTimelineEventsFromMetadata(metadata: MetadataRecord): AgentTimelineEvent[] {
  const raw = metadata.timelineEvents;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): AgentTimelineEvent[] => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    return [item as AgentTimelineEvent];
  });
}

