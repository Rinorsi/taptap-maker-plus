import { ArrowRightIcon, Loader2Icon, PaperclipIcon, SquareIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { cn } from "../../../lib/utils";
import type { AgentContextSnapshot, AgentMessageAttachmentInput, AgentMessageReferenceInput } from "../api";
import {
  clearAgentComposerDraft,
  readAgentComposerDraft,
  readAgentComposerDraftAttachments,
  writeAgentComposerDraft,
} from "../chat/composerDraft";
import { shouldSubmitAgentComposerInput } from "../chat/sendShortcut";
import {
  buildAgentComposerReferences,
  filterAgentComposerReferences,
  findAgentComposerReferenceTrigger,
  replaceAgentComposerReferenceToken,
  type AgentComposerReference,
} from "../chat/types";
import type { AgentWorkspaceTab } from "../types";
import {
  draftAttachmentToPendingAttachment,
  fileToPendingAttachment,
  formatBytes,
  LONG_PASTE_ATTACHMENT_CHARS,
  MAX_PENDING_ATTACHMENTS,
  MAX_PENDING_ATTACHMENT_BYTES,
  pendingAttachmentToDraftAttachment,
  selectNativePathAttachments,
  textToPendingAttachment,
  type PendingAgentAttachment,
  type PermissionMode,
} from "./utils";

export function TokenicodeInputBar({
  draftScope,
  context,
  activeRunCount,
  permissionMode,
  onPermissionModeChange,
  onOpenWorkspaceTab,
  onSendMessage,
  onStopGeneration,
}: {
  draftScope: string;
  context?: AgentContextSnapshot;
  activeRunCount: number;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
  onSendMessage: (content: string, attachments?: AgentMessageAttachmentInput[], references?: AgentMessageReferenceInput[]) => Promise<void>;
  onStopGeneration: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const [input, setInput] = useState(() => readAgentComposerDraft(localStorage, draftScope));
  const [pendingAttachments, setPendingAttachments] = useState<PendingAgentAttachment[]>(() => readAgentComposerDraftAttachments(localStorage, draftScope).map(draftAttachmentToPendingAttachment));
  const [selectedReferences, setSelectedReferences] = useState<AgentComposerReference[]>([]);
  const [referenceCursorPos, setReferenceCursorPos] = useState(0);
  const [sending, setSending] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const [permissionMenuOpen, setPermissionMenuOpen] = useState(false);
  const references = useMemo(() => buildAgentComposerReferences(context), [context]);
  const referenceTrigger = findAgentComposerReferenceTrigger(input, referenceCursorPos);
  const visibleReferences = referenceTrigger ? filterAgentComposerReferences(references, referenceTrigger.filter).slice(0, 8) : [];
  const isRunning = activeRunCount > 0;

  useEffect(() => {
    setInput(readAgentComposerDraft(localStorage, draftScope));
    setPendingAttachments(readAgentComposerDraftAttachments(localStorage, draftScope).map(draftAttachmentToPendingAttachment));
    setSelectedReferences([]);
  }, [draftScope]);

  useEffect(() => {
    writeAgentComposerDraft(localStorage, draftScope, input, pendingAttachments.map(pendingAttachmentToDraftAttachment));
  }, [draftScope, input, pendingAttachments]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(220, element.scrollHeight)}px`;
  }, [input]);

  async function addFiles(files: File[]) {
    if (!files.length) return;
    setAttachmentError("");
    if (pendingAttachments.length + files.length > MAX_PENDING_ATTACHMENTS) {
      setAttachmentError(`最多 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
      return;
    }
    const next: PendingAgentAttachment[] = [];
    for (const file of files) {
      const attachment = await fileToPendingAttachment(file);
      if (attachment.sizeBytes > MAX_PENDING_ATTACHMENT_BYTES) {
        setAttachmentError(`${attachment.fileName} 超过 ${Math.floor(MAX_PENDING_ATTACHMENT_BYTES / 1024 / 1024)} MB。`);
        continue;
      }
      next.push(attachment);
    }
    if (next.length) setPendingAttachments((current) => [...current, ...next]);
  }

  async function chooseFiles() {
    const native = await selectNativePathAttachments().catch(() => undefined);
    if (native?.length) {
      setPendingAttachments((current) => [...current, ...native].slice(0, MAX_PENDING_ATTACHMENTS));
      return;
    }
    fileInputRef.current?.click();
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length) {
      void addFiles(files);
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (text.length < LONG_PASTE_ATTACHMENT_CHARS) return;
    event.preventDefault();
    if (pendingAttachments.length >= MAX_PENDING_ATTACHMENTS) {
      setAttachmentError(`最多 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
      return;
    }
    setPendingAttachments((current) => [...current, textToPendingAttachment(text)]);
    setAttachmentError("长文本已作为附件加入。 ");
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    event.preventDefault();
    setIsDragging(false);
    void addFiles(files);
  }

  function selectReference(reference: AgentComposerReference) {
    const next = replaceAgentComposerReferenceToken(input, referenceCursorPos, reference.insertText);
    setInput(next.value);
    setReferenceCursorPos(next.cursorPos);
    setSelectedReferences((current) => current.some((item) => item.id === reference.id) ? current : [...current, reference]);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(next.cursorPos, next.cursorPos);
    });
  }

  async function send() {
    const content = input.trim();
    if (sending || isRunning || (!content && pendingAttachments.length === 0)) return;
    setSending(true);
    setAttachmentError("");
    try {
      const previousAttachments = pendingAttachments;
      const previousReferences = selectedReferences.length ? selectedReferences : undefined;
      await onSendMessage(
        content,
        previousAttachments.map(({ id, previewUrl, ...attachment }) => attachment),
        previousReferences,
      );
      setInput("");
      setPendingAttachments([]);
      setSelectedReferences([]);
      clearAgentComposerDraft(localStorage, draftScope);
    } catch (caught) {
      setAttachmentError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="relative px-4 pt-4 pb-2">
      <div className="mx-auto max-w-3xl">
        {selectedReferences.length ? <ReferenceChips references={selectedReferences} onRemove={(id) => setSelectedReferences((current) => current.filter((item) => item.id !== id))} /> : null}
        {pendingAttachments.length || attachmentError ? <AttachmentChips attachments={pendingAttachments} error={attachmentError} onRemove={(id) => setPendingAttachments((current) => current.filter((item) => item.id !== id))} /> : null}
        <div className="relative">
          {visibleReferences.length ? <ReferencePopover references={visibleReferences} onSelect={selectReference} /> : null}
          <div
            className={cn(
              "flex items-center gap-2 rounded-2xl border bg-[var(--color-bg-input)] px-4 py-2.5 transition-smooth focus-within:border-[var(--color-border-focus)] focus-within:shadow-[var(--shadow-glow)]",
              isDragging ? "border-[var(--color-accent)] bg-[var(--color-bg-secondary)]" : "border-[var(--color-border-subtle)]",
            )}
            onDrop={handleDrop}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) {
                event.preventDefault();
                setIsDragging(true);
              }
            }}
            onDragLeave={() => setIsDragging(false)}
          >
            <textarea
              ref={textareaRef}
              value={input}
              disabled={sending}
              onChange={(event) => {
                setInput(event.target.value);
                setReferenceCursorPos(event.target.selectionStart);
              }}
              onClick={(event) => setReferenceCursorPos(event.currentTarget.selectionStart)}
              onKeyUp={(event) => setReferenceCursorPos(event.currentTarget.selectionStart)}
              onPaste={handlePaste}
              onCompositionStart={() => { composingRef.current = true; }}
              onCompositionEnd={() => { composingRef.current = false; }}
              onKeyDown={(event) => {
                if ((event.key === "Enter" || event.key === "Tab") && visibleReferences.length > 0 && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  const first = visibleReferences[0];
                  if (first) selectReference(first);
                  return;
                }
                if (shouldSubmitAgentComposerInput(event, "enter", composingRef.current)) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder="追加消息..."
              rows={1}
              className="max-h-[50vh] min-h-[26px] flex-1 resize-none overflow-y-auto bg-transparent py-0.5 text-sm leading-normal text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-tertiary)] disabled:cursor-not-allowed disabled:opacity-60"
              data-tokenicode-input
            />
            <button type="button" className="rounded-lg p-1.5 text-[var(--color-text-tertiary)] transition-smooth hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]" onClick={() => void chooseFiles()} title="Attach files">
              <PaperclipIcon className="h-4 w-4" />
            </button>
            {isRunning ? (
              <button type="button" data-testid="stop-button" className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-red-500/15 text-red-500 transition-smooth hover:bg-red-500/25" onClick={onStopGeneration} title="Stop">
                <SquareIcon className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button type="button" data-testid="send-button" disabled={sending || (!input.trim() && pendingAttachments.length === 0)} className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--color-accent)] text-[var(--color-text-inverse)] transition-smooth hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-30" onClick={() => void send()} title="Send">
                {sending ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <ArrowRightIcon className="h-4 w-4" />}
              </button>
            )}
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(event) => { const files = Array.from(event.target.files ?? []); event.currentTarget.value = ""; void addFiles(files); }} />
          <div className="relative">
            <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)]/50 px-2 py-1 text-xs text-[var(--color-text-muted)] transition-smooth hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]" onClick={() => setPermissionMenuOpen((open) => !open)}>
              Bypass
              <span className="text-[10px]">⌄</span>
            </button>
            {permissionMenuOpen ? <PermissionMenu value={permissionMode} onSelect={(mode) => { onPermissionModeChange(mode); setPermissionMenuOpen(false); }} /> : null}
          </div>
          <button type="button" className="rounded-lg px-2 py-1 text-xs text-[var(--color-text-muted)] transition-smooth hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]" onClick={() => onOpenWorkspaceTab("overview")}>回退</button>
          <div className="flex-1" />
          <span className="text-[10px] text-[var(--color-text-tertiary)]/60">↩ 发送 · ⇧↩ 换行</span>
        </div>
      </div>
    </div>
  );
}

function ReferencePopover({ references, onSelect }: { references: AgentComposerReference[]; onSelect: (reference: AgentComposerReference) => void }) {
  return (
    <div className="absolute bottom-[calc(100%+8px)] left-0 right-0 z-30 max-h-[278px] overflow-y-auto rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-1.5 shadow-[var(--shadow-lg)] md:left-0 md:right-auto md:w-[460px]">
      {references.map((reference) => (
        <button key={reference.id} type="button" className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left transition-smooth hover:bg-[var(--color-bg-secondary)]" onClick={() => onSelect(reference)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-[var(--color-text-primary)]">{reference.label}</span>
            <span className="block truncate text-[11px] text-[var(--color-text-muted)]">{reference.detail}</span>
          </span>
          <span className="max-w-[112px] shrink-0 truncate font-mono text-[10px] text-[var(--color-text-tertiary)]">{reference.insertText}</span>
        </button>
      ))}
    </div>
  );
}

function ReferenceChips({ references, onRemove }: { references: AgentComposerReference[]; onRemove: (id: string) => void }) {
  return <div className="mb-2 flex flex-wrap gap-1.5">{references.map((reference) => <button key={reference.id} type="button" className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)] px-2 py-1 text-[11px] text-[var(--color-text-muted)]" onClick={() => onRemove(reference.id)}>{reference.label}<XIcon className="h-3 w-3" /></button>)}</div>;
}

function AttachmentChips({ attachments, error, onRemove }: { attachments: PendingAgentAttachment[]; error: string; onRemove: (id: string) => void }) {
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {attachments.map((attachment) => <button key={attachment.id} type="button" className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)] px-2 py-1 text-[11px] text-[var(--color-text-muted)]" onClick={() => onRemove(attachment.id)}>{attachment.fileName}<span className="opacity-60">{formatBytes(attachment.sizeBytes)}</span><XIcon className="h-3 w-3" /></button>)}
      {error ? <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-700">{error}</span> : null}
    </div>
  );
}

function PermissionMenu({ value, onSelect }: { value: PermissionMode; onSelect: (mode: PermissionMode) => void }) {
  const items: Array<{ value: PermissionMode; label: string }> = [
    { value: "full-access", label: "Bypass" },
    { value: "auto-risk", label: "Auto" },
    { value: "ask", label: "Ask" },
  ];
  return <div className="absolute bottom-full left-0 z-40 mb-1 min-w-[140px] overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-1 shadow-[var(--shadow-lg)]">{items.map((item) => <button key={item.value} type="button" className={cn("flex w-full items-center rounded-md px-3 py-1.5 text-left text-xs transition-smooth hover:bg-[var(--color-bg-secondary)]", value === item.value ? "font-medium text-[var(--color-accent)]" : "text-[var(--color-text-muted)]")} onClick={() => onSelect(item.value)}>{item.label}</button>)}</div>;
}

