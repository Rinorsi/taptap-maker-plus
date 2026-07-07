export type AgentComposerDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type AgentComposerDraftRecord = {
  version: 1 | 2;
  text: string;
  attachments?: AgentComposerDraftAttachment[];
  updatedAt: number;
};

export type AgentComposerDraftAttachment = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  path?: string;
};

const MAX_DRAFT_ATTACHMENT_BYTES = 256 * 1024;
const MAX_DRAFT_PATH_ATTACHMENT_BYTES = 64 * 1024 * 1024;
const MAX_DRAFT_ATTACHMENT_DATA_URL_CHARS = 384 * 1024;
const MAX_DRAFT_ATTACHMENT_TOTAL_CHARS = 512 * 1024;
const MAX_DRAFT_ATTACHMENT_PATH_CHARS = 2000;

export function agentComposerDraftStorageKey(scope: string) {
  return `taptap.agent.composerDraft.${encodeURIComponent(scope || "default")}`;
}

export function readAgentComposerDraft(storage: AgentComposerDraftStorage, scope: string) {
  try {
    const raw = storage.getItem(agentComposerDraftStorageKey(scope));
    if (!raw) return "";
    const parsed = JSON.parse(raw) as Partial<AgentComposerDraftRecord>;
    return (parsed.version === 1 || parsed.version === 2) && typeof parsed.text === "string" ? parsed.text : "";
  } catch {
    return "";
  }
}

export function readAgentComposerDraftAttachments(
  storage: AgentComposerDraftStorage,
  scope: string,
): AgentComposerDraftAttachment[] {
  try {
    const raw = storage.getItem(agentComposerDraftStorageKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<AgentComposerDraftRecord>;
    if (parsed.version !== 2 || !Array.isArray(parsed.attachments)) return [];
    return compactDraftAttachments(parsed.attachments);
  } catch {
    return [];
  }
}

export function writeAgentComposerDraft(
  storage: AgentComposerDraftStorage,
  scope: string,
  text: string,
  attachmentsOrUpdatedAt: ReadonlyArray<AgentComposerDraftAttachment> | number = [],
  updatedAt = Date.now(),
) {
  const key = agentComposerDraftStorageKey(scope);
  const attachments = typeof attachmentsOrUpdatedAt === "number" ? [] : attachmentsOrUpdatedAt;
  const draftUpdatedAt = typeof attachmentsOrUpdatedAt === "number" ? attachmentsOrUpdatedAt : updatedAt;
  const compactAttachments = compactDraftAttachments(attachments);
  if (text.length === 0 && compactAttachments.length === 0) {
    try {
      storage.removeItem(key);
    } catch {
      // Draft persistence is best-effort and must not break typing.
    }
    return;
  }
  const record: AgentComposerDraftRecord = {
    version: 2,
    text,
    attachments: compactAttachments,
    updatedAt: draftUpdatedAt,
  };
  try {
    storage.setItem(key, JSON.stringify(record));
  } catch {
    // Draft persistence is best-effort and must not break typing.
  }
}

function compactDraftAttachments(attachments: ReadonlyArray<Partial<AgentComposerDraftAttachment>>) {
  const compacted: AgentComposerDraftAttachment[] = [];
  let totalDataUrlLength = 0;
  for (const attachment of attachments) {
    const fileName = typeof attachment.fileName === "string" ? attachment.fileName.trim() : "";
    const mimeType = typeof attachment.mimeType === "string" ? attachment.mimeType.trim() : "";
    const sizeBytes = typeof attachment.sizeBytes === "number" && Number.isFinite(attachment.sizeBytes) ? attachment.sizeBytes : -1;
    const dataUrl = typeof attachment.dataUrl === "string" ? attachment.dataUrl : "";
    const filePath = typeof attachment.path === "string" ? attachment.path.trim() : "";
    if (!fileName || !mimeType || sizeBytes < 0) continue;
    if (filePath) {
      if (filePath.length > MAX_DRAFT_ATTACHMENT_PATH_CHARS) continue;
      if (sizeBytes > MAX_DRAFT_PATH_ATTACHMENT_BYTES) continue;
      compacted.push({ fileName, mimeType, sizeBytes, path: filePath });
      continue;
    }
    if (!dataUrl.startsWith("data:")) continue;
    if (sizeBytes > MAX_DRAFT_ATTACHMENT_BYTES) continue;
    if (dataUrl.length > MAX_DRAFT_ATTACHMENT_DATA_URL_CHARS) continue;
    if (totalDataUrlLength + dataUrl.length > MAX_DRAFT_ATTACHMENT_TOTAL_CHARS) break;
    totalDataUrlLength += dataUrl.length;
    compacted.push({ fileName, mimeType, sizeBytes, dataUrl });
  }
  return compacted;
}

export function clearAgentComposerDraft(storage: AgentComposerDraftStorage, scope: string) {
  try {
    storage.removeItem(agentComposerDraftStorageKey(scope));
  } catch {
    // Draft persistence is best-effort and must not break sending.
  }
}
