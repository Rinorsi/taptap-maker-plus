import React, { ReactNode } from "react";
import { Copy, Wrench, RefreshCcw, Settings, Loader2, AlertTriangle, X } from "lucide-react";
import { cn } from "../../../lib/utils";

// --- UserBubble Component ---
export interface UserBubbleProps {
  children: ReactNode;
  actionBar?: ReactNode;
  branchPicker?: ReactNode;
  className?: string;
  bubbleClassName?: string;
}

export function UserBubble({
  children,
  actionBar,
  branchPicker,
  className,
  bubbleClassName,
}: UserBubbleProps) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <div
        className={cn(
          "peer relative ml-auto w-fit max-w-[800px] whitespace-pre-wrap break-words rounded-[18px] rounded-tr-sm border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-[15px] leading-relaxed text-[#1f2328] text-left shadow-sm empty:hidden dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22)]",
          bubbleClassName
        )}
      >
        {children}
      </div>
      {actionBar}
      {branchPicker}
    </div>
  );
}

// --- AssistantMessage Component ---
export interface AssistantMessageProps {
  children: ReactNode;
  actionBar?: ReactNode;
  branchPicker?: ReactNode;
  modelInfo?: ReactNode;
  className?: string;
  contentClassName?: string;
  footerClassName?: string;
}

export function AssistantMessage({
  children,
  actionBar,
  branchPicker,
  modelInfo,
  className,
  contentClassName,
  footerClassName,
}: AssistantMessageProps) {
  return (
    <div className={cn("w-full max-w-[760px] group flex flex-col items-start pt-1", className)}>
      <div className={cn("min-w-0 w-full break-words rounded-none p-0 text-[15px] leading-relaxed text-[#1f2328] shadow-none dark:text-[#e4e7ee]", contentClassName)}>
        {children}
      </div>
      {(modelInfo || actionBar || branchPicker) && (
        <div className={cn("mt-2 flex min-h-7 items-center gap-2", footerClassName)}>
          {modelInfo}
          {actionBar}
          {branchPicker}
        </div>
      )}
    </div>
  );
}

// --- PendingAssistantMessage Component ---
export interface PendingAssistantMessageProps {
  modelName: string;
  stage: string;
  timeline?: ReactNode;
}

export function PendingAssistantMessage({
  modelName,
  stage,
  timeline,
}: PendingAssistantMessageProps) {
  return (
    <div className="flex w-full max-w-[760px] flex-col py-0.5">
      <div className="flex min-w-0 items-center gap-2 text-[12px] text-[#656d76] dark:text-[#8a94a6]">
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/5 px-2 py-0.5 font-medium dark:bg-white/10">
          <Settings className="h-3 w-3" /> {modelName}
        </span>
        <span className="shrink-0 text-black/25 dark:text-white/25">•</span>
        <span className="flex min-w-0 items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />
          <span className="truncate">{stage}</span>
        </span>
      </div>
      {timeline ? <div className="mt-5">{timeline}</div> : null}
    </div>
  );
}

// --- RuntimeErrorCard Component ---
export interface RuntimeErrorCardProps {
  summary: string;
  detail: string;
  stageText?: string;
  expanded: boolean;
  onToggleExpanded: () => void;
  onRetry?: () => void;
  iconType?: "x" | "warning";
}

export function RuntimeErrorCard({
  summary,
  detail,
  stageText = "发生于 Agent runtime 阶段",
  expanded,
  onToggleExpanded,
  onRetry,
  iconType = "x",
}: RuntimeErrorCardProps) {
  const IconComponent = iconType === "warning" ? AlertTriangle : X;

  return (
    <div className="my-2 w-full max-w-[760px] overflow-hidden rounded-xl border border-rose-200 bg-[#fff5f5] dark:border-rose-900/50 dark:bg-[#2c1518]">
      <div className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center text-rose-600 dark:text-rose-400">
            <IconComponent className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="break-words text-[13px] font-semibold text-rose-900 dark:text-rose-200">
              {summary}
            </div>
            <div className="mt-0.5 text-[12px] text-rose-600/80 dark:text-rose-400/80">
              {stageText}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            className="rounded-md px-3 py-1.5 text-[12px] font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
            onClick={onToggleExpanded}
          >
            {expanded ? "收起日志" : "查看日志"}
          </button>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-[12px] font-medium text-rose-700 shadow-sm border border-rose-200 hover:bg-rose-50 dark:bg-[#3b1c21] dark:border-rose-800 dark:text-rose-300 dark:hover:bg-[#4a2329] transition-colors"
            >
              <RefreshCcw className="h-3.5 w-3.5" />
              重试
            </button>
          )}
        </div>
      </div>
      {expanded && (
        <div className="border-t border-rose-200 bg-[#fdf5f5] p-4 dark:border-rose-900/50 dark:bg-black/40">
          <pre className="max-h-[200px] overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-rose-800 custom-scrollbar dark:text-rose-300">
            {detail}
          </pre>
        </div>
      )}
    </div>
  );
}
