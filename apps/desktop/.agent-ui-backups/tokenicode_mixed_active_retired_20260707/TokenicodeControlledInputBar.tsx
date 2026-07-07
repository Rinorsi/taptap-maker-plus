import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PaperclipIcon } from "lucide-react";
import type { AgentContextSnapshot, AgentMessageAttachmentInput, AgentMessageReferenceInput } from "../api";
import { buildAgentComposerReferences, filterAgentComposerReferences, findAgentComposerReferenceTrigger, replaceAgentComposerReferenceToken } from "../chat/types";
import { readAgentComposerDraft, readAgentComposerDraftAttachments, writeAgentComposerDraft, type AgentComposerDraftAttachment } from "../chat/composerDraft";
import { shouldSubmitAgentComposerInput } from "../chat/sendShortcut";
import { FileUploadChips } from "./upstream/components/chat/FileUploadChips";
import { ModelSelector } from "./upstream/components/chat/ModelSelector";
import { ModeSelector } from "./upstream/components/chat/ModeSelector";
import { SlashCommandPopover, getFilteredCommandList } from "./upstream/components/chat/SlashCommandPopover";
import { TiptapEditor, type TiptapEditorHandle } from "./upstream/components/chat/TiptapEditor";
import { useCommandStore } from "./upstream/stores/commandStore";
import { useSettingsStore } from "./upstream/stores/settingsStore";
import type { FileAttachment } from "./upstream/hooks/useFileAttachments";
import type { UnifiedCommand } from "./upstream/lib/tauri-bridge";

export type TokenicodeInputAttachment = AgentMessageAttachmentInput & {
  id?: string;
  previewUrl?: string;
};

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

function attachmentKindFromMime(mimeType: string) {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("text/") || mimeType.includes("json") || mimeType.includes("xml")) return "text";
  return "file";
}

function toUpstreamFileAttachment(attachment: TokenicodeInputAttachment): FileAttachment {
  const path = attachment.path ?? attachment.dataUrl ?? attachment.fileName;
  return {
    id: attachment.id ?? `${attachment.fileName}:${attachment.sizeBytes}:${path}`,
    name: attachment.fileName,
    path,
    size: attachment.sizeBytes,
    type: attachment.mimeType,
    isImage: attachmentKindFromMime(attachment.mimeType) === "image",
    preview: attachment.previewUrl ?? attachment.dataUrl,
  };
}

const BUILTIN_COMMANDS: UnifiedCommand[] = [
  {
    name: "/ask",
    description: "切换到询问模式。",
    source: "builtin",
    category: "builtin",
    has_args: false,
    immediate: true,
    execution: "ui",
  },
  {
    name: "/plan",
    description: "切换到计划模式。",
    source: "builtin",
    category: "builtin",
    has_args: false,
    immediate: true,
    execution: "ui",
  },
  {
    name: "/code",
    description: "切换到执行模式。",
    source: "builtin",
    category: "builtin",
    has_args: false,
    immediate: true,
    execution: "ui",
  },
  {
    name: "/bypass",
    description: "切换到自动执行模式。",
    source: "builtin",
    category: "builtin",
    has_args: false,
    immediate: true,
    execution: "ui",
  },
];

const COMMAND_MODE_BY_NAME: Record<string, "ask" | "plan" | "code" | "bypass"> = {
  "/ask": "ask",
  "/plan": "plan",
  "/code": "code",
  "/bypass": "bypass",
};

