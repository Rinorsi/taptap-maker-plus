import {
  Archive,
  Bug,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FolderOpen,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { AgentSessionRecord } from "../api";
import type { ProjectSummary } from "../../../api";
import { cn } from "../../../lib/utils";
import { formatShortTime } from "../utils";

type ProjectSessionGroup = {
  projectId: string;
  label: string;
  sessions: AgentSessionRecord[];
};

export function AgentSessionSidebar({
  collapsed,
  sessions,
  projects,
  activeSessionId,
  previewProjectId,
  previewInstanceActive = false,
  previewInstanceMuted = false,
  loading,
  onToggleCollapsed,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onArchiveSession
}: {
  collapsed: boolean;
  sessions: AgentSessionRecord[];
  projects: ProjectSummary[];
  activeSessionId?: string;
  previewProjectId?: string;
  previewInstanceActive?: boolean;
  previewInstanceMuted?: boolean;
  loading: boolean;
  onToggleCollapsed: () => void;
  onNewSession: () => void;
  onSelectSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, title: string) => Promise<void> | void;
  onArchiveSession: (sessionId?: string) => Promise<void> | void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingSessionId, setEditingSessionId] = useState<string>();
  const [editingTitle, setEditingTitle] = useState("");
  const [busySessionId, setBusySessionId] = useState<string>();
  const [busyAction, setBusyAction] = useState<"rename" | "archive">();
  const [collapsedProjectIds, setCollapsedProjectIds] = useState<Set<string>>(() => new Set());

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const grouped = new Map<string, AgentSessionRecord[]>();
    for (const session of sessions) {
      if (query && !session.title.toLowerCase().includes(query) && !readProjectName(session.projectId, projects).toLowerCase().includes(query)) continue;
      const projectId = session.projectId || "unassigned";
      if (!grouped.has(projectId)) grouped.set(projectId, []);
      grouped.get(projectId)!.push(session);
    }
    const groups: ProjectSessionGroup[] = Array.from(grouped.entries()).map(([projectId, groupSessions]) => ({
      projectId,
      label: projectId === "unassigned" ? "未分配项目" : readProjectName(projectId, projects),
      sessions: groupSessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    }));
    groups.sort((a, b) => (b.sessions[0]?.updatedAt ?? "").localeCompare(a.sessions[0]?.updatedAt ?? ""));
    return groups;
  }, [projects, searchQuery, sessions]);

  function beginRename(session: AgentSessionRecord) {
    setEditingSessionId(session.id);
    setEditingTitle(session.title);
  }

  function cancelRename() {
    setEditingSessionId(undefined);
    setEditingTitle("");
  }

  async function submitRename(sessionId: string) {
    const title = editingTitle.trim();
    if (!title) {
      cancelRename();
      return;
    }
    cancelRename();
    setBusySessionId(sessionId);
    setBusyAction("rename");
    try {
      await onRenameSession(sessionId, title);
    } finally {
      setBusySessionId(undefined);
      setBusyAction(undefined);
    }
  }

  async function submitArchive(sessionId: string) {
    setBusySessionId(sessionId);
    setBusyAction("archive");
    try {
      await onArchiveSession(sessionId);
    } finally {
      setBusySessionId(undefined);
      setBusyAction(undefined);
    }
  }

  function openDebugGallery() {
    const url = new URL(window.location.href);
    url.searchParams.set("agentUiDebug", "1");
    window.history.pushState(null, "", url);
    window.dispatchEvent(new Event("taptap:agent-ui-debug-change"));
  }

  function toggleProject(projectId: string) {
    setCollapsedProjectIds((current) => {
      const next = new Set(current);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  }

  return (
    <aside className="tokenicode-sidebar flex h-full min-h-0 flex-col overflow-hidden bg-[#f3f4f6] text-agent-text dark:bg-[#1d1e22]" data-tokenicode-sidebar>
      <div className={cn("flex shrink-0 flex-col gap-4 border-b border-agent-border px-3 pb-3 pt-8", collapsed && "items-center px-2") }>
        <div className={cn("flex w-full items-center gap-2", collapsed ? "justify-center" : "justify-between") }>
          {!collapsed ? (
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00d1bf] text-xs font-black text-[#062421] shadow-[0_0_18px_rgba(0,209,191,0.28)]">TM</div>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-bold tracking-tight text-agent-text">TapTap Maker</div>
                <div className="truncate text-[10px] uppercase tracking-[0.18em] text-agent-subtle">Agent</div>
              </div>
            </div>
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00d1bf] text-xs font-black text-[#062421]">TM</div>
          )}
          {!collapsed ? (
            <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-agent-muted transition-colors hover:bg-agent-panel hover:text-agent-text" title="收起侧边栏" onClick={onToggleCollapsed}>
              <ChevronLeft className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onNewSession}
          disabled={loading}
          className={cn(
            "inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-agent-border bg-agent-panel text-[13px] font-semibold text-agent-text shadow-sm transition-colors hover:bg-agent-surface disabled:cursor-wait disabled:opacity-60",
            collapsed ? "w-9" : "w-full px-3",
          )}
          title="新建对话"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquarePlus className="h-4 w-4 text-[#00a99a]" />}
          {!collapsed ? <span>新建对话</span> : null}
        </button>

        {!collapsed ? (
          <div className="flex h-9 items-center gap-2 rounded-xl border border-agent-border bg-agent-panel px-3 focus-within:border-[#00d1bf]/50 focus-within:shadow-[0_0_0_3px_rgba(0,217,197,0.10)]">
            <Search className="h-3.5 w-3.5 shrink-0 text-agent-subtle" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索对话或项目"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-agent-text outline-none placeholder:text-agent-subtle"
            />
            {searchQuery ? (
              <button type="button" className="rounded p-0.5 text-agent-subtle hover:bg-agent-surface hover:text-agent-text" onClick={() => setSearchQuery("")} title="清空搜索">
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={cn("min-h-0 flex-1 overflow-y-auto py-3", collapsed ? "px-2" : "px-3")}>
        {filteredGroups.length > 0 ? filteredGroups.map((group) => {
          const projectCollapsed = collapsedProjectIds.has(group.projectId);
          const projectHasPreview = previewInstanceActive && group.projectId === previewProjectId;
          return (
            <div key={group.projectId} className="mb-4">
              {!collapsed ? (
                <button
                  type="button"
                  className="group/project mb-1 flex h-7 w-full items-center gap-2 rounded-lg px-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-agent-subtle transition-colors hover:bg-agent-panel hover:text-agent-muted"
                  onClick={() => toggleProject(group.projectId)}
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate normal-case tracking-normal">{group.label}</span>
                  {projectHasPreview ? <PreviewInstanceDot muted={previewInstanceMuted} /> : null}
                  <span className="shrink-0 rounded-full bg-agent-panel px-1.5 py-0.5 text-[10px] text-agent-subtle">{group.sessions.length}</span>
                </button>
              ) : null}
              {!projectCollapsed ? (
                <div className="flex flex-col gap-1">
                  {group.sessions.map((session) => (
                    <SessionRow
                      key={session.id}
                      session={session}
                      collapsed={collapsed}
                      active={session.id === activeSessionId}
                      projectName={group.label}
                      projectHasPreview={projectHasPreview}
                      previewInstanceMuted={previewInstanceMuted}
                      editing={editingSessionId === session.id}
                      editingTitle={editingTitle}
                      busy={busySessionId === session.id}
                      busyAction={busyAction}
                      onSelect={() => onSelectSession(session.id)}
                      onBeginRename={() => beginRename(session)}
                      onEditTitleChange={setEditingTitle}
                      onSubmitRename={() => void submitRename(session.id)}
                      onCancelRename={cancelRename}
                      onArchive={() => void submitArchive(session.id)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          );
        }) : (
          <div className={cn("rounded-2xl border border-dashed border-agent-border bg-agent-panel/60 text-center text-xs text-agent-muted", collapsed ? "p-2" : "p-4")}>
            {collapsed ? "-" : searchQuery ? "没有匹配的对话" : "暂无对话"}
          </div>
        )}
      </div>

      <div className={cn("shrink-0 border-t border-agent-border p-2", collapsed ? "flex flex-col items-center gap-2" : "space-y-1") }>
        <button
          type="button"
          onClick={openDebugGallery}
          className={cn("flex h-9 items-center gap-2 rounded-xl text-agent-muted transition-colors hover:bg-agent-panel hover:text-agent-text", collapsed ? "w-9 justify-center" : "w-full px-3 text-[13px]")}
          title="UI 调试样本"
        >
          <Bug className="h-4 w-4" />
          {!collapsed ? <span>UI 调试样本</span> : null}
        </button>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className={cn("flex h-9 items-center gap-2 rounded-xl text-agent-muted transition-colors hover:bg-agent-panel hover:text-agent-text", collapsed ? "w-9 justify-center" : "w-full px-3 text-[13px]")}
          title={collapsed ? "展开侧边栏" : "收起侧边栏"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!collapsed ? <span>收起侧边栏</span> : null}
        </button>
      </div>
    </aside>
  );
}

function SessionRow({
  session,
  collapsed,
  active,
  projectName,
  projectHasPreview,
  previewInstanceMuted,
  editing,
  editingTitle,
  busy,
  busyAction,
  onSelect,
  onBeginRename,
  onEditTitleChange,
  onSubmitRename,
  onCancelRename,
  onArchive,
}: {
  session: AgentSessionRecord;
  collapsed: boolean;
  active: boolean;
  projectName: string;
  projectHasPreview: boolean;
  previewInstanceMuted: boolean;
  editing: boolean;
  editingTitle: string;
  busy: boolean;
  busyAction?: "rename" | "archive";
  onSelect: () => void;
  onBeginRename: () => void;
  onEditTitleChange: (value: string) => void;
  onSubmitRename: () => void;
  onCancelRename: () => void;
  onArchive: () => void;
}) {
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onSelect}
        className={cn("relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors", active ? "bg-agent-panel text-[#00a99a] shadow-sm" : "text-agent-muted hover:bg-agent-panel hover:text-agent-text")}
        title={`${session.title} · ${projectName}`}
      >
        <MessageSquare className="h-4 w-4" />
        {projectHasPreview ? <PreviewInstanceDot muted={previewInstanceMuted} collapsed /> : null}
      </button>
    );
  }

  return (
    <div className={cn("group/session relative flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-1.5 transition-colors", active ? "border-agent-border bg-agent-panel text-agent-text shadow-sm" : "border-transparent text-agent-muted hover:bg-agent-panel/70 hover:text-agent-text")}>
      <MessageSquare className={cn("h-4 w-4 shrink-0", active ? "text-[#00a99a]" : "text-agent-subtle")} />
      {editing ? (
        <>
          <input
            value={editingTitle}
            onChange={(event) => onEditTitleChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSubmitRename();
              if (event.key === "Escape") onCancelRename();
            }}
            className="min-w-0 flex-1 rounded-lg border border-agent-border bg-agent-bg px-2 py-1 text-[13px] text-agent-text outline-none focus:border-[#00d1bf]/55"
            autoFocus
          />
          <IconButton title="保存名称" onClick={onSubmitRename}><Check className="h-3.5 w-3.5" /></IconButton>
          <IconButton title="取消重命名" onClick={onCancelRename}><X className="h-3.5 w-3.5" /></IconButton>
        </>
      ) : (
        <>
          <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-left">
            <span className="block truncate text-[13px] font-medium">{session.title}</span>
            <span className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] text-agent-subtle">
              {projectHasPreview ? <PreviewInstanceDot muted={previewInstanceMuted} /> : null}
              <span className="truncate">{projectName}</span>
            </span>
          </button>
          <span className="shrink-0 text-[10px] text-agent-subtle group-hover/session:hidden">
            {busy && busyAction === "rename" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : formatShortTime(session.updatedAt)}
          </span>
          <span className="hidden shrink-0 items-center gap-0.5 group-hover/session:flex">
            <IconButton title="重命名会话" onClick={onBeginRename}><Edit3 className="h-3.5 w-3.5" /></IconButton>
            <IconButton title={busy && busyAction === "archive" ? "正在归档..." : "归档会话"} onClick={onArchive} disabled={busy} danger>
              {busy && busyAction === "archive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
            </IconButton>
          </span>
        </>
      )}
    </div>
  );
}

function IconButton({ children, title, onClick, disabled, danger }: { children: React.ReactNode; title: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      disabled={disabled}
      className={cn("inline-flex h-6 w-6 items-center justify-center rounded-lg text-agent-subtle transition-colors hover:bg-agent-surface hover:text-agent-text disabled:cursor-wait disabled:opacity-60", danger && "hover:text-agent-warning")}
      title={title}
    >
      {children}
    </button>
  );
}

function PreviewInstanceDot({ muted, collapsed = false }: { muted: boolean; collapsed?: boolean }) {
  return (
    <span
      className={cn(
        "h-2 w-2 shrink-0 rounded-full border shadow-[0_0_8px_rgba(0,217,197,0.85)]",
        muted ? "border-amber-200 bg-amber-300" : "border-[#00ffeb] bg-[#00d9c5]",
        collapsed && "absolute right-1.5 top-1.5",
      )}
      title={`活跃实例：运行中；静音：${muted ? "是" : "否"}`}
      aria-label={`活跃实例，静音${muted ? "开启" : "关闭"}`}
    />
  );
}

function readProjectName(projectId: string | undefined, projects: ProjectSummary[]) {
  if (!projectId) return "未分配项目";
  return projects.find((project) => project.id === projectId)?.name ?? projectId;
}
