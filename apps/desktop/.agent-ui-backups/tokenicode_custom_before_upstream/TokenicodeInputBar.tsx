import {
  ArrowUpIcon,
  BookOpenIcon,
  CheckIcon,
  ClipboardListIcon,
  EyeIcon,
  FileIcon,
  FileUpIcon,
  FolderUpIcon,
  Gamepad2Icon,
  Loader2Icon,
  LogsIcon,
  MessageCircleQuestionIcon,
  PaperclipIcon,
  PlusIcon,
  ShieldCheckIcon,
  SquareIcon,
  TargetIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentType,
  type DragEvent,
} from "react";
import { cn } from "../../../lib/utils";
import type {
  AgentContextSnapshot,
  AgentMessageAttachmentInput,
  AgentMessageReferenceInput,
} from "../api";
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
  type AgentComposerReferenceKind,
} from "../chat/types";
import type { AgentWorkspaceTab } from "../types";
import {
  draftAttachmentToPendingAttachment,
  fileToPendingAttachment,
  formatBytes,
  MAX_PENDING_ATTACHMENT_BYTES,
  MAX_PENDING_ATTACHMENTS,
  MAX_PENDING_PATH_ATTACHMENT_BYTES,
  pendingAttachmentToDraftAttachment,
  selectNativePathAttachments,
  textToPendingAttachment,
  type PendingAgentAttachment,
  type PermissionMode,
  type WorkStatusMode,
  LONG_PASTE_ATTACHMENT_CHARS,
} from "./utils";

type TokenicodeInputBarProps = {
  draftScope: string;
  context?: AgentContextSnapshot;
  activeRunCount: number;
  disabled?: boolean;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void;
  onOpenWorkspaceTab: (tab: AgentWorkspaceTab) => void;
  onSendMessage: (
    content: string,
    attachments?: AgentMessageAttachmentInput[],
    references?: AgentMessageReferenceInput[],
  ) => Promise<void>;
  onStopGeneration: () => void;
};

const permissionModes: Array<{
  value: PermissionMode;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { value: "ask", label: "请求批准", description: "敏感操作先停下等待确认", icon: MessageCircleQuestionIcon },
  { value: "auto-risk", label: "替我批准", description: "低风险动作自动继续，高风险再询问", icon: ShieldCheckIcon },
  { value: "full-access", label: "完全访问权限", description: "项目沙箱内按目标直接推进", icon: ShieldCheckIcon },
];

const workStatusModes: Array<{
  value: Exclude<WorkStatusMode, "default">;
  label: string;
  description: string;
  prompt: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { value: "readonly", label: "只读模式", description: "只分析和回答，不主动修改文件", prompt: "只读模式：先读取证据并分析，不要修改文件。", icon: EyeIcon },
  { value: "ask", label: "询问模式", description: "先给选项，再等用户选", prompt: "询问模式：先给出清晰选项并等待我选择。", icon: MessageCircleQuestionIcon },
  { value: "plan", label: "计划模式", description: "先拆计划和验收点", prompt: "计划模式：先输出迁移计划、影响面和验收命令。", icon: ClipboardListIcon },
  { value: "goal", label: "目标模式", description: "持续推进直到目标完成", prompt: "目标模式：持续推进这个目标，完成一个切片后自动进入下一个切片。", icon: TargetIcon },
  { value: "learn", label: "学习模式", description: "沉淀为项目知识", prompt: "学习模式：执行后把可复用经验整理成项目知识。", icon: BookOpenIcon },
];

const defaultWorkStatusMode = {
  value: "default" as const,
  label: "默认模式",
  description: "不额外指定工作流",
  icon: CheckIcon,
};

