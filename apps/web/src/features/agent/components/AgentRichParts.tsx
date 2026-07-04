import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CheckIcon, CopyIcon, ExternalLinkIcon, FileCode2Icon, FileImageIcon, FileTextIcon, GitCompareIcon, ImageIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "../../../lib/utils";

type AgentRichPartShellProps = {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

export type AgentFileChangeItem = {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed";
  stat?: string;
};

export type AgentAttachmentItem = {
  id: string;
  name: string;
  kind: "image" | "video" | "audio" | "pdf" | "document" | "patch" | "code" | "other";
  meta?: string;
  url?: string;
};


export type AgentRichPartDescriptor =
  | { type: "code"; id?: string; title?: string; language?: string; code: string }
  | { type: "unified-diff"; id?: string; title?: string; diff: string }
  | { type: "split-diff"; id?: string; title?: string; before: string; after: string }
  | { type: "file-changes"; id?: string; files: AgentFileChangeItem[] }
  | { type: "image"; id?: string; name: string; src?: string; large?: boolean }
  | { type: "attachments"; id?: string; items: AgentAttachmentItem[] };

export function getAgentRichPartsFromMetadata(metadata: Record<string, unknown>): AgentRichPartDescriptor[] {
  const value = metadata.richParts;
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => toAgentRichPartDescriptor(entry));
}

function toAgentRichPartDescriptor(value: unknown): AgentRichPartDescriptor[] {
  if (!isRecord(value)) return [];
  const type = stringField(value, "type");
  const id = optionalStringField(value, "id");
  if (type === "code") {
    const code = stringField(value, "code");
    if (!code) return [];
    return [{ type, id, title: optionalStringField(value, "title"), language: optionalStringField(value, "language"), code }];
  }
  if (type === "unified-diff") {
    const diff = stringField(value, "diff");
    if (!diff) return [];
    return [{ type, id, title: optionalStringField(value, "title"), diff }];
  }
  if (type === "split-diff") {
    const before = stringField(value, "before");
    const after = stringField(value, "after");
    if (!before && !after) return [];
    return [{ type, id, title: optionalStringField(value, "title"), before, after }];
  }
  if (type === "file-changes") {
    const files = arrayField(value, "files").flatMap(toAgentFileChangeItem);
    if (!files.length) return [];
    return [{ type, id, files }];
  }
  if (type === "image") {
    const name = stringField(value, "name");
    if (!name) return [];
    return [{ type, id, name, src: optionalStringField(value, "src"), large: value.large === true }];
  }
  if (type === "attachments") {
    const items = arrayField(value, "items").flatMap(toAgentAttachmentItem);
    if (!items.length) return [];
    return [{ type, id, items }];
  }
  return [];
}

function toAgentFileChangeItem(value: unknown): AgentFileChangeItem[] {
  if (!isRecord(value)) return [];
  const path = stringField(value, "path");
  const status = stringField(value, "status");
  if (!path || !isAgentFileChangeStatus(status)) return [];
  return [{ path, status, stat: optionalStringField(value, "stat") }];
}

