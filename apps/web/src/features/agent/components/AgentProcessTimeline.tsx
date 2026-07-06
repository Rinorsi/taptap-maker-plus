import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  Clock3Icon,
  FileCode2Icon,
  FileSearchIcon,
  GitCompareIcon,
  Loader2Icon,
  PauseIcon,
  SparklesIcon,
  TerminalIcon,
  WrenchIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "../../../lib/utils";
import { AgentFileChangePart, AgentUnifiedDiffPart, type AgentFileChangeItem } from "./AgentRichParts";

type AgentTimelineStatus = "queued" | "running" | "success" | "failed" | "paused";

export type AgentTimelineEvent =
  | {
      type: "reasoning";
      id?: string;
      status: AgentTimelineStatus;
      title: string;
      summary?: string;
      expandedText?: string;
    }
  | {
      type: "file";
      id?: string;
      status: AgentTimelineStatus;
      action: "read" | "search" | "edit" | "create" | "delete" | "rename";
      path: string;
      detail?: string;
    }
  | {
      type: "command";
      id?: string;
      status: AgentTimelineStatus;
      command: string;
      cwd?: string;
      durationMs?: number;
      exitCode?: number;
      stdout?: string;
      stderr?: string;
    }
  | {
      type: "tool";
      id?: string;
      status: AgentTimelineStatus;
      toolName: string;
      serverName?: string;
      inputSummary?: string;
      outputSummary?: string;
      raw?: string;
    }
  | {
      type: "fileChange";
      id?: string;
      status: AgentTimelineStatus;
      title?: string;
      files: AgentFileChangeItem[];
      diff?: string;
    }
  | {
      type: "approval";
      id?: string;
      status: AgentTimelineStatus;
      title: string;
      detail?: string;
    }
  | {
      type: "error";
      id?: string;
      status: "failed";
      summary: string;
      detail?: string;
    }
  | {
      type: "validation";
      id?: string;
      status: AgentTimelineStatus;
      title: string;
      summary?: string;
      detail?: string;
    }
  | {
      type: "final_report";
      id?: string;
      status: "success" | "failed" | "paused";
      title: string;
      summary: string;
      detail?: string;
    };

export function getAgentTimelineEventsFromMetadata(metadata: Record<string, unknown>): AgentTimelineEvent[] {
  const value = metadata.timelineEvents;
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => toAgentTimelineEvent(entry));
}

export function buildPendingAgentTimelineEvents(stage: string): AgentTimelineEvent[] {
  return [
    {
      type: "reasoning",
      id: "pending-reasoning",
      status: "running",
      title: stage,
      expandedText: [
        "分析你的最新请求和当前界面状态。",
        "检查对话、工具调用、文件变化和状态栏是否需要更新。",
        "等待 runtime 回传 reasoning / tool / command / fileChange 事件。",
      ].join("\n"),
    },
  ];
}