const slashCommandOptions: Array<{
  command: string;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  enabled: boolean;
  action:
    | { type: "openTab"; tab: AgentWorkspaceTab }
    | { type: "openPermissionMenu" }
    | { type: "openWorkStatusMenu" }
    | { type: "setWorkStatus"; mode: WorkStatusMode }
    | { type: "insertText"; text: string }
    | { type: "disabled" };
}> = [
  { command: "/mcp", label: "MCP", description: "打开 Maker 工具和 MCP 状态", icon: WrenchIcon, enabled: true, action: { type: "openTab", tab: "tools" } },
  { command: "/日志", label: "日志", description: "查看构建日志和游戏日志", icon: LogsIcon, enabled: true, action: { type: "openTab", tab: "logs" } },
  { command: "/文件", label: "文件", description: "打开项目文件上下文", icon: FolderUpIcon, enabled: true, action: { type: "openTab", tab: "files" } },
  { command: "/预览", label: "预览", description: "把当前游戏预览加入上下文", icon: EyeIcon, enabled: true, action: { type: "insertText", text: "@预览:当前游戏画面 " } },
  { command: "/目标", label: "目标模式", description: "让 Agent 持续推进当前目标", icon: TargetIcon, enabled: true, action: { type: "setWorkStatus", mode: "goal" } },
  { command: "/计划模式", label: "计划模式", description: "先计划、列验收，再执行", icon: ClipboardListIcon, enabled: true, action: { type: "setWorkStatus", mode: "plan" } },
  { command: "/只读", label: "只读", description: "只读取证据和分析", icon: EyeIcon, enabled: true, action: { type: "setWorkStatus", mode: "readonly" } },
  { command: "/询问", label: "询问", description: "先询问或给出选项", icon: MessageCircleQuestionIcon, enabled: true, action: { type: "setWorkStatus", mode: "ask" } },
  { command: "/权限", label: "权限", description: "切换审批策略", icon: ShieldCheckIcon, enabled: true, action: { type: "openPermissionMenu" } },
  { command: "/状态", label: "状态", description: "切换工作状态", icon: ClipboardListIcon, enabled: true, action: { type: "openWorkStatusMenu" } },
  { command: "/记忆", label: "记忆", description: "记忆能力后续接入", icon: BookOpenIcon, enabled: false, action: { type: "disabled" } },
];

const referenceKindIcons: Record<AgentComposerReferenceKind, ComponentType<{ className?: string }>> = {
  project: FolderUpIcon,
  tool: WrenchIcon,
  asset: Gamepad2Icon,
  task: ClipboardListIcon,
  "build-log": LogsIcon,
  "runtime-log": LogsIcon,
  preview: EyeIcon,
  knowledge: BookOpenIcon,
};

