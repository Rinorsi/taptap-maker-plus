import { CheckCircle2Icon, Loader2Icon, XCircleIcon } from "lucide-react";
import type { FC } from "react";
import { cn } from "../../../lib/utils";
import type { AgentRuntimePart } from "./agentRuntimeParts";

export const AgentRuntimeStatusParts: FC<{ parts: AgentRuntimePart[] }> = ({ parts }) => {
  if (!parts.length) return null;
  return (
    <div className="my-2 flex flex-col gap-3">
      {parts.map((part, index) => part.type === "error" ? (
        <div key={`${part.type}-${index}`} className="flex flex-col gap-2 rounded-xl border border-rose-500/20 bg-rose-50/50 p-4 dark:border-rose-500/20 dark:bg-rose-500/5">
          <div className="flex items-start gap-3">
            <XCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-[13px] font-semibold text-rose-700 dark:text-rose-400">{part.title}</span>
              <span className="text-[12px] text-rose-600/80 dark:text-rose-400/80">{part.summary}</span>
              <div className="mt-2 max-h-[200px] overflow-auto rounded bg-black/5 p-2 font-mono text-[11px] text-rose-800 dark:bg-white/5 dark:text-rose-300">
                {part.detail}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div key={`${part.type}-${index}`} className="flex items-center gap-2">
          {part.state === "running" ? (
            <div className="flex items-center gap-2 rounded-full border border-black/10 bg-[#fbfbfb] px-3 py-1.5 shadow-sm dark:border-white/10 dark:bg-[#16181d]">
              <Loader2Icon className="h-3.5 w-3.5 animate-spin text-[#656d76] dark:text-[#8a94a6]" />
              <span className="text-[12px] font-medium text-[#1f2328] dark:text-[#e4e7ee]">
                {part.rows.find((r) => r.label === "provider")?.value && (
                  <>
                    <span className="text-[#656d76] dark:text-[#8a94a6]">{part.rows.find((r) => r.label === "provider")?.value}</span>
                    <span className="mx-1.5 text-black/20 dark:text-white/20">|</span>
                  </>
                )}
                {part.title}...
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <CheckCircle2Icon className="h-4 w-4 text-emerald-500" />
              <span className="text-[12px] font-medium text-[#1f2328] dark:text-[#e4e7ee]">{part.title}</span>
              {part.rows.length > 0 && (
                <div className="ml-2 flex items-center gap-2">
                  <span className="text-black/20 dark:text-white/20">|</span>
                  <div className="flex gap-2 text-[11px] text-[#656d76] dark:text-[#8a94a6]">
                    {part.rows.filter(r => r.label !== "status").map((row) => (
                      <span key={row.label}>{row.label}: {row.value}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