function toAgentAttachmentItem(value: unknown): AgentAttachmentItem[] {
  if (!isRecord(value)) return [];
  const id = stringField(value, "id");
  const name = stringField(value, "name");
  const kind = stringField(value, "kind");
  if (!id || !name || !isAgentAttachmentKind(kind)) return [];
  return [{ id, name, kind, meta: optionalStringField(value, "meta"), url: optionalStringField(value, "url") }];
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

function arrayField(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return Array.isArray(field) ? field : [];
}

function isAgentFileChangeStatus(value: string): value is AgentFileChangeItem["status"] {
  return value === "added" || value === "modified" || value === "deleted" || value === "renamed";
}

function isAgentAttachmentKind(value: string): value is AgentAttachmentItem["kind"] {
  return value === "image" || value === "video" || value === "audio" || value === "pdf" || value === "document" || value === "patch" || value === "code" || value === "other";
}

export function AgentRichParts({ parts }: { parts: AgentRichPartDescriptor[] }) {
  if (!parts.length) return null;
  return (
    <div className="mt-3 space-y-3">
      {parts.map((part, index) => <AgentRichPart key={part.id ?? `${part.type}:${index}`} part={part} />)}
    </div>
  );
}

function AgentRichPart({ part }: { part: AgentRichPartDescriptor }) {
  if (part.type === "code") return <AgentCodeBlockPart title={part.title} language={part.language} code={part.code} />;
  if (part.type === "unified-diff") return <AgentUnifiedDiffPart title={part.title} diff={part.diff} />;
  if (part.type === "split-diff") return <AgentSplitDiffPart title={part.title} before={part.before} after={part.after} />;
  if (part.type === "file-changes") return <AgentFileChangePart files={part.files} />;
  if (part.type === "image") return <AgentImagePart name={part.name} src={part.src} large={part.large} />;
  return <AgentAttachmentGrid items={part.items} />;
}

export function AgentMarkdownPart({ children }: { children: string }) {
  return (
    <div className={agentMarkdownClassName}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={agentMarkdownComponents}>{children}</ReactMarkdown>
    </div>
  );
}

const agentMarkdownComponents = {
  pre: ({ children }: { children?: ReactNode }) => <>{children}</>,
  code: ({ className, children, ...props }: { className?: string; children?: ReactNode }) => {
    const value = String(children ?? "").replace(/\n$/, "");
    const language = className?.match(/language-([^\s]+)/)?.[1];
    if (language || value.includes("\n")) {
      return <AgentCodeBlockPart title={language ? `代码 · ${language}` : "代码"} language={language ?? "text"} code={value} />;
    }
    return <code className={className} {...props}>{children}</code>;
  },
};

const agentMarkdownClassName = [
  "min-w-0 max-w-full break-words",
  "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
  "[&_p]:my-3 [&_p]:leading-relaxed",
  "[&_a]:text-[#008f84] [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-[#00a99a]",
  "[&_strong]:font-semibold [&_strong]:text-[#1f2328] dark:[&_strong]:text-[#f4f6fb]",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-[3px] [&_blockquote]:border-black/20 [&_blockquote]:pl-4 [&_blockquote]:text-[#656d76] dark:[&_blockquote]:border-white/20 dark:[&_blockquote]:text-[#8a94a6]",
  "[&_ul]:my-3 [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ol]:my-3 [&_ol]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_li]:leading-relaxed [&_li]:marker:text-[#8a94a6]",
  "[&_table]:my-3 [&_table]:block [&_table]:w-full [&_table]:max-w-full [&_table]:overflow-auto [&_table]:rounded-xl [&_table]:border [&_table]:border-black/10 [&_table]:border-separate [&_table]:border-spacing-0 dark:[&_table]:border-white/10",
  "[&_th]:border-b [&_th]:border-black/10 [&_th]:bg-[#f6f8fa] [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-[#1f2328] dark:[&_th]:border-white/10 dark:[&_th]:bg-[#161b22] dark:[&_th]:text-[#e6edf3]",
  "[&_td]:border-b [&_td]:border-black/5 [&_td]:px-4 [&_td]:py-2.5 dark:[&_td]:border-white/5",
  "[&_code]:rounded-md [&_code]:bg-black/5 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-[#1f2328] dark:[&_code]:bg-white/10 dark:[&_code]:text-zinc-200",
  "[&_pre]:relative [&_pre]:my-4 [&_pre]:max-h-[440px] [&_pre]:overflow-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-black/10 [&_pre]:bg-[#f8f9fa] [&_pre]:p-4 [&_pre]:pt-9 [&_pre]:font-mono [&_pre]:text-[12px] [&_pre]:leading-5 [&_pre]:text-[#24292f] [&_pre]:shadow-sm dark:[&_pre]:border-white/10 dark:[&_pre]:bg-[#0d1117] dark:[&_pre]:text-[#e6edf3]",
  "[&_pre]:before:absolute [&_pre]:before:inset-x-0 [&_pre]:before:top-0 [&_pre]:before:h-7 [&_pre]:before:border-b [&_pre]:before:border-black/5 [&_pre]:before:bg-[#f1f3f5] dark:[&_pre]:before:border-white/10 dark:[&_pre]:before:bg-[#161b22]",
  "[&_pre]:after:absolute [&_pre]:after:left-3 [&_pre]:after:top-1.5 [&_pre]:after:font-mono [&_pre]:after:text-[11px] [&_pre]:after:font-semibold [&_pre]:after:text-[#495057] [&_pre]:after:content-['CODE'] dark:[&_pre]:after:text-[#e6edf3]",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-inherit",
].join(" ");

export function AgentCodeBlockPart({ title = "代码", language = "text", code }: { title?: string; language?: string; code: string }) {
  return (
    <div className="my-3 w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#f8f9fa] dark:border-white/10 dark:bg-[#0d1117]">
      <div className="flex items-center justify-between border-b border-black/5 bg-[#f1f3f5] px-4 py-2 dark:border-white/10 dark:bg-[#161b22]">
        <div className="flex items-center gap-2 text-[12px] text-[#495057] dark:text-[#e6edf3]">
          <FileCode2Icon className="h-3.5 w-3.5 text-[#868e96] dark:text-[#7d8590]" />
          <span className="font-mono">{title || "代码"}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#868e96] dark:text-[#7d8590]">
          <span>{language}</span>
          <CopyButton value={code} label="Copy" />
        </div>
      </div>
      <pre className="max-h-[400px] overflow-auto p-4 font-mono text-[12px] leading-5 text-[#24292f] dark:text-[#e6edf3] custom-scrollbar">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function AgentUnifiedDiffPart({ title = "文件 Diff", diff }: { title?: string; diff: string }) {
  const [expanded, setExpanded] = useState(true);
  const rows = diff.split("\n");
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#fbfbfb] shadow-sm dark:border-white/10 dark:bg-[#16181d] my-2 flex flex-col">
      <div className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left transition-colors dark:bg-[#1a1c21] shrink-0">
        <div className="flex items-center gap-3">
          <GitCompareIcon className="h-4 w-4 text-[#00a99a]" />
          <div>
            <div className="text-[13px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">{title}</div>
            <div className="text-[11px] text-[#656d76] dark:text-[#7d8590]">{rows.length} lines</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton value={diff} label="Copy" />
          <button type="button" onClick={() => setExpanded(!expanded)} className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cn("h-4 w-4 shrink-0 text-[#656d76] transition-transform dark:text-[#7d8590]", expanded && "rotate-180")}><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="border-t border-black/5 bg-[#f8f9fa] py-2 font-mono text-[12px] leading-5 dark:border-white/5 dark:bg-[#0d1117] max-h-[400px] overflow-x-auto overflow-y-auto custom-scrollbar">
          <div className="w-max min-w-full">
            {rows.map((row, index) => {
              const isAdd = row.startsWith("+") && !row.startsWith("+++");
              const isDel = row.startsWith("-") && !row.startsWith("---");
              const isMeta = row.startsWith("@@") || row.startsWith("+++") || row.startsWith("---");
              return (
                <div 
                  key={`${index}:${row}`} 
                  className={cn(
                    "whitespace-pre px-4 py-0.5", 
                    isAdd && "bg-emerald-500/10 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300", 
                    isDel && "bg-rose-500/10 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300", 
                    isMeta && "bg-[#e6f3ff] text-[#005cc5] dark:bg-[#101e36] dark:text-[#79c0ff]", 
                    !isAdd && !isDel && !isMeta && "text-[#24292f] dark:text-[#c9d1d9]"
                  )}
                >
                  {row || " "}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AgentSplitDiffPart({ title = "左右 Diff", before, after }: { title?: string; before: string; after: string }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-black/10 bg-[#fbfbfb] shadow-sm dark:border-white/10 dark:bg-[#16181d] my-2 flex flex-col">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left transition-colors hover:bg-black/5 dark:bg-[#1a1c21] dark:hover:bg-white/5 shrink-0">
        <span className="flex min-w-0 items-center gap-3"><GitCompareIcon className="h-4 w-4 text-[#00a99a]" /><span className="truncate text-[13px] font-semibold text-[#1f2328] dark:text-[#f4f6fb]">{title}</span></span>
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cn("h-4 w-4 shrink-0 text-[#656d76] transition-transform dark:text-[#7d8590]", expanded && "rotate-180")}><path d="m6 9 6 6 6-6"/></svg>
      </button>
      {expanded ? (
        <div className="grid border-t border-black/5 text-[12px] font-mono leading-5 dark:border-white/5 sm:grid-cols-2 overflow-x-auto min-w-full">
          <pre className="overflow-x-auto bg-rose-500/5 p-4 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300 custom-scrollbar">{before}</pre>
          <pre className="overflow-x-auto border-l border-black/5 bg-emerald-500/5 p-4 text-emerald-800 dark:border-white/5 dark:bg-emerald-500/10 dark:text-emerald-300 custom-scrollbar">{after}</pre>
        </div>
      ) : null}
    </div>
  );
}

export function AgentFileChangePart({ files }: { files: AgentFileChangeItem[] }) {
  return (
    <div className="w-full max-w-[760px] py-2">
      <div className="flex items-center gap-2 font-medium text-[#1f2328] dark:text-[#e4e7ee]">
        <FileTextIcon className="h-4 w-4 text-[#00a99a]" /> 已修改 {files.length} 个文件
      </div>
      <div className="mt-3 flex flex-col gap-2 pl-6">
        {files.map((file) => {
          let toneClass = "";
          if (file.status === "added") toneClass = "border-emerald-500/20 bg-emerald-50/50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/5 dark:text-emerald-400";
          else if (file.status === "deleted") toneClass = "border-rose-500/20 bg-rose-50/50 text-rose-700 line-through dark:border-rose-500/20 dark:bg-rose-500/5 dark:text-rose-400";
          else if (file.status === "renamed") toneClass = "border-violet-500/20 bg-violet-50/50 text-violet-700 dark:border-violet-500/20 dark:bg-violet-500/5 dark:text-violet-400";
          else toneClass = "border-black/10 bg-[#fbfbfb] text-[#1f2328] dark:border-white/10 dark:bg-[#16181d] dark:text-[#e4e7ee]";
          
          return (
            <button key={`${file.path}:${file.status}`} type="button" className={cn("flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 shadow-sm transition-colors hover:bg-black/5 dark:hover:bg-white/5", toneClass)}>
              <span className="truncate font-mono text-[12px] font-medium">{file.path}</span>
              {file.stat ? <span className="shrink-0 font-mono text-[11px] opacity-70">{file.stat}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AgentImagePart({ name, src, large = false }: { name: string; src?: string; large?: boolean }) {
  return (
    <button type="button" className={cn("group block overflow-hidden rounded-2xl border border-black/10 bg-[#fbfbfb] text-left shadow-sm transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-[#16181d] dark:hover:bg-white/5 my-2", large ? "w-full max-w-[420px]" : "w-36")}>
      {src ? <img src={src} alt={name} className={cn("w-full object-cover", large ? "h-[230px]" : "h-28")} /> : <MockImage className={large ? "h-[230px]" : "h-28"} />}
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]"><span className="min-w-0 truncate font-medium text-[#1f2328] dark:text-[#e4e7ee]">{name}</span><ExternalLinkIcon className="h-3.5 w-3.5 shrink-0 text-[#656d76] dark:text-[#8a94a6] opacity-0 transition-opacity group-hover:opacity-100" /></div>
    </button>
  );
}

export function AgentAttachmentGrid({ items }: { items: AgentAttachmentItem[] }) {
  return (
    <div className="flex flex-wrap gap-2 py-2">
      {items.map((item) => <AgentAttachmentTile key={item.id} item={item} />)}
    </div>
  );
}

function AgentAttachmentTile({ item }: { item: AgentAttachmentItem }) {
  return (
    <button type="button" className="flex items-center gap-3 rounded-full border border-black/10 bg-[#fbfbfb] py-1.5 pl-2 pr-4 shadow-sm transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-[#16181d] dark:hover:bg-white/5">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/5 text-[#656d76] dark:bg-white/5 dark:text-[#8a94a6]">
        {attachmentIcon(item.kind)}
      </div>
      <div className="flex flex-col items-start">
        <span className="text-[12px] font-medium text-[#1f2328] dark:text-[#e4e7ee] leading-tight">{item.name}</span>
        {item.meta ? <span className="text-[10px] text-[#656d76] dark:text-[#7d8590] mt-0.5">{item.meta}</span> : null}
      </div>
    </button>
  );
}

function AgentRichPartShell({ title, subtitle, icon, actions, children, className }: AgentRichPartShellProps) {
  return (
    <div className={cn("max-w-[760px] rounded-2xl border border-black/10 bg-white/75 p-3 text-[13px] shadow-sm dark:border-white/10 dark:bg-[#202228]/85", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-black/5 px-3 py-2 dark:border-white/5">
        <div className="flex min-w-0 items-center gap-2 font-semibold text-agent-text">{icon}<span className="min-w-0 truncate">{title}</span>{subtitle ? <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-normal text-agent-muted dark:bg-white/8">{subtitle}</span> : null}</div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!navigator.clipboard || copied) return;
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }
  return <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-full px-2 text-[12px] text-agent-muted transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/8" onClick={() => void copy()}>{copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}{copied ? "已复制" : label}</button>;
}

function MockImage({ className }: { className?: string }) {
  return <div className={cn("relative overflow-hidden bg-gradient-to-br from-[#c7fff7] via-[#83d8cf] to-[#2b6f69]", className)}><ImageIcon className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow" /><div className="absolute inset-x-0 top-0 h-10 bg-white/18" /><div className="absolute bottom-6 right-8 h-16 w-28 rounded-2xl bg-black/20" /></div>;
}

function attachmentIcon(kind: AgentAttachmentItem["kind"]) {
  if (kind === "image") return <FileImageIcon className="h-4 w-4" />;
  if (kind === "code" || kind === "patch") return <FileCode2Icon className="h-4 w-4" />;
  return <FileTextIcon className="h-4 w-4" />;
}