export function TokenicodeControlledInputBar({
  context,
  scope,
  disabled,
  sending,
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
  const [slashQuery, setSlashQuery] = useState("");
  const [slashVisible, setSlashVisible] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const editorRef = useRef<TiptapEditorHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const references = useMemo(() => buildAgentComposerReferences(context), [context]);
  const trigger = findAgentComposerReferenceTrigger(content, referenceCursor);
  const filteredReferences = useMemo(() => trigger ? filterAgentComposerReferences(references, trigger.filter).slice(0, 8) : [], [references, trigger]);
  const slashCommands = useCommandStore((store) => store.commands);
  const availableCommands = slashCommands.length > 0 ? slashCommands : BUILTIN_COMMANDS;
  const filteredCommands = useMemo(() => getFilteredCommandList(availableCommands, slashQuery), [availableCommands, slashQuery]);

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
        previewUrl: file.type.startsWith("image/") ? dataUrl : undefined,
      });
    }
    setAttachments((items) => [...items, ...next]);
  }

  function insertReference(reference: AgentMessageReferenceInput) {
    const replaced = replaceAgentComposerReferenceToken(content, referenceCursor, reference.insertText);
    setContent(replaced.value);
    editorRef.current?.setText(replaced.value);
    setReferenceCursor(replaced.cursorPos);
    setSelectedReferences((items) => items.some((item) => item.id === reference.id) ? items : [...items, reference]);
    window.requestAnimationFrame(() => editorRef.current?.focus());
  }

  function detectSlashCommand(text: string) {
    const firstLine = text.split("\n")[0] ?? "";
    if (firstLine.startsWith("/")) {
      setSlashQuery(firstLine.slice(1));
      setSlashVisible(true);
      setSlashIndex(0);
      return;
    }
    setSlashVisible(false);
  }

  function selectSlashCommand(command: UnifiedCommand) {
    setSlashVisible(false);
    const mode = COMMAND_MODE_BY_NAME[command.name.toLowerCase()];
    if (mode) {
      useSettingsStore.getState().setSessionMode(mode);
      setContent("");
      editorRef.current?.setText("");
      return;
    }
    const nextText = command.has_args ? `${command.name} ` : command.name;
    setContent(nextText);
    editorRef.current?.setText(nextText);
    window.requestAnimationFrame(() => editorRef.current?.focus());
  }

  const submitComposer = useCallback(async () => {
    const currentText = editorRef.current?.getText() ?? content;
    const currentAttachments = attachments;
    const currentReferences = selectedReferences;
    if (disabled || sending) return;
    if (!currentText.trim() && currentAttachments.length === 0) return;
    await onSendMessage(
      currentText,
      currentAttachments.map(({ id: _id, previewUrl: _previewUrl, ...attachment }) => attachment),
      currentReferences,
    );
    setContent("");
    editorRef.current?.setText("");
    setAttachments([]);
    setSelectedReferences([]);
    setSlashVisible(false);
    writeAgentComposerDraft(window.localStorage, scope, "", []);
  }, [attachments, content, disabled, onSendMessage, scope, selectedReferences, sending]);

  function handleKeyDown(event: KeyboardEvent): boolean | void {
    if (slashVisible) {
      const count = filteredCommands.length;
      if (event.key === "ArrowUp" && count > 0) {
        event.preventDefault();
        setSlashIndex((value) => (value - 1 + count) % count);
        return true;
      }
      if (event.key === "ArrowDown" && count > 0) {
        event.preventDefault();
        setSlashIndex((value) => (value + 1) % count);
        return true;
      }
      if ((event.key === "Tab" || event.key === "Enter") && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.isComposing) {
        const command = filteredCommands[slashIndex];
        if (command) {
          event.preventDefault();
          selectSlashCommand(command);
          return true;
        }
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setSlashVisible(false);
        return true;
      }
    }

    if (event.key !== "Enter") return;
    if (event.isComposing || event.keyCode === 229) return;
    if (shouldSubmitAgentComposerInput(event)) {
      event.preventDefault();
      void submitComposer();
      return true;
    }
    return false;
  }

  return (
    <div className="relative" data-tokenicode-input-bar data-tokenicode-controlled-input-bar>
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
        <div className="mb-2">
          <FileUploadChips
            files={attachments.map(toUpstreamFileAttachment)}
            onRemove={(id) => setAttachments((items) => items.filter((item) => (item.id ?? `${item.fileName}:${item.sizeBytes}`) !== id))}
          />
        </div>
      ) : null}

      <div className="relative">
        <SlashCommandPopover
          query={slashQuery}
          visible={slashVisible}
          selectedIndex={slashIndex}
          onSelect={selectSlashCommand}
          onClose={() => setSlashVisible(false)}
        />
        <div className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-bg-input px-4 py-2.5 transition-smooth group/input focus-within:border-border-focus focus-within:shadow-glow">
          <TiptapEditor
            ref={editorRef}
            data-chat-input
            editable={!disabled && !sending}
            onUpdate={(text) => {
              setContent(text);
              setReferenceCursor(text.length);
              detectSlashCommand(text);
            }}
            onKeyDown={handleKeyDown}
            onPaste={(event) => {
              const pastedFiles = event.clipboardData?.files;
              if (pastedFiles && pastedFiles.length > 0) {
                event.preventDefault();
                void addFiles(pastedFiles);
                return true;
              }
              return false;
            }}
            placeholder={sending ? "Agent 正在工作，可停止后继续..." : "给 Agent 发消息..."}
            className="min-h-[28px] max-h-[220px] flex-1 overflow-y-auto bg-transparent py-0.5 text-sm leading-normal text-text-primary outline-none placeholder:text-text-tertiary"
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
        <ModeSelector disabled={sending} />
        <ModelSelector disabled={sending} />
        <span className="text-[10px] text-text-tertiary/60">Enter 发送 · Shift Enter 换行 · / 命令</span>
        <div className="flex-1" />
        {selectedReferences.length > 0 ? <span className="text-[10px] text-text-tertiary">{selectedReferences.length} 个引用</span> : null}
      </div>
    </div>
  );
}
