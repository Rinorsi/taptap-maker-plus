import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PaperclipIcon } from "lucide-react";
import type { AgentMessageAttachmentInput, AgentMessageReferenceInput } from "../api";
import { buildAgentComposerReferences, filterAgentComposerReferences, findAgentComposerReferenceTrigger, replaceAgentComposerReferenceToken } from "../chat/types";
import { readAgentComposerDraft, readAgentComposerDraftAttachments, writeAgentComposerDraft, type AgentComposerDraftAttachment } from "../chat/composerDraft";
import { shouldSubmitAgentComposerInput } from "../chat/sendShortcut";
import type { AgentContextSnapshot } from "../api";

export type TokenicodeInputAttachment = AgentMessageAttachmentInput & {
  id?: string;
  previewUrl?: string;
};

function attachmentKindFromMime(mimeType: string) {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("text/") || mimeType.includes("json") || mimeType.includes("xml")) return "text";
  return "file";
}

function draftAttachmentToComposer(attachment: AgentComposerDraftAttachment): TokenicodeInputAttachment {
  return {
    id: `${attachment.fileName}:${attachment.sizeBytes}:${attachment.path ?? attachment.dataUrl ?? ""}`,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    dataUrl: attachment.dataUrl,
    path: attachment.path,
  };
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("读取附件失败"));
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.readAsDataURL(file);
  });
}

