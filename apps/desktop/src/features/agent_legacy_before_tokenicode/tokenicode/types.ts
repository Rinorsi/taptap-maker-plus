import type { AgentActionPreviewRecord, AgentMessageAttachmentRecord, AgentMessageRecord } from "../api";
import type { AgentTimelineEvent } from "../components/AgentProcessTimeline";

export type TokenicodeMessageType =
  | "text"
  | "thinking"
  | "tool_use"
  | "tool_result"
  | "permission"
  | "plan_review"
  | "question";

export type TokenicodeMessageRole = "user" | "assistant" | "system";

export type TokenicodeAttachment = Pick<AgentMessageAttachmentRecord, "id" | "fileName" | "mimeType" | "sizeBytes" | "kind" | "url" | "textPreview" | "textTruncated">;

export type TokenicodePermission = {
  preview: AgentActionPreviewRecord;
  canExecute: boolean;
};

export type TokenicodeMessage = {
  id: string;
  role: TokenicodeMessageRole;
  type: TokenicodeMessageType;
  content: string;
  createdAt: string;
  source?: AgentMessageRecord;
  attachments?: TokenicodeAttachment[];
  timelineEvents?: AgentTimelineEvent[];
  permission?: TokenicodePermission;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolResultContent?: string;
  resolved?: boolean;
  runtimeStatus?: string;
  runtimeError?: boolean;
};

export type TokenicodeActivity = {
  isRunning: boolean;
  phase: "idle" | "thinking" | "writing" | "tool" | "permission" | "error";
  label: string;
};
