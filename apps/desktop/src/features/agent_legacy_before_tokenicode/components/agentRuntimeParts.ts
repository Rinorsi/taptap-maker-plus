import type { AgentMessageRecord } from "../api";

export type AgentRuntimeMessageState = "pending" | "running" | "succeeded" | "failed";

export type AgentRuntimePart =
  | {
      type: "status";
      state: AgentRuntimeMessageState;
      title: string;
      detail?: string;
      rows: Array<{ label: string; value: string }>;
    }
  | {
      type: "error";
      title: string;
      summary: string;
      detail: string;
    };

function metadataString(metadata: Record<string, unknown>, key: string) {
  const value = metadata[key];
  return typeof value === "string" ? value : "";
}

function metadataBoolean(metadata: Record<string, unknown>, key: string) {
  return metadata[key] === true;
}

function metadataModelLabel(metadata: Record<string, unknown>) {
  const modelId = metadataString(metadata, "modelId").trim();
  if (modelId) return modelId;
  return metadataString(metadata, "runtimeProvider").trim() || "Agent";
}

export function isAgentRuntimePendingMessage(message: AgentMessageRecord) {
  return metadataString(message.metadata, "runtimeStatus") === "running" && !message.content.trim();
}

export function isAgentRuntimeErrorMessage(message: AgentMessageRecord) {
  return metadataBoolean(message.metadata, "runtimeError");
}

export function getAgentRuntimeErrorSummary(message: AgentMessageRecord) {
  const detail = metadataString(message.metadata, "errorMessage").trim();
  if (detail) return detail.split("\n")[0] || "Agent 运行失败";
  const contentLine = message.content.split("\n").map((line) => line.trim()).find((line) => line.startsWith("原因："));
  return contentLine?.replace(/^原因：/, "").trim() || "Agent 运行失败";
}

export function getAgentRuntimeErrorDetail(message: AgentMessageRecord) {
  return metadataString(message.metadata, "errorMessage") || message.content;
}

export function buildAgentRuntimeParts(message: AgentMessageRecord): AgentRuntimePart[] {
  if (isAgentRuntimeErrorMessage(message)) {
    return [{
      type: "error",
      title: "Agent 运行失败",
      summary: getAgentRuntimeErrorSummary(message),
      detail: getAgentRuntimeErrorDetail(message)
    }];
  }
  if (isAgentRuntimePendingMessage(message)) {
    return [{
      type: "status",
      state: "running",
      title: metadataString(message.metadata, "runtimeStage") || "Agent 正在努力工作中...",
      detail: "正在为您思考和执行~",
      rows: [
        { label: "model", value: metadataModelLabel(message.metadata) },
        { label: "status", value: "running" }
      ]
    }];
  }
  return [];
}
