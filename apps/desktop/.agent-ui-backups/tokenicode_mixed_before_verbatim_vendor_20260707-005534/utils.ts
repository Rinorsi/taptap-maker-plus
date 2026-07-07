import type {
  AgentActionPreviewRecord,
  AgentMessageAttachmentInput,
  AgentMessageReferenceInput,
} from "../api";
import type { AgentComposerDraftAttachment } from "../chat/composerDraft";

export type PermissionMode = "ask" | "auto-risk" | "full-access";
export type WorkStatusMode = "default" | "readonly" | "ask" | "plan" | "goal" | "learn";

export type PendingAgentAttachment = AgentMessageAttachmentInput & {
  id: string;
  previewUrl?: string;
};

export const MAX_PENDING_ATTACHMENTS = 8;
export const MAX_PENDING_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const MAX_PENDING_PATH_ATTACHMENT_BYTES = 64 * 1024 * 1024;
export const LONG_PASTE_ATTACHMENT_CHARS = 4000;
export const LONG_MESSAGE_TEXT_LENGTH = 3600;

export function getVisibleMessageContent(content: string, expanded: boolean) {
  if (expanded || content.length <= LONG_MESSAGE_TEXT_LENGTH) return content;
  return `${content.slice(0, LONG_MESSAGE_TEXT_LENGTH).trimEnd()}\n\n……`;
}

export function stripAutoEvidenceReport(content: string) {
  const marker = "\n---\n证据报告";
  const index = content.indexOf(marker);
  if (index < 0) return content;
  return content.slice(0, index).trimEnd();
}

export function readPreviewDiff(preview: AgentActionPreviewRecord) {
  const rawPreview = preview.raw.preview;
  if (!rawPreview || typeof rawPreview !== "object" || Array.isArray(rawPreview)) return "";
  const diff = (rawPreview as Record<string, unknown>).diff;
  return typeof diff === "string" ? diff : "";
}

export function readPreviewSchemaSummary(preview: AgentActionPreviewRecord) {
  const toolSchema = preview.raw.toolSchema;
  if (!toolSchema || typeof toolSchema !== "object" || Array.isArray(toolSchema)) return "";
  const schema = toolSchema as Record<string, unknown>;
  const required = Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === "string") : [];
  const inputSchema = schema.inputSchema;
  const properties = inputSchema && typeof inputSchema === "object" && !Array.isArray(inputSchema)
    ? Object.keys((inputSchema as Record<string, unknown>).properties && typeof (inputSchema as Record<string, unknown>).properties === "object" ? (inputSchema as { properties: Record<string, unknown> }).properties : {})
    : [];
  return [required.length ? `required ${required.join(",")}` : "", properties.length ? `${properties.length} props` : ""].filter(Boolean).join(" · ");
}

export function formatActionPreviewStatus(status: AgentActionPreviewRecord["status"], autoExecute = false) {
  if (status === "pending") return autoExecute ? "可执行" : "待审批";
  if (status === "approved") return "待执行";
  if (status === "executed") return "已执行";
  if (status === "rejected") return "已拒绝";
  return "已取消";
}

export function readMessageReferences(metadata: Record<string, unknown>): AgentMessageReferenceInput[] {
  const raw = metadata.references;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const payload = record.payload;
    if (
      typeof record.id !== "string" ||
      typeof record.kind !== "string" ||
      typeof record.label !== "string" ||
      typeof record.detail !== "string" ||
      typeof record.insertText !== "string" ||
      !payload ||
      typeof payload !== "object"
    ) return [];
    const payloadRecord = payload as Record<string, unknown>;
    if (payloadRecord.kind !== record.kind) return [];
    return [{
      id: record.id,
      kind: record.kind as AgentMessageReferenceInput["kind"],
      label: record.label,
      detail: record.detail,
      insertText: record.insertText,
      payload: payloadRecord as AgentMessageReferenceInput["payload"],
    }];
  });
}

export function createPendingAttachmentId() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function fileToPendingAttachment(file: File): Promise<PendingAgentAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(`读取附件失败：${file.name}`));
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        reject(new Error(`读取附件失败：${file.name}`));
        return;
      }
      resolve({
        id: createPendingAttachmentId(),
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        dataUrl,
        previewUrl: file.type.startsWith("image/") ? dataUrl : undefined,
      });
    };
    reader.readAsDataURL(file);
  });
}

export function textToPendingAttachment(text: string): PendingAgentAttachment {
  const mimeType = "text/plain;charset=utf-8";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const sizeBytes = new Blob([text], { type: mimeType }).size;
  return {
    id: createPendingAttachmentId(),
    fileName: `pasted-text-${timestamp}.txt`,
    mimeType,
    sizeBytes,
    dataUrl: `data:${mimeType},${encodeURIComponent(text)}`,
  };
}

function getFileNameFromPath(filePath: string) {
  const normalized = filePath.replace(/[\\/]+$/g, "");
  return normalized.split(/[\\/]/).filter(Boolean).pop() || filePath;
}

function pathToPendingAttachment(filePath: string): PendingAgentAttachment {
  return {
    id: createPendingAttachmentId(),
    fileName: getFileNameFromPath(filePath),
    mimeType: "application/octet-stream",
    sizeBytes: 0,
    path: filePath,
  };
}

export async function selectNativePathAttachments(): Promise<PendingAgentAttachment[] | undefined> {
  if (!("__TAURI_INTERNALS__" in window)) return undefined;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    title: "选择要发送给 Agent 的附件",
    multiple: true,
    directory: false,
  });
  const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
  return paths
    .filter((filePath): filePath is string => typeof filePath === "string" && filePath.trim().length > 0)
    .map(pathToPendingAttachment);
}

export function pendingAttachmentToDraftAttachment(attachment: PendingAgentAttachment): AgentComposerDraftAttachment {
  return {
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    dataUrl: attachment.dataUrl,
    path: attachment.path,
  };
}

export function draftAttachmentToPendingAttachment(attachment: AgentComposerDraftAttachment): PendingAgentAttachment {
  return {
    ...attachment,
    id: createPendingAttachmentId(),
    previewUrl: attachment.mimeType.startsWith("image/") ? attachment.dataUrl : undefined,
  };
}

export function formatBytes(sizeBytes: number) {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "0 B";
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatAgentStatusError(error: string) {
  const raw = error.trim();
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as { message?: unknown; error?: unknown; statusCode?: unknown };
    const message = typeof parsed.message === "string"
      ? parsed.message
      : typeof parsed.error === "string"
        ? parsed.error
        : raw;
    if (typeof parsed.statusCode === "number" && parsed.statusCode >= 500) {
      return `Agent 运行失败：${message}`;
    }
    return message;
  } catch {
    return raw;
  }
}

export async function copyTextToClipboard(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea fallback.
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}
