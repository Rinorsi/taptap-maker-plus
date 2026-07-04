import {
  AlertTriangle,
  Archive,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  Code2,
  Copy,
  ExternalLink,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  FolderGit2,
  Image,
  Loader2,
  MessageSquare,
  Mic2,
  Paperclip,
  Pause,
  Pencil,
  Play,
  RefreshCcw,
  Search,
  Settings,
  Sparkles,
  SplitSquareHorizontal,
  Terminal,
  TimerReset,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "../../../lib/utils";
import { AgentRichParts, AgentMarkdownPart } from "./AgentRichParts";
import { AgentProcessTimeline, type AgentTimelineEvent } from "./AgentProcessTimeline";
import { AgentRuntimeStatusParts } from "./AgentRuntimeStatusParts";
import { buildAgentRuntimeParts } from "./agentRuntimeParts";
import type { AgentMessageRecord } from "../api";

type TranscriptItem = {
  id: string;
  role: "user" | "assistant" | "event";
  label: string;
  meta?: string;
  children: ReactNode;
};

type ToolStepStatus = "queued" | "running" | "success" | "failed" | "paused";

const changedFiles = [
  { path: "apps/web/src/features/agent/api.ts", stat: "+120 -0", tone: "add" },
  { path: "apps/web/src/features/agent/contracts.ts", stat: "+12 -1", tone: "update" },
  { path: "apps/web/src/features/agent/legacy.ts", stat: "+0 -150", tone: "delete" },
  { path: "apps/web/src/features/agent/Thread.tsx -> NewThread.tsx", stat: "+0 -0", tone: "rename" },
];

const attachmentMocks = [
  { icon: <Image className="h-4 w-4" />, title: "screenshot.png", meta: "图片 · 1.2 MB" },
  { icon: <FileVideo className="h-4 w-4" />, title: "demo.mp4", meta: "视频 · 12 MB" },
  { icon: <Mic2 className="h-4 w-4" />, title: "voice.m4a", meta: "音频 · 00:15" },
  { icon: <FileText className="h-4 w-4" />, title: "spec.pdf", meta: "PDF · 3 MB" },
  { icon: <FileText className="h-4 w-4" />, title: "resume.docx", meta: "文档 · 500 KB" },
  { icon: <FileArchive className="h-4 w-4" />, title: "fix.patch", meta: "Patch · 200 lines" },
  { icon: <FileCode2 className="h-4 w-4" />, title: "script.py", meta: "代码 · 1.5 KB" },
  { icon: <File className="h-4 w-4" />, title: "unknown.bin", meta: "其他 · 50 KB" },
];

const coverageItems = [
  "短气泡",
  "长气泡",
  "带图提问",
  "Pending",
  "Tool Approval",
  "Agent 大图",
  "delta 打字机",
  "计划清单",
  "工具 timeline",
  "MCP 调用",
  "命令 stdout",
  "文件修改",
  "unified diff",
  "split diff",
  "patch 状态",
  "Markdown",
  "代码块",
  "表格",
  "附件大全",
  "真实错误流",
  "乐观 UI",
  "Store 状态",
];

const debugTimelineEvents: AgentTimelineEvent[] = [
  {
    type: "reasoning",
    id: "debug-reasoning",
    status: "success",
    title: "分析正式聊天页和 debug 页的视觉差异",
    summary: "确认背景、用户气泡、Markdown、代码块、工具过程没有复用同一套组件。",
    expandedText: "1. 对照 debug 背景色。\n2. 检查正式 Thread 的消息渲染路径。\n3. 抽 AgentProcessTimeline，让 debug 和正式页都能复用。",
  },
  {
    type: "file",
    id: "debug-read-thread",
    status: "success",
    action: "read",
    path: "apps/web/src/features/agent/assistant-ui/Thread.tsx",
    detail: "定位正式聊天页消息、pending、error、markdown、composer 的渲染入口。",
  },
  {
    type: "file",
    id: "debug-read-rich",
    status: "success",
    action: "read",
    path: "apps/web/src/features/agent/components/AgentRichParts.tsx",
    detail: "确认代码块、diff、文件修改、图片、附件 rich part 的共用渲染入口。",
  },
  {
    type: "command",
    id: "debug-command",
    status: "success",
    command: "npm run typecheck --workspace @taptap/web",
    cwd: "G:\\TapTap_Maker\\MCP",
    durationMs: 9600,
    exitCode: 0,
    stdout: "> @taptap/web@0.14.1 typecheck\n> tsc -p tsconfig.json --noEmit\n",
  },
  {
    type: "tool",
    id: "debug-tool",
    status: "success",
    toolName: "apply_patch",
    inputSummary: "新增 AgentProcessTimeline 并把正式 Thread 接入 metadata.timelineEvents。",
    outputSummary: "补齐 process timeline 骨架。",
  },
  {
    type: "fileChange",
    id: "debug-file-change",
    status: "success",
    title: "已修改对话 UI 骨架",
    files: [
      { path: "apps/web/src/features/agent/components/AgentProcessTimeline.tsx", status: "added", stat: "+420" },
      { path: "apps/web/src/features/agent/assistant-ui/Thread.tsx", status: "modified", stat: "+8 -1" },
      { path: "apps/web/src/features/agent/components/AgentDebugConversationGallery.tsx", status: "modified", stat: "+72" },
    ],
    diff: "@@ -1,3 +1,5 @@\n+import { AgentProcessTimeline } from \"./AgentProcessTimeline\";\n+\n export function AgentDebugConversationGallery() {",
  },
];

export function AgentDebugConversationGallery() {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    diff: true,
    error: false,
    splitDiff: false,
    toolArgs1: false,
    toolRes1: false,
    toolArgs2: false,
    toolRes2: false,
  });
  const items = useMemo(() => buildTranscript(expanded, (id) => setExpanded((value) => ({ ...value, [id]: !value[id] }))), [expanded]);

  function closeDebugGallery() {
    const url = new URL(window.location.href);
    url.searchParams.delete("agentUiDebug");
    window.history.pushState(null, "", url);
    window.dispatchEvent(new Event("taptap:agent-ui-debug-change"));
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white text-[#1f2328] dark:bg-[#121315] dark:text-[#f4f6fb]">
      <header className="shrink-0 border-b border-black/10 bg-white/95 px-5 py-3 backdrop-blur dark:border-white/10 dark:bg-[#121315]/95">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#00b8a8] dark:text-[#4de8dc]">
              <Sparkles className="h-4 w-4" /> Agent UI Debug Transcript
            </div>
            <h2 className="mt-1 truncate text-[17px] font-semibold tracking-tight">真实执行转录样本</h2>
          </div>
          <button
            type="button"
            onClick={closeDebugGallery}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 text-[12px] font-medium text-[#4b5563] transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-[#1c1d21] dark:text-[#d1d5db] dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
            退出调试
          </button>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 text-[12px] text-[#667085] dark:text-[#aeb4c1] custom-scrollbar">
          {coverageItems.map((item) => <StateChip key={item} text={item} />)}
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-8 custom-scrollbar">
        <div className="mx-auto flex w-full max-w-[840px] flex-col gap-6">
          {items.map((item) => <TranscriptRow key={item.id} item={item} />)}
        </div>
        <div className="mt-8 flex justify-center">
           <RuntimeGlobalState />
        </div>
      </main>
    </div>
  );
}

function buildTranscript(expanded: Record<string, boolean>, toggle: (id: string) => void): TranscriptItem[] {
  return [
    {
      id: "user-short",
      role: "user",
      label: "You",
      children: <UserBubble>写</UserBubble>,
    },
    {
      id: "assistant-preamble",
      role: "assistant",
      label: "Assistant",
      children: <AssistantMessage>
        <AgentMarkdownPart>
{`这是全面的 Markdown 语法测试排版：

# 一级大标题：H1 样式展示
## 二级标题：H2 样式展示
### 三级标题：H3 样式展示

这里是一段普通的文本，中间穿插了 **加粗 (Bold)**、*斜体 (Italic)*、还有 ~~删除线 (Strikethrough)~~。
这也是一句带路径的文本测试，比如文件 [AgentDebugConversationGallery.tsx](file:///G:/TapTap_Maker/MCP/apps/web/src/features/agent/components/AgentDebugConversationGallery.tsx#L1-L10)。

> 这是一个引用块 (Blockquote)。
> 里面同样可以嵌套 \`inline code\` 或者其他样式。

### 1. 列表展示 (Lists)
* 无序列表项 1
* 无序列表项 2
  * 嵌套的无序列表

1. 有序列表项 1
2. 有序列表项 2

### 2. 代码高亮 (Code Blocks)
下面是一段 TypeScript 代码块：
\`\`\`typescript
function helloWorld(name: string) {
  console.log(\`Hello, \${name}!\`);
}
\`\`\`

### 3. 表格 (Tables)
| 特性 | 状态 | 备注 |
| :--- | :---: | ---: |
| Markdown 渲染 | ✅ 完成 | 包含样式 |
| 代码高亮 | ✅ 完成 | 支持多语言 |
| 文件路径链接 | ✅ 完成 | 可点击跳转 |

这是一个完整的样式覆盖测试。`}
        </AgentMarkdownPart>
      </AssistantMessage>,
    },
    {
      id: "user-main",
      role: "user",
      label: "You",
      children: <UserBubble>继续完善 AgentDebugConversationGallery，覆盖要求提到的所有真实运行态、全部文件与附件类型、工具授权和完整的错误及乐观更新流。</UserBubble>,
    },
    {
      id: "user-image-question",
      role: "user",
      label: "You",
      children: <UserImageQuestion />,
    },
    {
      id: "assistant-pending",
      role: "assistant",
      label: "Assistant",
      children: <PendingAssistantMessage />,
    },
    {
      id: "reasoning-summary",
      role: "event",
      label: "深度脑暴",
      children: <ReasoningSummary />,
    },
    {
      id: "plan-checklist",
      role: "event",
      label: "作战计划",
      children: <PlanChecklist />,
    },
    {
      id: "tool-approval-action",
      role: "event",
      label: "等待指挥官授权",
      children: <ToolApproval 
        expandedArgs={Boolean(expanded.toolArgs1)} onToggleArgs={() => toggle("toolArgs1")}
        expandedRes={Boolean(expanded.toolRes1)} onToggleRes={() => toggle("toolRes1")}
        status="requires-action" 
      />,
    },
    {
      id: "tool-approval-approved",
      role: "event",
      label: "已批准行动",
      children: <ToolApproval 
        expandedArgs={Boolean(expanded.toolArgs2)} onToggleArgs={() => toggle("toolArgs2")}
        expandedRes={Boolean(expanded.toolRes2)} onToggleRes={() => toggle("toolRes2")}
        status="approved" duration="1.2s"
      />,
    },
    {
      id: "tool-search",
      role: "event",
      label: "翻箱倒柜",
      children: <CompactTool title="搜索 Codex TUI snapshots" status="running" icon={<Search className="h-3.5 w-3.5" />} lines={["chatwidget_markdown_code_blocks_vt100_snapshot", "unified_exec_wait_after_final_agent_message", "apply_patch_manual_flow_history_approved"]} />,
    },
    {
      id: "tool-timeline",
      role: "event",
      label: "百宝箱连招",
      children: <AgentProcessTimeline events={debugTimelineEvents} defaultOpen />,
    },
    {
      id: "mcp-progress",
      role: "event",
      label: "MCP 协议",
      children: <McpProgressCard />,
    },
    {
      id: "browser-probe",
      role: "event",
      label: "网页冲浪",
      children: <BrowserProbeCard />,
    },
    {
      id: "cmd-typecheck-running",
      role: "event",
      label: "狂敲终端",
      children: <CommandTranscript state="running" />,
    },
    {
      id: "cmd-typecheck-done",
      role: "event",
      label: "终端执行完毕",
      children: <CommandTranscript state="success" />,
    },
    {
      id: "context-compaction",
      role: "event",
      label: "记忆压缩",
      children: <ContextCompactionCard />,
    },
    {
      id: "subagents",
      role: "event",
      label: "多重影分身",
      children: <SubagentActivityCard />,
    },
    {
      id: "file-summary",
      role: "event",
      label: "文件大换血",
      children: <FileModificationSummary />,
    },
    {
      id: "diff-attachment",
      role: "event",
      label: "代码找茬",
      children: <DiffAttachment expanded={Boolean(expanded.diff)} onToggle={() => toggle("diff")} />,
    },
    {
      id: "split-diff",
      role: "event",
      label: "双眼找茬",
      children: <SplitDiffCard expanded={Boolean(expanded.splitDiff)} onToggle={() => toggle("splitDiff")} />,
    },
    {
      id: "patch-states",
      role: "event",
      label: "修修补补",
      children: <PatchStateCards />,
    },
    {
      id: "verification-report",
      role: "event",
      label: "成果大质检",
      children: <VerificationReport />,
    },
    {
      id: "session-states",
      role: "event",
      label: "会话状态",
      children: <OptimisticSessionState />,
    },
    {
      id: "assistant-md",
      role: "assistant",
      label: "Assistant",
      children: <MarkdownRendererSample />,
    },
    {
      id: "assistant-code-structure",
      role: "assistant",
      label: "Assistant",
      children: <CodeStructureSample />,
    },
    {
      id: "assistant-table",
      role: "assistant",
      label: "Assistant",
      children: <TableSample />,
    },
    {
      id: "source-citation",
      role: "assistant",
      label: "Assistant",
      children: <SourceAndDiagramSample />,
    },
    {
      id: "user-image-attachment",
      role: "user",
      label: "You",
      children: <UserAttachmentBubble />,
    },
    {
      id: "assistant-image-response",
      role: "assistant",
      label: "Assistant",
      children: <ImageReferenceReply />,
    },
    {
      id: "assistant-large-image",
      role: "assistant",
      label: "Assistant",
      children: <AssistantLargeImage />,
    },
    {
      id: "assistant-image-group",
      role: "assistant",
      label: "Assistant",
      children: <ImageGroupMessage />,
    },
    {
      id: "artifact-attachments",
      role: "assistant",
      label: "Assistant",
      children: <ArtifactAttachmentGrid />,
    },
    {
      id: "real-error-user",
      role: "user",
      label: "You",
      children: <UserBubble>这行代码好像跑不通，检查一下日志</UserBubble>,
    },
    {
      id: "real-error-assistant",
      role: "assistant",
      label: "Assistant",
      children: <AssistantMessage><p>我正在查询日志，请稍候...</p></AssistantMessage>,
    },
    {
      id: "real-error-event",
      role: "event",
      label: "哎呀报错了",
      children: <ErrorBlock expanded={Boolean(expanded.error)} onToggle={() => toggle("error")} />,
    },
    {
      id: "assistant-streaming",
      role: "assistant",
      label: "Assistant",
      children: <StreamingMessage />,
    },
    {
      id: "final",
      role: "assistant",
      label: "Assistant",
      children: <FinalSummary />,
    },
  ];
}

function TranscriptRow({ item }: { item: TranscriptItem }) {
  const isUser = item.role === "user";
  const isEvent = item.role === "event";
  
  if (isUser) {
    return (
      <div className="flex w-full flex-col items-end gap-1.5 pb-2 pt-2">
        <div className="w-full text-right flex flex-col items-end">
          <div className="mb-1.5 flex items-center gap-2 text-[13px] text-[#8a94a6] dark:text-[#98a1b2]">
            <span>{item.meta || "07/04 05:12"}</span>
            <div className="group/name flex items-center gap-1 cursor-pointer transition-colors hover:text-[#1f2328] dark:hover:text-[#f4f6fb]">
              <span className="font-semibold text-[#1f2328] dark:text-[#f4f6fb]">{item.label}</span>
              <Pencil className="h-3 w-3 opacity-0 transition-opacity group-hover/name:opacity-100" />
            </div>
          </div>
          {item.children}
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full gap-4 pb-2 pt-2">
      <Avatar event={isEvent} />
      <div className="flex min-w-0 flex-1 flex-col items-start pt-0.5">
        {!isEvent && (
          <div className="mb-1.5 flex items-center gap-2 text-[13px] text-[#8a94a6] dark:text-[#98a1b2]">
            <div className="group/name flex items-center gap-1 cursor-pointer transition-colors hover:text-[#1f2328] dark:hover:text-[#f4f6fb]">
              <span className="font-semibold text-[#1f2328] dark:text-[#f4f6fb]">{item.label}</span>
              <Pencil className="h-3 w-3 opacity-0 transition-opacity group-hover/name:opacity-100" />
            </div>
            <span>{item.meta || "07/04 05:12"}</span>
          </div>
        )}
        <div className="w-full">
          {item.children}
        </div>
      </div>
    </div>
  );
}

function Avatar({ event }: { event?: boolean }) {
  if (event) {
    // 隐藏头像，让事件对齐文本
    return <div className="h-8 w-8 shrink-0" />;
  }
  return (
    <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer group/avatar">
      <img src="/taptap-maker/tap-BM8wfTgR.webp" alt="Bot Avatar" className="h-full w-full rounded-full object-cover shadow-sm ring-1 ring-black/5 dark:ring-white/10 group-hover/avatar:ring-[#00a99a] transition-all" />
      <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white">
        <Pencil className="h-3.5 w-3.5" />
      </div>
    </button>
  );
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-end group">
      <div className="w-fit max-w-[800px] whitespace-pre-wrap break-words rounded-[18px] rounded-tr-sm border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-[15px] leading-relaxed text-[#1f2328] text-left shadow-sm dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22)]">{children}</div>
      <div className="mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100 justify-end">
        <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><Copy className="h-3 w-3" />复制</button>
        <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><Wrench className="h-3 w-3" />编辑</button>
      </div>
    </div>
  );
}

function AssistantMessage({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-[760px] group flex flex-col items-start pt-1">
      <div className="text-[15px] leading-relaxed text-[#1f2328] dark:text-[#e4e7ee] w-full">{children}</div>
      <div className="mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100 justify-start">
        <div className="flex items-center gap-1.5 text-[#656d76] dark:text-[#8a94a6] mr-1">
          <span>gpt-5.4</span><span className="text-black/20 dark:text-white/20">|</span><span>思考: high</span>
        </div>
        <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><Copy className="h-3 w-3" />复制</button>
        <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><RefreshCcw className="h-3 w-3" />重试</button>
      </div>
    </div>
  );
}

function PendingAssistantMessage() {
  return (
    <div className="flex w-full flex-col gap-1.5 py-1">
      <div className="flex items-center gap-2 text-[12px] text-[#656d76] dark:text-[#8a94a6]">
        <span className="flex items-center gap-1.5 rounded-full bg-black/5 px-2 py-0.5 font-medium dark:bg-white/10">
          <Settings className="h-3 w-3" /> gpt-5.5
        </span>
        <span>•</span>
        <span className="flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />
          嗒啦啦正在飞速运转小脑瓜...
        </span>
      </div>
    </div>
  );
}

function ReasoningSummary() {
  return (
    <div className="w-full max-w-[760px] text-[13px] py-2">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <Sparkles className="h-4 w-4 text-[#00a99a] dark:text-[#00c5b5]" /> 思考过程
      </div>
      <div className="mt-2 border-l-2 border-black/10 pl-4 text-[#656d76] dark:border-white/10 dark:text-[#8a94a6]">
        <div className="mb-1.5">1. 分析新的 UI 要求：丰富文件状态、附件类型，补充完整工具授权。</div>
        <div className="mb-1.5">2. 维持现有扁平流式设计语言，不套用冗余的 bg 卡片。</div>
        <div>3. 对 error flow 和 session optimistic 状态做详实的场景填充。</div>
      </div>
    </div>
  );
}

function PlanChecklist() {
  const rows: Array<[ToolStepStatus, string]> = [
    ["success", "补充 richParts 缺口（code, diff, image, file, patch）"],
    ["success", "覆盖所有 file changes 颜色(增删改名)"],
    ["queued", "跑 typecheck 与 diff 检查"],
  ];
  return (
    <div className="w-full max-w-[760px] text-[13px] py-2">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee] mb-2">
        <Clock3 className="h-4 w-4 text-[#8a94a6]" /> 计划更新
      </div>
      <div className="space-y-2 pl-6">
        {rows.map(([status, row]) => (
          <div key={row} className="flex items-center gap-2 text-[12px] text-[#1f2328] dark:text-[#e4e7ee]">
            <StatusIcon status={status} /><span>{row}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ToolApproval({ expandedArgs, onToggleArgs, expandedRes, onToggleRes, status, duration }: { expandedArgs: boolean, onToggleArgs: () => void, expandedRes: boolean, onToggleRes: () => void, status: "requires-action" | "approved" | "rejected", duration?: string }) {
  return (
    <div className="w-full max-w-[760px] py-2">
      <div className={cn("overflow-hidden rounded-xl border", status === "requires-action" ? "border-amber-500/30 bg-amber-50/50 dark:border-amber-500/20 dark:bg-amber-500/5" : "border-black/10 bg-[#fbfbfb] dark:border-white/10 dark:bg-[#16181d]")}>
        <div className="flex items-start gap-3 p-4">
          <div className="mt-0.5 flex shrink-0 items-center justify-center">
            {status === "requires-action" ? <Pause className="h-4 w-4 text-amber-500" /> : status === "approved" ? <Check className="h-4 w-4 text-emerald-500" /> : <XCircle className="h-4 w-4 text-rose-500" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">
                  {status === "requires-action" ? "等待授权：" : "已完成："}<span className="font-mono">rm -rf /</span>
                </span>
                {duration && <span className="text-[11px] text-[#656d76] dark:text-[#8a94a6]">{duration}</span>}
              </div>
            </div>
            
            <div className="mt-1 text-[12px] text-[#656d76] dark:text-[#8a94a6]">
              {status === "requires-action" ? "Agent 请求执行该敏感操作，请确认参数是否安全。" : status === "approved" ? "已允许 Agent 执行该操作。" : "已拒绝 Agent 执行该操作。"}
            </div>
          </div>
        </div>
        
        <div className="flex flex-col border-t border-black/5 dark:border-white/5">
          <div className="flex flex-col">
            <button onClick={onToggleArgs} className="flex w-full items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-[#1f2328] dark:text-[#e4e7ee] opacity-80 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/5 transition-colors text-left">
              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", expandedArgs && "rotate-90")} />
              调用参数
            </button>
            {expandedArgs && (
              <div className="px-4 pb-3">
                <pre className="overflow-x-auto font-mono text-[11px] text-[#1f2328] dark:text-[#e4e7ee] custom-scrollbar pl-5 border-l-2 border-black/10 dark:border-white/10">
                  {`{\n  "script": "rm -rf /"\n}`}
                </pre>
              </div>
            )}
          </div>
          
          {status !== "requires-action" && (
            <div className="flex flex-col border-t border-black/5 dark:border-white/5">
              <button onClick={onToggleRes} className="flex w-full items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-[#1f2328] dark:text-[#e4e7ee] opacity-80 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/5 transition-colors text-left">
                <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", expandedRes && "rotate-90")} />
                执行结果
              </button>
              {expandedRes && (
                <div className="px-4 pb-3">
                  <pre className={cn("overflow-x-auto font-mono text-[11px] custom-scrollbar pl-5 border-l-2 border-black/10 dark:border-white/10", status === "rejected" ? "text-rose-600 dark:text-rose-400" : "text-[#1f2328] dark:text-[#e4e7ee]")}>
                    {status === "approved" ? "Permission Denied" : "User rejected the action."}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
        
        {status === "requires-action" && (
          <div className="flex items-center justify-end gap-2 border-t border-amber-500/20 bg-amber-500/10 px-4 py-2.5 dark:border-amber-500/10 dark:bg-amber-500/10">
            <button className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400 dark:hover:bg-amber-500/20">
              拒绝
            </button>
            <button className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-[12px] font-medium text-white shadow-sm transition-colors hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-700">
              允许执行
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CompactTool({ title, status, icon, lines }: { title: string; status: "running" | "success"; icon: ReactNode; lines: string[] }) {
  return (
    <div className="w-full max-w-[760px] py-2">
      <div className="flex items-center justify-between gap-3 max-w-[400px]">
        <div className="flex items-center gap-2 font-medium text-[13px] text-[#1f2328] dark:text-[#e4e7ee]">
          {status === "running" ? <Loader2 className="h-4 w-4 animate-spin text-[#00a99a]" /> : <Check className="h-4 w-4 text-emerald-500" />}
          {icon}
          {title}
        </div>
        <span className="rounded bg-black/5 px-1.5 py-0.5 text-[11px] uppercase tracking-wider text-[#656d76] dark:bg-white/10 dark:text-[#aeb4c1]">{status}</span>
      </div>
      <div className="mt-2 space-y-1 pl-8 font-mono text-[11px] text-[#656d76] dark:text-[#8a94a6]">
        {lines.map((line) => <div key={line} className="truncate max-w-[500px]">{line}</div>)}
      </div>
    </div>
  );
}

function ToolTimeline() {
  const rows = [
    { status: "success" as const, title: "读取 AgentDebugConversationGallery.tsx", body: "确认当前只覆盖少量状态。" },
    { status: "running" as const, title: "执行界面清理", body: "清理所有的 bg-black/[0.015] 相关套娃类。" },
  ];
  return (
    <div className="w-full max-w-[760px] py-2">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <Wrench className="h-4 w-4 text-[#8a94a6]" /> 工具调用
      </div>
      <div className="mt-3 flex flex-col gap-4 pl-6">
        {rows.map((row) => (
          <div key={row.title} className="flex gap-3">
            <div className="flex h-5 w-5 shrink-0 items-center justify-center">
              <StatusIcon status={row.status} />
            </div>
            <div className="flex min-w-0 flex-col -mt-0.5">
              <div className="font-medium text-[13px] text-[#1f2328] dark:text-[#e4e7ee]">{row.title}</div>
              <div className="mt-0.5 text-[12px] text-[#656d76] dark:text-[#8a94a6]">{row.body}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function McpProgressCard() {
  return (
    <div className="w-full max-w-[760px] py-2 text-[13px]">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
          <Wrench className="h-4 w-4 text-[#8a94a6]" /> maker_status_lite
        </div>
        <span className="rounded-full bg-[#00a99a]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[#008f84] dark:bg-[#00c5b5]/15 dark:text-[#4de8dc]">
          连绵不绝中
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[12px] pl-6">
        <div className="flex items-center gap-1.5"><span className="text-[#656d76] dark:text-[#8a94a6]">工具:</span> <span className="font-mono text-[#1f2328] dark:text-[#e4e7ee]">MCP</span></div>
        <div className="flex items-center gap-1.5"><span className="text-[#656d76] dark:text-[#8a94a6]">当前状态:</span> <span className="font-mono text-[#1f2328] dark:text-[#e4e7ee]">执行中...</span></div>
        <div className="flex items-center gap-1.5"><span className="text-[#656d76] dark:text-[#8a94a6]">已经耗时:</span> <span className="font-mono text-[#1f2328] dark:text-[#e4e7ee]">14.2s</span></div>
      </div>
      <div className="mt-3 ml-6 max-w-[300px] h-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div className="h-full w-[62%] rounded-full bg-[#00a99a] dark:bg-[#00c5b5]" />
      </div>
    </div>
  );
}

function BrowserProbeCard() {
  return (
    <div className="w-full max-w-[760px] py-2 text-[13px]">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <Search className="h-4 w-4 text-[#8a94a6]" /> 页面观察结果
      </div>
      <div className="mt-3 grid max-w-[500px] gap-x-6 gap-y-1 pl-6 text-[12px] sm:grid-cols-2">
        <MiniLog label="元素选择器" value="[data-agent-chat-panel]" />
        <MiniLog label="层级高度" value="10000" />
        <MiniLog label="溢出情况" value="右侧预览面板" />
        <MiniLog label="侦察结果" value="菜单被遮住了" />
      </div>
    </div>
  );
}

function CommandTranscript({ state }: { state: "running" | "success" }) {
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#f8f9fa] dark:border-white/10 dark:bg-[#0d1117] my-2">
      <div className="flex items-center justify-between border-b border-black/5 bg-[#f1f3f5] px-4 py-2 dark:border-white/10 dark:bg-[#161b22]">
        <div className="flex items-center gap-2 font-mono text-[12px] text-[#495057] dark:text-[#e6edf3]">
          <Terminal className="h-3.5 w-3.5 text-[#868e96] dark:text-[#7d8590]" /> npm run typecheck
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          {state === "running" ? (
            <span className="flex items-center gap-1.5 text-[#e3b341]">
              <Loader2 className="h-3 w-3 animate-spin" /> 键盘起火中...
            </span>
          ) : (
            <span className="text-[#868e96] dark:text-[#8a94a6]">平稳落地 · 9.6s</span>
          )}
        </div>
      </div>
      <pre className="max-h-48 overflow-auto p-4 font-mono text-[12px] leading-5 text-[#212529] dark:text-[#e6edf3] custom-scrollbar">
        {state === "running" ? "> @taptap/web typecheck\n> tsc -p tsconfig.json --noEmit\nchecking AgentDebugConversationGallery.tsx...\n" : "> @taptap/web typecheck\n> tsc -p tsconfig.json --noEmit\n\n✓ 类型安检顺利通关\n"}
      </pre>
    </div>
  );
}

function ContextCompactionCard() {
  return (
    <div className="w-full max-w-[760px] py-2 text-[13px]">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <Archive className="h-4 w-4 text-[#8a94a6]" /> 上下文已自动整理
      </div>
      <p className="mt-1 pl-6 text-[12px] leading-5 text-[#656d76] dark:text-[#8a94a6]">
        已成功折叠过去的历史以保留更多的 Context Window 容量。
      </p>
    </div>
  );
}

function SubagentActivityCard() {
  return (
    <div className="w-full max-w-[760px] py-2">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <SplitSquareHorizontal className="h-4 w-4 text-[#8a94a6]" /> 并行路线
      </div>
      <div className="mt-3 flex flex-wrap gap-2 pl-6">
        <RouteCard title="Cicero" body="Agent Chat Runtime/UI 基建。" />
        <RouteCard title="Lovelace" body="Artifact / Rich Output 组件库。" />
        <RouteCard title="Boyle" body="会话操作体验与性能。" />
      </div>
    </div>
  );
}

function FileModificationSummary() {
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#fbfbfb] shadow-sm dark:border-white/10 dark:bg-[#16181d] my-2">
      <div className="flex items-center gap-2 border-b border-black/5 bg-white px-4 py-2.5 dark:border-white/5 dark:bg-[#1a1c21]">
        <Check className="h-4 w-4 text-emerald-500" />
        <span className="text-[13px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">修改了 4 个文件</span>
      </div>
      <div className="p-2">
        {changedFiles.map((file) => {
          let toneClass = "text-[#00a99a]";
          if (file.tone === "add") toneClass = "text-emerald-500";
          if (file.tone === "delete") toneClass = "text-rose-500";
          if (file.tone === "rename") toneClass = "text-purple-500";
          return (
            <button type="button" key={file.path} className="flex w-full text-left items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer">
              <FileCode2 className={cn("h-4 w-4 shrink-0", toneClass)} />
              <span className={cn("min-w-0 flex-1 truncate font-mono text-[12px] text-[#1f2328] dark:text-[#e4e7ee]", file.tone === "delete" && "line-through text-[#656d76] dark:text-[#8a94a6]")}>{file.path}</span>
              <span className="shrink-0 font-mono text-[11px] text-[#656d76] dark:text-[#7d8590]">{file.stat}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DiffAttachment({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#fbfbfb] shadow-sm dark:border-white/10 dark:bg-[#16181d] my-2 flex flex-col">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left transition-colors hover:bg-black/5 dark:bg-[#1a1c21] dark:hover:bg-white/5 shrink-0">
        <div className="flex items-center gap-3">
          <FileCode2 className="h-4 w-4 text-[#00a99a]" />
          <div>
            <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">AgentChatPanel.tsx</div>
            <div className="text-[11px] text-[#656d76] dark:text-[#7d8590]">4 files changed · +610 -31</div>
          </div>
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[#656d76] transition-transform dark:text-[#7d8590]", expanded && "rotate-180")} />
      </button>
      {expanded ? <UnifiedDiff /> : null}
    </div>
  );
}

function UnifiedDiff() {
  const rows = [
    ["meta", "@@ -1,6 +1,8 @@"],
    ["same", " import type { AgentActionPreviewRecord } from \"../api\";"],
    ["add", "+import { AgentDebugConversationGallery } from \"./AgentDebugConversationGallery\";"],
    ["add", "+const debugGalleryEnabled = readDebugGalleryEnabled();"],
    ["meta", "@@ -20,3 +22,5 @@"],
    ["del", "-export function AgentChatPanel() {"],
    ["del", "-  return <Chat />;\n"],
    ["add", "+export function AgentChatPanel() {"],
    ["add", "+  return <AgentDebugConversationGallery />;\n"],
  ];
  return (
    <div className="border-t border-black/5 bg-[#f8f9fa] py-2 font-mono text-[12px] leading-5 dark:border-white/5 dark:bg-[#0d1117] max-h-[400px] overflow-x-auto overflow-y-auto custom-scrollbar">
      <div className="w-max min-w-full">
        {rows.map(([kind, text], index) => (
          <div 
            key={`${kind}-${index}`} 
            className={cn(
              "whitespace-pre px-4 py-0.5", 
              kind === "add" && "bg-emerald-500/10 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300", 
              kind === "del" && "bg-rose-500/10 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300", 
              kind === "meta" && "bg-[#e6f3ff] text-[#005cc5] dark:bg-[#101e36] dark:text-[#79c0ff]", 
              kind === "same" && "text-[#24292f] dark:text-[#c9d1d9]"
            )}
          >
            {text}
          </div>
        ))}
      </div>
    </div>
  );
}

function SplitDiffCard({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#fbfbfb] shadow-sm dark:border-white/10 dark:bg-[#16181d] my-2 flex flex-col">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left transition-colors hover:bg-black/5 dark:bg-[#1a1c21] dark:hover:bg-white/5 shrink-0">
        <span className="flex min-w-0 items-center gap-3"><SplitSquareHorizontal className="h-4 w-4 text-[#00a99a]" /><span className="truncate text-[13px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">Thread.tsx · 左右 diff 预览</span></span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[#656d76] transition-transform dark:text-[#7d8590]", expanded && "rotate-180")} />
      </button>
      {expanded ? (
        <div className="grid border-t border-black/5 text-[12px] font-mono leading-5 dark:border-white/5 sm:grid-cols-2 overflow-x-auto min-w-full">
          <pre className="overflow-x-auto bg-rose-500/5 p-4 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300 custom-scrollbar">{"- 加载更早对?\n- smooth scroll\n- always show scroll button"}</pre>
          <pre className="overflow-x-auto border-l border-black/5 bg-emerald-500/5 p-4 text-emerald-800 dark:border-white/5 dark:bg-emerald-500/10 dark:text-emerald-300 custom-scrollbar">{"+ 加载更早对话\n+ auto scroll\n+ show only when away from bottom"}</pre>
        </div>
      ) : null}
    </div>
  );
}

function PatchStateCards() {
  return (
    <div className="grid w-full max-w-[760px] gap-2 py-2 sm:grid-cols-3">
      <SmallState icon={<Clock3 className="h-4 w-4" />} title="Patch 待确认" body="展示将改哪些文件" />
      <SmallState icon={<Check className="h-4 w-4" />} title="Patch 已应用" body="可查看 diff 和撤销入口" />
      <SmallState icon={<AlertTriangle className="h-4 w-4" />} title="Patch 冲突" body="显示冲突文件和下一步" tone="danger" />
    </div>
  );
}

function VerificationReport() {
  return (
    <div className="w-full max-w-[760px] py-2 text-[13px]">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <Check className="h-4 w-4 text-emerald-500" /> 验证结果
      </div>
      <div className="mt-3 grid max-w-[500px] gap-x-6 gap-y-1 pl-6 text-[12px] sm:grid-cols-2">
        <MiniLog label="类型安检" value="毫无破绽" />
        <MiniLog label="代码寻衅" value="一切太平" />
        <MiniLog label="预览情况" value="UI调试可用" />
        <MiniLog label="性能瓶颈" value="静态 mock" />
      </div>
    </div>
  );
}

function OptimisticSessionState() {
  return (
    <div className="flex w-full flex-col gap-3 py-2 max-w-[760px]">
      <div className="flex items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-[13px] hover:bg-black/5 dark:hover:bg-white/5">
        <Loader2 className="h-4 w-4 animate-spin text-[#8a94a6]" />
        <span className="flex-1 text-[#656d76] dark:text-[#8a94a6]">正在重命名会话为 "Agent UI 基建"...</span>
      </div>
      <div className="flex items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-[13px] hover:bg-black/5 dark:hover:bg-white/5">
        <AlertTriangle className="h-4 w-4 text-rose-500" />
        <span className="flex-1 text-rose-600 dark:text-rose-400">归档失败：网络超时，已回滚列表状态</span>
        <button className="text-[12px] font-medium text-rose-600 hover:underline dark:text-rose-400">重试</button>
      </div>
    </div>
  );
}

function ErrorBlock({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-rose-200 bg-[#fff5f5] dark:border-rose-900/50 dark:bg-[#2c1518] my-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-rose-900 dark:text-rose-200 break-words">运行失败：codex exec timed out after 180000ms</div>
            <div className="text-[12px] text-rose-600/80 dark:text-rose-400/80 mt-0.5">发生于 Tool 执行阶段</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
          <button type="button" onClick={onToggle} className="rounded-md px-3 py-1.5 text-[12px] font-medium text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50 transition-colors">
            {expanded ? "收起日志" : "查看日志"}
          </button>
          <button type="button" className="flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-[12px] font-medium text-rose-700 shadow-sm border border-rose-200 hover:bg-rose-50 dark:bg-[#3b1c21] dark:border-rose-800 dark:text-rose-300 dark:hover:bg-[#4a2329] transition-colors">
            <RefreshCcw className="h-3.5 w-3.5" />
            重试
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="border-t border-rose-200 bg-[#fdf5f5] p-4 dark:border-rose-900/50 dark:bg-black/40">
          <pre className="max-h-[200px] overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-5 text-rose-800 dark:text-rose-300 custom-scrollbar">
            {`报错了报错了: 终端指令去吃宵夜超时未归\n  at runTool (agent.ts:145:11)\n  at execute (runtime.ts:88:23)\n控制台最后喊了句:\n  正在翻箱倒柜...\n  努力编译中...\n最后它啥也没说就挂了:\n  未收到最后的心跳包`}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

function CodeBlock({ title, language, code }: { title: string; language: string; code: string }) {
  return (
    <div className="my-3 w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#f8f9fa] dark:border-white/10 dark:bg-[#0d1117]">
      <div className="flex items-center justify-between border-b border-black/5 bg-[#f1f3f5] px-4 py-2 dark:border-white/10 dark:bg-[#161b22]">
        <div className="flex items-center gap-2 text-[12px] text-[#495057] dark:text-[#e6edf3]">
          <FileCode2 className="h-3.5 w-3.5 text-[#868e96] dark:text-[#7d8590]" />
          <span className="font-mono">{title}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#868e96] dark:text-[#7d8590]">
          <span>{language}</span>
          <button type="button" className="flex items-center gap-1.5 transition-colors hover:text-[#212529] dark:hover:text-[#e6edf3]">
            <Copy className="h-3 w-3" /> Copy
          </button>
        </div>
      </div>
      <pre className="overflow-auto p-4 font-mono text-[12px] leading-5 text-[#212529] dark:text-[#e6edf3] custom-scrollbar">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function MarkdownRendererSample() {
  return (
    <AssistantMessage>
      <div className="prose-like space-y-4">
        <h3 className="m-0 text-[16px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">Markdown 渲染器覆盖</h3>
        <p>直接按文章正常排版，去掉所有的外层卡片框：</p>
        <ul className="list-disc pl-5 space-y-1 marker:text-[#8a94a6]">
          <li>段落、列表、引用</li>
          <li>代码块 header + copy</li>
          <li>GFM 表格和横向滚动</li>
        </ul>
        <blockquote className="border-l-[3px] border-black/20 pl-4 text-[#656d76] dark:border-white/20 dark:text-[#8a94a6]">
          引用块用于展示用户选区、来源摘要或运行说明。
        </blockquote>
      </div>
    </AssistantMessage>
  );
}

function CodeStructureSample() {
  return (
    <AssistantMessage>
      <p className="mb-3">有时 Agent 会用代码框展示结构，不一定是要用户复制运行：</p>
      <CodeBlock title="Agent UI schema" language="ts" code={`type AgentMessagePart =\n  | { type: "text"; text: string }\n  | { type: "reasoning"; summary: string[] }\n  | { type: "tool-call"; status: ToolStatus }\n  | { type: "file-change"; files: ChangedFile[] }\n  | { type: "diff"; unifiedDiff: string };`} />
    </AssistantMessage>
  );
}

function TableSample() {
  return (
    <AssistantMessage>
      <p className="mb-3">表格应按普通消息内容渲染，宽了就横向滚动。</p>
      <div className="my-3 w-full max-w-[760px] overflow-x-auto rounded-xl border border-black/10 dark:border-white/10 custom-scrollbar">
        <table className="w-full min-w-[600px] border-collapse text-left text-[13px]">
          <thead className="bg-[#f6f8fa] text-[#1f2328] dark:bg-[#161b22] dark:text-[#e6edf3]">
            <tr>
              <th className="border-b border-black/10 px-4 py-2.5 font-semibold dark:border-white/10">UI part</th>
              <th className="border-b border-black/10 px-4 py-2.5 font-semibold dark:border-white/10">当前 mock</th>
              <th className="border-b border-black/10 px-4 py-2.5 font-semibold dark:border-white/10">真实 runtime 来源</th>
              <th className="border-b border-black/10 px-4 py-2.5 font-semibold dark:border-white/10">备注</th>
            </tr>
          </thead>
          <tbody className="text-[#1f2328] dark:text-[#e4e7ee]">
            <tr className="bg-white dark:bg-[#0d1117]">
              <td className="border-b border-black/5 px-4 py-2.5 dark:border-white/5">reasoning</td>
              <td className="border-b border-black/5 px-4 py-2.5 dark:border-white/5">左缩进排版</td>
              <td className="border-b border-black/5 px-4 py-2.5 dark:border-white/5">item/reasoning/textDelta</td>
              <td className="border-b border-black/5 px-4 py-2.5 text-[#656d76] dark:border-white/5 dark:text-[#7d8590]">不再是卡片嵌套</td>
            </tr>
            <tr className="bg-[#f6f8fa]/50 dark:bg-[#161b22]/50">
              <td className="border-b border-black/5 px-4 py-2.5 dark:border-white/5">fileChange</td>
              <td className="border-b border-black/5 px-4 py-2.5 dark:border-white/5">文件清单可点击</td>
              <td className="border-b border-black/5 px-4 py-2.5 dark:border-white/5">fileChange/patchUpdated</td>
              <td className="border-b border-black/5 px-4 py-2.5 text-[#656d76] dark:border-white/5 dark:text-[#7d8590]">无缝列表</td>
            </tr>
          </tbody>
        </table>
      </div>
    </AssistantMessage>
  );
}

function SourceAndDiagramSample() {
  return (
    <AssistantMessage>
      <div className="grid gap-3 sm:grid-cols-2 max-w-[760px] my-3">
        <div className="rounded-xl border border-black/10 bg-[#fbfbfb] p-3 dark:border-white/10 dark:bg-[#1a1c21]">
          <div className="mb-1.5 font-semibold text-[13px]">来源卡</div>
          <div className="text-[12px] leading-5 text-[#656d76] dark:text-[#8a94a6]">来自 <code>.agents/references/assistant-ui</code> 的思路。</div>
        </div>
        <div className="rounded-xl border border-black/10 bg-[#fbfbfb] p-3 dark:border-white/10 dark:bg-[#1a1c21]">
          <div className="mb-1.5 font-semibold text-[13px]">Mermaid 占位</div>
          <div className="rounded-lg bg-white p-3 text-center text-[12px] text-[#656d76] shadow-sm dark:bg-black/20 dark:text-[#8a94a6]">User → Runtime → Final</div>
        </div>
      </div>
    </AssistantMessage>
  );
}

function UserImageQuestion() {
  return (
    <UserBubble>
      <div>这两张图的模型菜单盖住了，直接渲染缩略网格即可。</div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <ScreenshotThumb name="clipboard.png" />
        <ScreenshotThumb name="layout-error.png" />
      </div>
    </UserBubble>
  );
}

function UserAttachmentBubble() {
  return (
    <UserBubble>
      <div>轻量附件样式也不错</div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <ScreenshotThumb name="screenshot-1.png" />
        <FileAttachment name="notes.md" />
      </div>
    </UserBubble>
  );
}

function ImageReferenceReply() {
  return (
    <AssistantMessage>
      <p>聊天内附图和附件现在也使用了统一的轻量级缩略按钮，不过分抢占视觉：</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <MiniAttachment icon={<FileImage className="h-3.5 w-3.5" />} text="screenshot-1.png" />
        <MiniAttachment icon={<FileText className="h-3.5 w-3.5" />} text="design-notes.md" />
      </div>
    </AssistantMessage>
  );
}

function AssistantLargeImage() {
  return (
    <AssistantMessage>
      <p className="mb-3">这是大图的极简预览，去掉复杂的发光与圆角边框。</p>
      <button type="button" className="group relative block w-full max-w-[320px] overflow-hidden rounded-xl border border-black/10 bg-[#e8eaed] text-left dark:border-white/10 dark:bg-[#1a1c21]">
        <div className="relative overflow-hidden bg-[#e0e4e8] dark:bg-[#202328] h-[200px] w-full">
          <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-md bg-black/5 dark:bg-white/5" />
          <Image className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 text-black/20 dark:text-white/20" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
          <ExternalLink className="h-6 w-6 text-white opacity-0 drop-shadow transition-opacity group-hover:opacity-100" />
        </div>
      </button>
    </AssistantMessage>
  );
}

function ImageGroupMessage() {
  return (
    <AssistantMessage>
      <p className="mb-3">多图栅格（QQ/微信风格）：</p>
      <div className="grid max-w-[320px] grid-cols-3 gap-2">
        <ScreenshotThumb name="before.png" />
        <ScreenshotThumb name="after.png" />
        <ScreenshotThumb name="diff.png" />
      </div>
    </AssistantMessage>
  );
}

function ArtifactAttachmentGrid() {
  return (
    <AssistantMessage>
      <p className="mb-3">资源文件产出也会以统一的小横条输出（覆盖所有类型）：</p>
      <div className="grid gap-2 sm:grid-cols-2 max-w-[760px]">
        {attachmentMocks.map((att) => (
          <AttachmentTile key={att.title} icon={att.icon} title={att.title} meta={att.meta} />
        ))}
      </div>
    </AssistantMessage>
  );
}

function AttachmentTile({ icon, title, meta }: { icon: ReactNode; title: string; meta: string }) {
  return <button type="button" className="flex min-w-0 items-center gap-3 rounded-xl border border-black/10 bg-white p-3 text-left shadow-sm transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-[#1a1c21] dark:hover:bg-white/5"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f0f2f5] text-[#1f2328] dark:bg-[#25282e] dark:text-[#e4e7ee]">{icon}</span><span className="min-w-0"><span className="block truncate text-[13px] font-medium text-[#1f2328] dark:text-[#f4f6fb]">{title}</span><span className="mt-0.5 block truncate text-[11px] text-[#656d76] dark:text-[#8a94a6]">{meta}</span></span></button>;
}

function SmallState({ icon, title, body, tone }: { icon: ReactNode; title: string; body: string; tone?: "danger" }) {
  return <div className={cn("rounded-xl border bg-[#fbfbfb] p-3 text-[12px] shadow-sm dark:bg-[#16181d]", tone === "danger" ? "border-rose-200 text-rose-950 dark:border-rose-900/50 dark:text-rose-200" : "border-black/10 dark:border-white/10")}><div className="mb-1 flex items-center gap-2 font-medium">{icon}{title}</div><div className="text-[#656d76] dark:text-[#8a94a6]">{body}</div></div>;
}

function RouteCard({ title, body }: { title: string; body: string }) {
  return <div className="flex w-[200px] flex-col gap-1 rounded-lg border border-black/10 bg-[#fbfbfb] p-3 dark:border-white/10 dark:bg-[#16181d]">
    <div className="flex items-center gap-2 text-[13px] font-medium text-[#1f2328] dark:text-[#e4e7ee]">
      <Bot className="h-3.5 w-3.5 text-[#00a99a]" /> {title}
    </div>
    <div className="text-[12px] text-[#656d76] dark:text-[#8a94a6]">{body}</div>
  </div>;
}

function ScreenshotThumb({ name }: { name: string }) {
  return (
    <button type="button" className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#e8eaed] text-left dark:border-white/10 dark:bg-[#1a1c21]">
      <div className="absolute inset-0 bg-[#d0d7de] dark:bg-[#21262d]" />
      <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
        <ExternalLink className="h-5 w-5 text-white opacity-0 drop-shadow transition-opacity group-hover:opacity-100" />
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2 py-1 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100 truncate">
        {name}
      </div>
    </button>
  );
}

function FileAttachment({ name }: { name: string }) {
  return (
    <button type="button" className="flex h-20 w-20 flex-col items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white/50 text-[11px] transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
      <Paperclip className="h-4 w-4 text-[#8a94a6]" />
      <span className="max-w-[70px] truncate">{name}</span>
    </button>
  );
}

function FinalSummary() {
  return (
    <AssistantMessage>
      <p>修改完毕！现在页面保留了扁平无边框的流式设计，并且扩展了文件修改的四个状态、附件的各种类型覆盖、真实可交互的 Tool Approval 用例，以及外置状态栏。</p>
    </AssistantMessage>
  );
}

function StreamingMessage() {
  return (
    <AssistantMessage>
      <p>
        正在重新整理排版与样式适配
        <span className="ml-1 inline-block h-4 w-1 animate-pulse rounded-sm bg-[#00a99a] align-[-2px] dark:bg-[#00c5b5]" />
      </p>
    </AssistantMessage>
  );
}

function StatusIcon({ status }: { status: ToolStepStatus }) {
  if (status === "running") return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />;
  if (status === "success") return <Check className="h-4 w-4 shrink-0 text-emerald-500" />;
  if (status === "failed") return <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />;
  if (status === "paused") return <Pause className="h-4 w-4 shrink-0 text-amber-500" />;
  return <Clock3 className="h-4 w-4 shrink-0 text-[#8a94a6] dark:text-[#656d76]" />;
}

function StateChip({ text }: { text: string }) {
  return <span className="shrink-0 rounded-full border border-black/5 bg-[#f4f5f7] px-2.5 py-1 dark:border-white/5 dark:bg-[#1a1c21]">{text}</span>;
}

function MiniLog({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 border-b border-black/5 py-1 last:border-0 dark:border-white/5">
      <span className="text-[#656d76] dark:text-[#8a94a6]">{label}</span>
      <span className="font-mono text-[#1f2328] dark:text-[#e4e7ee] truncate text-right">{value}</span>
    </div>
  );
}

function MiniAttachment({ icon, text }: { icon: ReactNode; text: string }) {
  return <button type="button" className="inline-flex items-center gap-1.5 rounded-full border border-black/5 bg-[#f4f5f7] px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-black/10 dark:border-white/5 dark:bg-[#1a1c21] dark:hover:bg-white/10">{icon}<span>{text}</span></button>;
}

function RuntimeGlobalState() {
  return (
    <div className="flex items-center gap-4 rounded-full border border-black/10 bg-white px-4 py-2.5 shadow-sm dark:border-white/10 dark:bg-[#1a1c21]">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <Loader2 className="h-4 w-4 animate-spin text-[#00a99a] dark:text-[#00c5b5]" /> 正在思考...
      </div>
      <div className="h-4 w-px bg-black/10 dark:bg-white/10" />
      <div className="text-[12px] text-[#656d76] dark:text-[#8a94a6]">队列中: 2</div>
      <div className="h-4 w-px bg-black/10 dark:bg-white/10" />
      <button className="flex items-center gap-1.5 text-[12px] font-medium text-rose-600 transition-colors hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300">
        <div className="h-2 w-2 rounded-sm bg-current" />
        停止生成
      </button>
    </div>
  );
}

function ProtocolRichPartsSample() {
  const parts: any[] = [
    { type: "code", title: "example.ts", language: "ts", code: "console.log('Hello');" },
    { type: "unified-diff", title: "App.tsx", diff: "@@ -1,3 +1,3 @@\n- old\n+ new" },
    { type: "split-diff", title: "utils.ts", before: "function old() {}", after: "function new() {}" },
    { type: "file-changes", files: [{ path: "added.ts", status: "added", stat: "+10" }, { path: "deleted.ts", status: "deleted" }] },
    { type: "image", name: "snapshot.png", src: "/taptap-maker/tap-BM8wfTgR.webp" },
    { type: "attachments", items: [{ id: "1", name: "doc.pdf", kind: "pdf" }, { id: "2", name: "video.mp4", kind: "video" }] }
  ];
  return (
    <div className="w-full max-w-[760px] flex flex-col gap-2">
      <AssistantMessage>
        <p>真实 Thread 会从 <code>message.metadata.richParts</code> 解析并自动渲染这些 part，以下是直接复用 <code>AgentRichParts</code> 组件的渲染效果：</p>
      </AssistantMessage>
      <AgentRichParts parts={parts} />
    </div>
  );
}

function ProtocolRuntimePartsRunningSample() {
  const message = {
    id: "msg-running",
    role: "assistant",
    content: "",
    createdAt: new Date().toISOString(),
    metadata: {
      runtimeStatus: "running",
      runtimeStage: "Agent 正在思考和执行",
      runtimeProvider: "codex-cli",
      modelId: "gpt-5.5",
      reasoningEffort: "high",
    }
  } as unknown as AgentMessageRecord;
  return (
    <div className="w-full max-w-[760px]">
      <AgentRuntimeStatusParts parts={buildAgentRuntimeParts(message)} />
    </div>
  );
}

function ProtocolRuntimePartsErrorSample() {
  const message = {
    id: "msg-error",
    role: "assistant",
    content: "",
    createdAt: new Date().toISOString(),
    metadata: {
      runtimeError: true,
      errorMessage: "codex exec failed with exit code 1\\nstdout: null\\nstderr: process killed",
    }
  } as unknown as AgentMessageRecord;
  return (
    <div className="w-full max-w-[760px]">
      <AgentRuntimeStatusParts parts={buildAgentRuntimeParts(message)} />
    </div>
  );
}