export function AgentProcessTimeline({
  events,
  defaultOpen = false,
  title,
  variant = "timeline",
}: {
  events: AgentTimelineEvent[];
  defaultOpen?: boolean;
  title?: string;
  variant?: "timeline" | "reasoning";
}) {
  const [open, setOpen] = useState(defaultOpen);
  const summary = useMemo(() => summarizeTimeline(events), [events]);
  if (!events.length) return null;

  if (variant === "reasoning") {
    return <AgentReasoningSummary events={events} title={title ?? "思考过程"} />;
  }

  return (
    <div className="w-full max-w-[760px] text-[13px]">
      <button
        type="button"
        className="group flex w-fit max-w-full items-center gap-1.5 rounded text-left transition-colors hover:text-[#1f2328] dark:hover:text-[#e4e7ee]"
        onClick={() => setOpen((value) => !value)}
      >
        <SparklesIcon className="h-3.5 w-3.5 shrink-0 text-[#00a99a] dark:text-[#00c5b5]" />
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate font-medium text-[#1f2328] dark:text-[#e4e7ee]">{title ?? "执行过程"}</span>
          <span className="truncate text-[12px] text-[#656d76] dark:text-[#8a94a6]">{summary}</span>
        </span>
        <ChevronDownIcon className={cn("ml-1 h-3.5 w-3.5 shrink-0 text-[#656d76] opacity-0 transition-all group-hover:opacity-100 dark:text-[#7d8590]", open && "rotate-180 opacity-100")} />
      </button>
      {open ? (
        <div className="mt-2">
          <div className="space-y-3 border-l border-black/10 pl-4 ml-2.5 dark:border-white/10">
            {events.map((event, index) => (
              <AgentTimelineEventRow key={event.id ?? `${event.type}:${index}`} event={event} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AgentReasoningSummary({ events, title }: { events: AgentTimelineEvent[]; title: string }) {
  const lines = events.flatMap((event) => reasoningSummaryLines(event)).filter(Boolean);
  if (!lines.length) return null;

  return (
    <div className="w-full max-w-[760px] py-2 text-[13px]">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <SparklesIcon className="h-4 w-4 text-[#00a99a] dark:text-[#00c5b5]" />
        {title}
      </div>
      <ol className="mt-2 space-y-1.5 border-l-2 border-black/10 pl-4 text-[#656d76] dark:border-white/10 dark:text-[#8a94a6]">
        {lines.map((line, index) => (
          <li key={`${index}:${line}`} className="flex gap-2 leading-6">
            <span className="shrink-0 tabular-nums">{index + 1}.</span>
            <span className="min-w-0 break-words">{line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function reasoningSummaryLines(event: AgentTimelineEvent) {
  if (event.type === "reasoning") {
    if (event.expandedText) return splitReasoningText(event.expandedText);
    return [event.summary || event.title];
  }
  const subtitle = eventSubtitle(event);
  const title = eventTitle(event);
  return [subtitle ? `${title}：${subtitle}` : title];
}

function splitReasoningText(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\d+[.、]\s*/, ""))
    .filter(Boolean);
}

function AgentTimelineEventRow({ event }: { event: AgentTimelineEvent }) {
  const [open, setOpen] = useState(event.status === "running" || event.status === "failed");
  const detail = eventDetail(event);
  const hasDetail = Boolean(detail);
  return (
    <div className="relative -ml-[21px] flex gap-3">
      <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#fbfbfb] dark:bg-[#16181d]">
        <StatusIcon status={event.status} />
      </div>
      <div className="min-w-0 flex-1 pb-1">
        <button
          type="button"
          className={cn(
            "flex w-full items-start justify-between gap-3 rounded-lg px-2 py-1 text-left transition-colors",
            hasDetail ? "hover:bg-black/5 dark:hover:bg-white/5" : "cursor-default",
          )}
          onClick={() => hasDetail && setOpen((value) => !value)}
        >
          <span className="min-w-0">
            <span className="flex min-w-0 items-center gap-2">
              {eventIcon(event)}
              <span className="truncate font-medium text-[#1f2328] dark:text-[#e4e7ee]">{eventTitle(event)}</span>
            </span>
            {eventSubtitle(event) ? (
              <span className="mt-0.5 block truncate pl-6 text-[12px] text-[#656d76] dark:text-[#8a94a6]">{eventSubtitle(event)}</span>
            ) : null}
          </span>
          {hasDetail ? <ChevronDownIcon className={cn("mt-0.5 h-4 w-4 shrink-0 text-[#656d76] transition-transform dark:text-[#7d8590]", open && "rotate-180")} /> : null}
        </button>
        {open && detail ? <div className="mt-2 pl-8">{detail}</div> : null}
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: AgentTimelineStatus }) {
  if (status === "running") return <Loader2Icon className="h-4 w-4 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />;
  if (status === "success") return <CheckIcon className="h-4 w-4 text-emerald-500" />;
  if (status === "failed") return <AlertTriangleIcon className="h-4 w-4 text-rose-500" />;
  if (status === "paused") return <PauseIcon className="h-4 w-4 text-amber-500" />;
  return <Clock3Icon className="h-4 w-4 text-[#8a94a6]" />;
}

function eventIcon(event: AgentTimelineEvent) {
  if (event.type === "reasoning") return <SparklesIcon className="h-4 w-4 shrink-0 text-[#00a99a]" />;
  if (event.type === "file") return <FileSearchIcon className="h-4 w-4 shrink-0 text-[#8a94a6]" />;
  if (event.type === "command") return <TerminalIcon className="h-4 w-4 shrink-0 text-[#8a94a6]" />;
  if (event.type === "tool") return <WrenchIcon className="h-4 w-4 shrink-0 text-[#8a94a6]" />;
  if (event.type === "fileChange") return <GitCompareIcon className="h-4 w-4 shrink-0 text-[#00a99a]" />;
  if (event.type === "approval") return <PauseIcon className="h-4 w-4 shrink-0 text-amber-500" />;
  if (event.type === "validation") return <ClipboardCheckIcon className="h-4 w-4 shrink-0 text-[#00a99a]" />;
  if (event.type === "final_report") return <CheckIcon className="h-4 w-4 shrink-0 text-emerald-500" />;
  return <AlertTriangleIcon className="h-4 w-4 shrink-0 text-rose-500" />;
}

function eventTitle(event: AgentTimelineEvent) {
  if (event.type === "reasoning") return event.title;
  if (event.type === "file") return `${formatFileAction(event.action)} ${event.path}`;
  if (event.type === "command") return event.command;
  if (event.type === "tool") return event.serverName ? `${event.serverName}.${event.toolName}` : event.toolName;
  if (event.type === "fileChange") return event.title ?? `已修改 ${event.files.length} 个文件`;
  if (event.type === "approval") return event.title;
  if (event.type === "validation") return event.title;
  if (event.type === "final_report") return event.title;
  return event.summary;
}

function eventSubtitle(event: AgentTimelineEvent) {
  if (event.type === "reasoning") return event.summary;
  if (event.type === "file") return event.detail;
  if (event.type === "command") {
    const chunks = [];
    if (event.cwd) chunks.push(event.cwd);
    if (typeof event.durationMs === "number") chunks.push(formatDuration(event.durationMs));
    if (typeof event.exitCode === "number") chunks.push(`exit ${event.exitCode}`);
    return chunks.join(" · ");
  }
  if (event.type === "tool") return event.outputSummary ?? event.inputSummary;
  if (event.type === "fileChange") return event.files.map((file) => `${file.status}:${file.path}`).join(" · ");
  if (event.type === "approval") return event.detail;
  if (event.type === "validation") return event.summary;
  if (event.type === "final_report") return event.summary;
  return event.detail;
}

function eventDetail(event: AgentTimelineEvent): ReactNode {
  if (event.type === "reasoning" && event.expandedText) return <IndentedText>{event.expandedText}</IndentedText>;
  if (event.type === "command") {
    if (!event.stdout && !event.stderr) return null;
    return (
      <div className="overflow-hidden rounded-xl border border-black/10 bg-[#f8f9fa] dark:border-white/10 dark:bg-[#0d1117]">
        <div className="flex items-center justify-between border-b border-black/5 bg-[#f1f3f5] px-3 py-2 font-mono text-[12px] text-[#495057] dark:border-white/10 dark:bg-[#161b22] dark:text-[#e6edf3]">
          <span className="truncate">{event.command}</span>
          {typeof event.durationMs === "number" ? <span className="shrink-0 text-[11px] text-[#868e96]">{formatDuration(event.durationMs)}</span> : null}
        </div>
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap p-3 font-mono text-[12px] leading-5 text-[#24292f] custom-scrollbar dark:text-[#e6edf3]">
          {[event.stdout, event.stderr].filter(Boolean).join("\n")}
        </pre>
      </div>
    );
  }
  if (event.type === "tool" && event.raw) return <IndentedText>{event.raw}</IndentedText>;
  if (event.type === "validation" && event.detail) return <IndentedText>{event.detail}</IndentedText>;
  if (event.type === "final_report" && event.detail) return <IndentedText>{event.detail}</IndentedText>;
  if (event.type === "fileChange") {
    return (
      <div className="space-y-3">
        <AgentFileChangePart files={event.files} />
        {event.diff ? <AgentUnifiedDiffPart title="文件 Diff" diff={event.diff} /> : null}
      </div>
    );
  }
  if (event.type === "error" && event.detail) return <IndentedText danger>{event.detail}</IndentedText>;
  return null;
}

function IndentedText({ children, danger }: { children: string; danger?: boolean }) {
  return (
    <pre
      className={cn(
        "max-h-56 overflow-auto whitespace-pre-wrap border-l-2 bg-transparent px-3 py-1 font-mono text-[11px] leading-5 custom-scrollbar",
        danger ? "border-rose-500/40 text-rose-700 dark:text-rose-300" : "border-black/10 text-[#656d76] dark:border-white/10 dark:text-[#aeb4c1]",
      )}
    >
      {children}
    </pre>
  );
}

function summarizeTimeline(events: AgentTimelineEvent[]) {
  const running = events.filter((event) => event.status === "running").length;
  const failed = events.filter((event) => event.status === "failed").length;
  const command = events.filter((event) => event.type === "command").length;
  const fileChange = events.find((event) => event.type === "fileChange");
  const fileCount = fileChange?.type === "fileChange" ? fileChange.files.length : 0;
  const chunks = [`${events.length} 个事件`];
  if (running) chunks.push(`${running} 个执行中`);
  if (command) chunks.push(`${command} 条命令`);
  if (fileCount) chunks.push(`${fileCount} 个文件`);
  if (failed) chunks.push(`${failed} 个失败`);
  return chunks.join(" · ");
}

function formatDuration(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatFileAction(action: Extract<AgentTimelineEvent, { type: "file" }>["action"]) {
  if (action === "read") return "读取";
  if (action === "search") return "搜索";
  if (action === "edit") return "编辑";
  if (action === "create") return "新建";
  if (action === "delete") return "删除";
  return "重命名";
}

function toAgentTimelineEvent(value: unknown): AgentTimelineEvent[] {
  if (!isRecord(value)) return [];
  const type = stringField(value, "type");
  const status = stringField(value, "status");
  if (!isTimelineStatus(status)) return [];
  const id = optionalStringField(value, "id");
  if (type === "reasoning") {
    const title = stringField(value, "title");
    if (!title) return [];
    return [{ type, id, status, title, summary: optionalStringField(value, "summary"), expandedText: optionalStringField(value, "expandedText") }];
  }
  if (type === "file") {
    const action = stringField(value, "action");
    const path = stringField(value, "path");
    if (!isFileAction(action) || !path) return [];
    return [{ type, id, status, action, path, detail: optionalStringField(value, "detail") }];
  }
  if (type === "command") {
    const command = stringField(value, "command");
    if (!command) return [];
    return [{ type, id, status, command, cwd: optionalStringField(value, "cwd"), durationMs: numberField(value, "durationMs"), exitCode: numberField(value, "exitCode"), stdout: optionalStringField(value, "stdout"), stderr: optionalStringField(value, "stderr") }];
  }
  if (type === "tool") {
    const toolName = stringField(value, "toolName");
    if (!toolName) return [];
    return [{ type, id, status, toolName, serverName: optionalStringField(value, "serverName"), inputSummary: optionalStringField(value, "inputSummary"), outputSummary: optionalStringField(value, "outputSummary"), raw: optionalStringField(value, "raw") }];
  }
  if (type === "fileChange") {
    const files = arrayField(value, "files").flatMap(toTimelineFileChangeItem);
    if (!files.length) return [];
    return [{ type, id, status, title: optionalStringField(value, "title"), files, diff: optionalStringField(value, "diff") }];
  }
  if (type === "approval") {
    const title = stringField(value, "title");
    if (!title) return [];
    return [{ type, id, status, title, detail: optionalStringField(value, "detail") }];
  }
  if (type === "validation") {
    const title = stringField(value, "title");
    if (!title) return [];
    return [{ type, id, status, title, summary: optionalStringField(value, "summary"), detail: optionalStringField(value, "detail") }];
  }
  if (type === "final_report" && (status === "success" || status === "failed" || status === "paused")) {
    const title = stringField(value, "title");
    const summary = stringField(value, "summary");
    if (!title || !summary) return [];
    return [{ type, id, status, title, summary, detail: optionalStringField(value, "detail") }];
  }
  if (type === "error" && status === "failed") {
    const summary = stringField(value, "summary");
    if (!summary) return [];
    return [{ type, id, status, summary, detail: optionalStringField(value, "detail") }];
  }
  return [];
}

function toTimelineFileChangeItem(value: unknown): AgentFileChangeItem[] {
  if (!isRecord(value)) return [];
  const path = stringField(value, "path");
  const status = stringField(value, "status");
  if (!path || !isFileChangeStatus(status)) return [];
  return [{ path, status, stat: optionalStringField(value, "stat") }];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "string" ? field : "";
}

function optionalStringField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "string" && field.trim() ? field : undefined;
}

function numberField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "number" && Number.isFinite(field) ? field : undefined;
}

function arrayField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return Array.isArray(field) ? field : [];
}

function isTimelineStatus(value: string): value is AgentTimelineStatus {
  return value === "queued" || value === "running" || value === "success" || value === "failed" || value === "paused";
}

function isFileAction(value: string): value is Extract<AgentTimelineEvent, { type: "file" }>["action"] {
  return value === "read" || value === "search" || value === "edit" || value === "create" || value === "delete" || value === "rename";
}

function isFileChangeStatus(value: string): value is AgentFileChangeItem["status"] {
  return value === "added" || value === "modified" || value === "deleted" || value === "renamed";
}