export function TokenicodeInputBar({
  draftScope,
  context,
  activeRunCount,
  disabled,
  permissionMode,
  onPermissionModeChange,
  onOpenWorkspaceTab,
  onSendMessage,
  onStopGeneration,
}: TokenicodeInputBarProps) {
  const [input, setInput] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const [permissionMenuOpen, setPermissionMenuOpen] = useState(false);
  const [workStatusMenuOpen, setWorkStatusMenuOpen] = useState(false);
  const [workStatusMode, setWorkStatusMode] = useState<WorkStatusMode>("default");
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [referenceMenuOpen, setReferenceMenuOpen] = useState(false);
  const [referenceCursorPos, setReferenceCursorPos] = useState(0);
  const [referenceSelectedIndex, setReferenceSelectedIndex] = useState(0);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAgentAttachment[]>([]);
  const [selectedReferences, setSelectedReferences] = useState<AgentMessageReferenceInput[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const composerShellRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const restoredDraftScopeRef = useRef("");
  const skipDraftWriteRef = useRef(false);
  const isRunning = activeRunCount > 0;
  const selectedPermissionMode = permissionModes.find((mode) => mode.value === permissionMode) ?? permissionModes[0];
  const selectedWorkStatusMode = workStatusModes.find((mode) => mode.value === workStatusMode) ?? defaultWorkStatusMode;
  const references = useMemo(() => buildAgentComposerReferences(context), [context]);
  const referenceTrigger = findAgentComposerReferenceTrigger(input, referenceCursorPos);
  const visibleReferences = useMemo(
    () => (referenceTrigger ? filterAgentComposerReferences(references, referenceTrigger.filter) : []),
    [referenceTrigger, references],
  );
  const slashQuery = input.startsWith("/") ? input.slice(1).trim().toLowerCase() : "";
  const visibleSlashCommands = slashCommandOptions.filter((option) => {
    if (!input.startsWith("/")) return false;
    if (!slashQuery) return true;
    return option.command.toLowerCase().includes(slashQuery) || option.label.toLowerCase().includes(slashQuery);
  });

  useEffect(() => {
    restoredDraftScopeRef.current = draftScope;
    skipDraftWriteRef.current = true;
    setInput(readAgentComposerDraft(localStorage, draftScope));
    setPendingAttachments(readAgentComposerDraftAttachments(localStorage, draftScope).map(draftAttachmentToPendingAttachment));
    setSelectedReferences([]);
    setSlashMenuOpen(false);
    setReferenceMenuOpen(false);
  }, [draftScope]);

  useEffect(() => {
    if (restoredDraftScopeRef.current !== draftScope) return;
    if (skipDraftWriteRef.current) {
      skipDraftWriteRef.current = false;
      return;
    }
    writeAgentComposerDraft(
      localStorage,
      draftScope,
      input,
      pendingAttachments.map(pendingAttachmentToDraftAttachment),
    );
  }, [draftScope, input, pendingAttachments]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(180, Math.max(46, textarea.scrollHeight))}px`;
  }, [input]);

  useEffect(() => {
    if (!isExpanded && !permissionMenuOpen && !workStatusMenuOpen && !slashMenuOpen && !referenceMenuOpen) return;
    const closeMenusOnOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && composerShellRef.current?.contains(target)) return;
      setIsExpanded(false);
      setPermissionMenuOpen(false);
      setWorkStatusMenuOpen(false);
      setSlashMenuOpen(false);
      setReferenceMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeMenusOnOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", closeMenusOnOutsidePointerDown, true);
  }, [isExpanded, permissionMenuOpen, referenceMenuOpen, slashMenuOpen, workStatusMenuOpen]);

  useEffect(() => {
    setReferenceSelectedIndex(0);
  }, [referenceTrigger?.filter]);

  function updateInput(nextValue: string, cursorPos: number) {
    setInput(nextValue);
    setSlashMenuOpen(nextValue.startsWith("/"));
    const nextTrigger = findAgentComposerReferenceTrigger(nextValue, cursorPos);
    setReferenceCursorPos(cursorPos);
    setReferenceMenuOpen(Boolean(nextTrigger && references.length > 0));
    if (nextTrigger) setSlashMenuOpen(false);
  }

  async function addFiles(files: File[]) {
    setAttachmentError("");
    const nextFiles = files.slice(0, Math.max(0, MAX_PENDING_ATTACHMENTS - pendingAttachments.length));
    if (files.length > nextFiles.length) {
      setAttachmentError(`单条消息最多支持 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
    }
    const converted: PendingAgentAttachment[] = [];
    for (const file of nextFiles) {
      if (file.size > MAX_PENDING_ATTACHMENT_BYTES) {
        setAttachmentError(`附件 ${file.name} 超过 ${Math.floor(MAX_PENDING_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
        continue;
      }
      converted.push(await fileToPendingAttachment(file));
    }
    if (converted.length) setPendingAttachments((current) => [...current, ...converted]);
  }

  function addPathAttachments(attachments: PendingAgentAttachment[]) {
    setAttachmentError("");
    const nextAttachments = attachments.slice(0, Math.max(0, MAX_PENDING_ATTACHMENTS - pendingAttachments.length));
    if (attachments.length > nextAttachments.length) {
      setAttachmentError(`单条消息最多支持 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
    }
    const accepted = nextAttachments.filter((attachment) => {
      if (attachment.sizeBytes > MAX_PENDING_PATH_ATTACHMENT_BYTES) {
        setAttachmentError(`附件 ${attachment.fileName} 超过 ${Math.floor(MAX_PENDING_PATH_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
        return false;
      }
      return Boolean(attachment.path);
    });
    if (accepted.length) setPendingAttachments((current) => [...current, ...accepted]);
  }

  async function chooseAttachmentFiles() {
    try {
      const nativeAttachments = await selectNativePathAttachments();
      if (nativeAttachments) {
        addPathAttachments(nativeAttachments);
        return;
      }
    } catch (caught) {
      setAttachmentError(caught instanceof Error ? caught.message : String(caught));
    }
    fileInputRef.current?.click();
  }

  function removePendingAttachment(id: string) {
    setPendingAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  function removeSelectedReference(id: string) {
    setSelectedReferences((current) => current.filter((reference) => reference.id !== id));
  }

  function selectReference(reference: AgentComposerReference) {
    const next = replaceAgentComposerReferenceToken(input, referenceCursorPos, reference.insertText);
    setInput(next.value);
    setSelectedReferences((current) => current.some((item) => item.id === reference.id) ? current : [...current, reference]);
    setReferenceCursorPos(next.cursorPos);
    setReferenceMenuOpen(false);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(next.cursorPos, next.cursorPos);
    });
  }

  function applyWorkStatusMode(mode: WorkStatusMode) {
    setWorkStatusMode(mode);
    if (mode === "default") return;
    const selectedMode = workStatusModes.find((item) => item.value === mode);
    if (!selectedMode) return;
    const prefix = input.trim() ? `${input.trimEnd()}\n\n` : "";
    setInput(`${prefix}${selectedMode.prompt}\n`);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function selectSlashCommand(option: (typeof slashCommandOptions)[number]) {
    if (!option.enabled) return;
    const action = option.action;
    if (option.action.type === "openTab") {
      onOpenWorkspaceTab(option.action.tab);
      setInput("");
    } else if (action.type === "openPermissionMenu") {
      setPermissionMenuOpen(true);
      setWorkStatusMenuOpen(false);
    } else if (action.type === "openWorkStatusMenu") {
      setWorkStatusMenuOpen(true);
      setPermissionMenuOpen(false);
    } else if (action.type === "setWorkStatus") {
      applyWorkStatusMode(action.mode);
    } else if (action.type === "insertText") {
      setInput(action.text);
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
        textareaRef.current?.setSelectionRange(action.text.length, action.text.length);
      });
    }
    setSlashMenuOpen(false);
  }

  async function sendComposerMessage() {
    const text = input.trim();
    if (!text && pendingAttachments.length === 0) return;
    const content = text || "请查看附件。";
    const previousInput = input;
    const previousAttachments = pendingAttachments;
    const previousReferences = selectedReferences;
    setSending(true);
    setAttachmentError("");
    setInput("");
    setPendingAttachments([]);
    setSelectedReferences([]);
    setSlashMenuOpen(false);
    setReferenceMenuOpen(false);
    clearAgentComposerDraft(localStorage, draftScope);
    try {
      await onSendMessage(
        content,
        previousAttachments.map(({ id, previewUrl, ...attachment }) => attachment),
        previousReferences,
      );
    } catch (caught) {
      setInput(previousInput);
      setPendingAttachments(previousAttachments);
      setSelectedReferences(previousReferences);
      setAttachmentError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSending(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    event.preventDefault();
    setDragging(false);
    void addFiles(files);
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
      setAttachmentError(`单条消息最多支持 ${MAX_PENDING_ATTACHMENTS} 个附件。`);
      return;
    }
    const attachment = textToPendingAttachment(text);
    if (attachment.sizeBytes > MAX_PENDING_ATTACHMENT_BYTES) {
      setAttachmentError(`粘贴文本超过 ${Math.floor(MAX_PENDING_ATTACHMENT_BYTES / 1024 / 1024)} MB 限制。`);
      return;
    }
    setAttachmentError("已将长文本粘贴为文本附件，发送后会进入上下文预览。");
    setPendingAttachments((current) => [...current, attachment]);
  }

  return (
    <div className="relative px-4 pb-2 pt-4">
      <div className="mx-auto max-w-3xl">
        <SelectedReferences references={selectedReferences} onRemove={removeSelectedReference} />
        <PendingAttachmentTray attachments={pendingAttachments} error={attachmentError} onRemove={removePendingAttachment} />
        <div
          ref={composerShellRef}
          className={cn(
            "relative rounded-2xl border bg-[var(--color-bg-input)] px-4 py-2.5 transition-smooth focus-within:border-[var(--color-border-focus)] focus-within:shadow-[var(--shadow-glow)]",
            dragging ? "border-[var(--color-border-focus)] bg-[var(--color-bg-secondary)]" : "border-[var(--color-border)]",
          )}
          onDrop={handleDrop}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) {
              event.preventDefault();
              setDragging(true);
            }
          }}
          onDragLeave={() => setDragging(false)}
        >
          <TextareaPopoverLayer
            slashMenuOpen={slashMenuOpen}
            visibleSlashCommands={visibleSlashCommands}
            referenceMenuOpen={referenceMenuOpen}
            visibleReferences={visibleReferences}
            referenceSelectedIndex={referenceSelectedIndex}
            onSelectSlashCommand={selectSlashCommand}
            onSelectReference={selectReference}
            onHoverReference={setReferenceSelectedIndex}
          />
          <textarea
            ref={textareaRef}
            value={input}
            disabled={disabled || sending}
            onChange={(event) => updateInput(event.target.value, event.target.selectionStart)}
            onClick={(event) => updateInput(input, event.currentTarget.selectionStart)}
            onKeyUp={(event) => {
              if (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete") return;
              updateInput(input, event.currentTarget.selectionStart);
            }}
            onPaste={handlePaste}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            onKeyDown={(event) => {
              const cursorPos = event.currentTarget.selectionStart;
              setReferenceCursorPos(cursorPos);
              if (event.key === "/" && !input) setSlashMenuOpen(true);
              if (event.key === "@" && references.length > 0) {
                setReferenceMenuOpen(true);
                setSlashMenuOpen(false);
              }
              if (event.key === "Escape" && (slashMenuOpen || referenceMenuOpen)) {
                event.preventDefault();
                setSlashMenuOpen(false);
                setReferenceMenuOpen(false);
                return;
              }
              if (referenceMenuOpen && visibleReferences.length > 0) {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setReferenceSelectedIndex((index) => (index + 1) % visibleReferences.length);
                  return;
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setReferenceSelectedIndex((index) => (index - 1 + visibleReferences.length) % visibleReferences.length);
                  return;
                }
                if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  const selectedReference = visibleReferences[referenceSelectedIndex] ?? visibleReferences[0];
                  if (selectedReference) selectReference(selectedReference);
                  return;
                }
              }
              if (slashMenuOpen && visibleSlashCommands.length > 0) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  return;
                }
                if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  selectSlashCommand(visibleSlashCommands[0]);
                  return;
                }
              }
              if (shouldSubmitAgentComposerInput(event, "enter", composingRef.current)) {
                event.preventDefault();
                void sendComposerMessage();
              }
            }}
            placeholder="追加消息..."
            rows={1}
            className="max-h-[50vh] min-h-[26px] w-full resize-none overflow-y-auto bg-transparent px-0 py-0.5 text-sm leading-normal text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-tertiary)] disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Agent Message Input"
            data-tokenicode-input
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.currentTarget.value = "";
              void addFiles(files);
            }}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <AttachmentMenu
                open={isExpanded}
                onOpenChange={setIsExpanded}
                onChooseFiles={() => void chooseAttachmentFiles()}
                onOpenFilesTab={() => onOpenWorkspaceTab("files")}
                onOpenOverviewTab={() => onOpenWorkspaceTab("overview")}
              />
              <PermissionModeButton
                open={permissionMenuOpen}
                selectedMode={selectedPermissionMode}
                permissionMode={permissionMode}
                onOpenChange={(open) => {
                  setPermissionMenuOpen(open);
                  if (open) setWorkStatusMenuOpen(false);
                }}
                onSelect={(mode) => {
                  onPermissionModeChange(mode);
                  setPermissionMenuOpen(false);
                }}
              />
              <WorkStatusButton
                open={workStatusMenuOpen}
                workStatusMode={workStatusMode}
                selectedMode={selectedWorkStatusMode}
                onOpenChange={(open) => {
                  setWorkStatusMenuOpen(open);
                  if (open) setPermissionMenuOpen(false);
                }}
                onSelect={(mode) => {
                  applyWorkStatusMode(mode);
                  setWorkStatusMenuOpen(false);
                }}
                onClear={() => setWorkStatusMode("default")}
              />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden text-[10px] text-[var(--color-text-tertiary)]/60 sm:inline">↩ 发送 · ⇧↩ 换行</span>
              {isRunning ? (
                <button
                  type="button"
                  data-testid="stop-button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-rose-100 text-rose-500 shadow-sm transition-colors hover:bg-rose-200"
                  onClick={onStopGeneration}
                  title="停止生成"
                >
                  <SquareIcon className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="send-button"
                  disabled={disabled || sending || (!input.trim() && pendingAttachments.length === 0)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--color-accent)] text-[var(--color-text-inverse)] shadow-[var(--shadow-sm)] transition-all hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--color-bg-tertiary)] disabled:text-[var(--color-text-tertiary)]"
                  onClick={() => void sendComposerMessage()}
                  title="发送消息"
                >
                  {sending ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <ArrowUpIcon className="h-4 w-4" />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TextareaPopoverLayer({
  slashMenuOpen,
  visibleSlashCommands,
  referenceMenuOpen,
  visibleReferences,
  referenceSelectedIndex,
  onSelectSlashCommand,
  onSelectReference,
  onHoverReference,
}: {
  slashMenuOpen: boolean;
  visibleSlashCommands: typeof slashCommandOptions;
  referenceMenuOpen: boolean;
  visibleReferences: AgentComposerReference[];
  referenceSelectedIndex: number;
  onSelectSlashCommand: (option: (typeof slashCommandOptions)[number]) => void;
  onSelectReference: (reference: AgentComposerReference) => void;
  onHoverReference: (index: number) => void;
}) {
  return (
    <>
      <AnimatePresence>
        {slashMenuOpen && visibleSlashCommands.length ? (
          <motion.div
            className="absolute bottom-[calc(100%+8px)] left-0 right-0 z-30 max-h-[278px] overflow-y-auto rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-1.5 shadow-[0_18px_60px_rgba(0,0,0,0.20)] md:left-4 md:right-auto md:w-[460px]"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
          >
            {visibleSlashCommands.map((option) => (
              <button
                key={option.command}
                type="button"
                disabled={!option.enabled}
                className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left transition-colors hover:bg-[var(--color-bg-secondary)] disabled:cursor-not-allowed disabled:opacity-45"
                onClick={() => onSelectSlashCommand(option)}
              >
                <option.icon className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-[var(--color-text-primary)]">{option.command}</span>
                  <span className="block truncate text-[11px] text-[var(--color-text-muted)]">{option.description}</span>
                </span>
                <span className="shrink-0 text-[11px] text-[var(--color-text-tertiary)]">{option.label}</span>
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {referenceMenuOpen && visibleReferences.length ? (
          <motion.div
            className="absolute bottom-[calc(100%+8px)] left-0 right-0 z-30 max-h-[278px] overflow-y-auto rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-1.5 shadow-[0_18px_60px_rgba(0,0,0,0.20)] md:left-4 md:right-auto md:w-[460px]"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
          >
            {visibleReferences.map((reference, index) => {
              const ReferenceIcon = referenceKindIcons[reference.kind];
              return (
                <button
                  key={reference.id}
                  type="button"
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left transition-colors hover:bg-[var(--color-bg-secondary)]",
                    index === referenceSelectedIndex && "bg-[var(--color-bg-secondary)]",
                  )}
                  onMouseEnter={() => onHoverReference(index)}
                  onClick={() => onSelectReference(reference)}
                >
                  <ReferenceIcon className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-[var(--color-text-primary)]">{reference.label}</span>
                    <span className="block truncate text-[11px] text-[var(--color-text-muted)]">{reference.detail}</span>
                  </span>
                  <span className="max-w-[112px] shrink-0 truncate font-mono text-[10px] text-[var(--color-text-tertiary)]">{reference.insertText}</span>
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

function AttachmentMenu({
  open,
  onOpenChange,
  onChooseFiles,
  onOpenFilesTab,
  onOpenOverviewTab,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChooseFiles: () => void;
  onOpenFilesTab: () => void;
  onOpenOverviewTab: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        className={cn("inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]", open && "rotate-45 bg-[var(--color-bg-secondary)] text-[var(--color-text-primary)]")}
        onClick={() => onOpenChange(!open)}
        title="添加附件"
      >
        <PlusIcon className="h-4 w-4" />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            className="absolute bottom-full left-0 z-30 mb-2 w-40 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-1.5 shadow-[0_18px_60px_rgba(0,0,0,0.20)]"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
          >
            <MenuButton icon={FileUpIcon} label="上传文件" onClick={() => { onOpenChange(false); onChooseFiles(); }} />
            <MenuButton icon={FolderUpIcon} label="项目文件" onClick={() => { onOpenChange(false); onOpenFilesTab(); }} />
            <div className="my-1 h-px bg-[var(--color-border-subtle)]" />
            <MenuButton icon={Gamepad2Icon} label="项目设定" onClick={() => { onOpenChange(false); onOpenOverviewTab(); }} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function PermissionModeButton({
  open,
  selectedMode,
  permissionMode,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  selectedMode: (typeof permissionModes)[number];
  permissionMode: PermissionMode;
  onOpenChange: (open: boolean) => void;
  onSelect: (mode: PermissionMode) => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors",
          permissionMode === "full-access" ? "bg-[#ff7a2f]/12 text-[#ff7a2f] hover:bg-[#ff7a2f]/18" : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]",
        )}
        onClick={() => onOpenChange(!open)}
      >
        <selectedMode.icon className="h-3.5 w-3.5" />
        {selectedMode.label}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            className="absolute bottom-full left-0 z-30 mb-2 w-[330px] overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-2 shadow-[0_18px_60px_rgba(0,0,0,0.20)]"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
          >
            <div className="px-3 py-2 text-[12px] font-semibold text-[var(--color-text-muted)]">应如何批准 Agent 操作？</div>
            {permissionModes.map((mode) => (
              <button
                key={mode.value}
                type="button"
                className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--color-bg-secondary)]"
                onClick={() => onSelect(mode.value)}
              >
                <mode.icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-[var(--color-text-primary)]">{mode.label}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-[var(--color-text-muted)]">{mode.description}</span>
                </span>
                {permissionMode === mode.value ? <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[var(--color-accent)]" /> : null}
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function WorkStatusButton({
  open,
  workStatusMode,
  selectedMode,
  onOpenChange,
  onSelect,
  onClear,
}: {
  open: boolean;
  workStatusMode: WorkStatusMode;
  selectedMode: typeof defaultWorkStatusMode | (typeof workStatusModes)[number];
  onOpenChange: (open: boolean) => void;
  onSelect: (mode: WorkStatusMode) => void;
  onClear: () => void;
}) {
  if (workStatusMode === "default") {
    return (
      <button
        type="button"
        className="hidden h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] sm:inline-flex"
        onClick={() => onOpenChange(!open)}
      >
        <ClipboardListIcon className="h-3.5 w-3.5" />
        工作状态
      </button>
    );
  }
  return (
    <div className="relative">
      <div className="inline-flex h-8 overflow-hidden rounded-lg bg-[var(--color-bg-secondary)] text-[var(--color-text-muted)]">
        <button type="button" className="inline-flex h-full items-center gap-1.5 px-2.5 text-[12px] font-medium" onClick={() => onOpenChange(!open)}>
          <selectedMode.icon className="h-3.5 w-3.5" />
          {selectedMode.label}
        </button>
        <button type="button" className="inline-flex h-full w-7 items-center justify-center border-l border-[var(--color-border-subtle)] hover:bg-[var(--color-bg-card)] hover:text-[var(--color-text-primary)]" onClick={onClear} title="恢复默认模式">
          <XIcon className="h-3 w-3" />
        </button>
      </div>
      <WorkStatusMenu open={open} workStatusMode={workStatusMode} onSelect={onSelect} />
    </div>
  );
}

function WorkStatusMenu({ open, workStatusMode, onSelect }: { open: boolean; workStatusMode: WorkStatusMode; onSelect: (mode: WorkStatusMode) => void }) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="absolute bottom-full left-0 z-30 mb-2 max-h-[316px] w-[306px] overflow-y-auto rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] p-2 shadow-[0_18px_60px_rgba(0,0,0,0.20)]"
          initial={{ opacity: 0, y: 8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 420, damping: 28 }}
        >
          <div className="px-3 py-2 text-[12px] font-semibold text-[var(--color-text-muted)]">工作状态</div>
          {workStatusModes.map((mode) => (
            <button
              key={mode.value}
              type="button"
              className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--color-bg-secondary)]"
              onClick={() => onSelect(mode.value)}
            >
              <mode.icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-[var(--color-text-primary)]">{mode.label}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-[var(--color-text-muted)]">{mode.description}</span>
              </span>
              {workStatusMode === mode.value ? <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[var(--color-accent)]" /> : null}
            </button>
          ))}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function MenuButton({ icon: Icon, label, onClick }: { icon: ComponentType<{ className?: string }>; label: string; onClick: () => void }) {
  return (
    <button type="button" className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-bg-secondary)]" onClick={onClick}>
      <Icon className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
      {label}
    </button>
  );
}

function SelectedReferences({ references, onRemove }: { references: AgentMessageReferenceInput[]; onRemove: (id: string) => void }) {
  if (!references.length) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-2">
      {references.map((reference) => (
        <span key={reference.id} className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-secondary)] px-2.5 py-1 text-[11px] text-[var(--color-accent)]" title={`${reference.label} · ${reference.detail}`}>
          <span className="truncate">{reference.insertText}</span>
          <button type="button" className="rounded-full p-0.5 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => onRemove(reference.id)} title="移除引用">
            <XIcon className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

function PendingAttachmentTray({
  attachments,
  error,
  onRemove,
}: {
  attachments: PendingAgentAttachment[];
  error: string;
  onRemove: (id: string) => void;
}) {
  if (!attachments.length && !error) return null;
  return (
    <div className="mb-2 flex flex-col gap-2">
      {attachments.length ? (
        <div className="flex flex-wrap gap-2">
          {attachments.map((attachment) => (
            <div key={attachment.id} className="group flex max-w-[280px] items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-card)] px-2.5 py-2 text-[12px] shadow-sm">
              {attachment.previewUrl ? (
                <img src={attachment.previewUrl} alt={attachment.fileName} className="h-9 w-9 rounded-lg object-cover ring-1 ring-[var(--color-border-subtle)]" />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-bg-secondary)] text-[var(--color-text-muted)]">
                  <FileIcon className="h-4 w-4" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-[var(--color-text-primary)]">{attachment.fileName}</span>
                <span className="block truncate text-[11px] text-[var(--color-text-muted)]">{attachment.path ? "路径附件" : attachment.mimeType} · {formatBytes(attachment.sizeBytes)}</span>
              </span>
              <button type="button" className="shrink-0 rounded-full p-1 text-[var(--color-text-tertiary)] opacity-80 transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] group-hover:opacity-100" onClick={() => onRemove(attachment.id)} title="移除附件">
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-[12px] text-amber-700 dark:text-amber-200">
          <PaperclipIcon className="mr-1 inline h-3.5 w-3.5" />
          {error}
        </div>
      ) : null}
    </div>
  );
}