export function TokenicodeInputBar({
  context,
  scope,
  disabled,
  sending,
  previousAttachments = [],
  previousReferences = [],
  onSendMessage,
  onStopGeneration,
}: {
  context?: AgentContextSnapshot;
  scope: string;
  disabled?: boolean;
  sending?: boolean;
  previousAttachments?: TokenicodeInputAttachment[];
  previousReferences?: AgentMessageReferenceInput[];
  onSendMessage: (content: string, attachments?: AgentMessageAttachmentInput[], references?: AgentMessageReferenceInput[]) => Promise<void>;
  onStopGeneration: () => void;
}) {
  const [content, setContent] = useState(() => readAgentComposerDraft(window.localStorage, scope));
  const [attachments, setAttachments] = useState<TokenicodeInputAttachment[]>(() => readAgentComposerDraftAttachments(window.localStorage, scope).map(draftAttachmentToComposer));
  const [selectedReferences, setSelectedReferences] = useState<AgentMessageReferenceInput[]>(previousReferences);
  const [referenceCursor, setReferenceCursor] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const references = useMemo(() => buildAgentComposerReferences(context), [context]);
  const trigger = findAgentComposerReferenceTrigger(content, referenceCursor);
  const filteredReferences = useMemo(() => trigger ? filterAgentComposerReferences(references, trigger.filter).slice(0, 8) : [], [references, trigger]);

  useEffect(() => {
    writeAgentComposerDraft(window.localStorage, scope, content, attachments.map((attachment) => ({
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      dataUrl: attachment.dataUrl,
      path: attachment.path,
    })));
  }, [attachments, content, scope]);

  async function addFiles(files: FileList | File[]) {
    const next: TokenicodeInputAttachment[] = [];
    for (const file of Array.from(files)) {
      const dataUrl = await fileToDataUrl(file);
      next.push({
        id: `${file.name}:${file.size}:${Date.now()}`,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        dataUrl,
      });
    }
    setAttachments((items) => [...items, ...next]);
  }

  function insertReference(reference: AgentMessageReferenceInput) {
    const replaced = replaceAgentComposerReferenceToken(content, referenceCursor, reference.insertText);
    setContent(replaced.value);
    setReferenceCursor(replaced.cursorPos);
    setSelectedReferences((items) => items.some((item) => item.id === reference.id) ? items : [...items, reference]);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(replaced.cursorPos, replaced.cursorPos);
    });
  }

  const submitComposer = useCallback(async () => {
    const previousAttachments = attachments;
    const previousReferences = selectedReferences;
    if (disabled || sending) return;
    if (!content.trim() && previousAttachments.length === 0) return;
    await onSendMessage(
      content,
      previousAttachments.map(({ id, previewUrl, ...attachment }) => attachment),
      previousReferences,
    );
    setContent("");
    setAttachments([]);
    setSelectedReferences([]);
    writeAgentComposerDraft(window.localStorage, scope, "", []);
  }, [attachments, content, disabled, onSendMessage, scope, selectedReferences, sending]);

  return (
    <div className="relative" data-tokenicode-input-bar>
      {filteredReferences.length > 0 ? (
        <div className="absolute bottom-full left-0 mb-2 w-[360px] overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-lg animate-scale-in">
          {filteredReferences.map((reference) => (
            <button
              key={reference.id}
              type="button"
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-smooth hover:bg-bg-secondary"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertReference(reference)}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-text-primary">{reference.label}</span>
                <span className="block truncate text-[10px] text-text-tertiary">{reference.detail}</span>
              </span>
              <span className="shrink-0 rounded-md bg-bg-secondary px-1.5 py-0.5 text-[10px] text-text-tertiary">{reference.kind}</span>
            </button>
          ))}
        </div>
      ) : null}

      {attachments.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {attachments.map((attachment, index) => (
            <button
              key={attachment.id ?? `${attachment.fileName}:${index}`}
              type="button"
              onClick={() => setAttachments((items) => items.filter((_, itemIndex) => itemIndex !== index))}
              className="inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-secondary/60 px-2.5 py-1.5 text-[11px] text-text-muted transition-smooth hover:bg-bg-tertiary hover:text-text-primary"
            >
              <span className="rounded bg-bg-tertiary px-1 py-0.5 font-mono text-[9px] uppercase">{attachmentKindFromMime(attachment.mimeType)}</span>
              <span className="max-w-[180px] truncate">{attachment.fileName}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="rounded-2xl border border-border-subtle bg-bg-input px-4 py-2.5 transition-smooth group/input focus-within:border-border-focus focus-within:shadow-glow">
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            data-chat-input
            value={content}
            disabled={disabled}
            rows={1}
            placeholder="给 Agent 发消息..."
            className="max-h-[220px] min-h-[28px] flex-1 resize-none bg-transparent py-0.5 text-sm leading-normal text-text-primary outline-none placeholder:text-text-tertiary"
            onChange={(event) => {
              setContent(event.target.value);
              setReferenceCursor(event.target.selectionStart);
            }}
            onSelect={(event) => setReferenceCursor(event.currentTarget.selectionStart)}
            onPaste={(event) => {
              const pastedFiles = event.clipboardData.files;
              if (pastedFiles.length > 0) void addFiles(pastedFiles);
            }}
            onKeyDown={(event) => {
              if (shouldSubmitAgentComposerInput(event)) {
                event.preventDefault();
                void submitComposer();
              }
            }}
          />
          {sending ? (
            <button
              type="button"
              data-testid="stop-button"
              onClick={onStopGeneration}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-red-500/15 text-red-500 transition-smooth hover:bg-red-500/25"
              title="停止"
            >
              <span className="h-3.5 w-3.5 rounded-[3px] bg-current" />
            </button>
          ) : null}
          <button
            type="button"
            data-testid="send-button"
            disabled={disabled || sending || (!content.trim() && attachments.length === 0)}
            onClick={() => void submitComposer()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent text-text-inverse transition-smooth hover:bg-accent-hover hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-30"
            title="发送"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg p-1.5 text-text-tertiary transition-smooth hover:bg-bg-secondary hover:text-text-primary"
          title="附加文件"
        >
          <PaperclipIcon className="h-3.5 w-3.5" />
        </button>
        <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(event) => event.currentTarget.files && void addFiles(event.currentTarget.files)} />
        <span className="text-[10px] text-text-tertiary/60">⏎ 发送 · Shift ⏎ 换行</span>
        <div className="flex-1" />
        {selectedReferences.length > 0 ? <span className="text-[10px] text-text-tertiary">{selectedReferences.length} 个引用</span> : null}
      </div>
    </div>
  );
}
