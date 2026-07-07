import { ChevronLeftIcon, FolderIcon, MessageSquareIcon, SearchIcon, SettingsIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { AgentSessionRecord } from "../api";
import type { ProjectSummary } from "../../../api";
import { formatShortTime } from "../utils";

export function TokenicodeSidebar({
  project,
  projects,
  sessions,
  activeSessionId,
  loading,
  onToggleCollapsed,
  onNewSession,
  onSelectSession,
}: {
  project?: ProjectSummary;
  projects: ProjectSummary[];
  sessions: AgentSessionRecord[];
  activeSessionId?: string;
  loading: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onNewSession: () => void;
  onSelectSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, title: string) => void;
  onArchiveSession: (sessionId?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const filteredSessions = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return sessions;
    return sessions.filter((session) => session.title.toLowerCase().includes(keyword));
  }, [query, sessions]);
  const groupedSessions = useMemo(() => groupSessions(filteredSessions, projects, project), [filteredSessions, project, projects]);

  return (
    <div className="flex h-full flex-col pt-8 pb-4">
      <div className="mb-6 mt-2 flex cursor-default items-center justify-between pl-5 pr-3.5">
        <div className="flex items-center pointer-events-none">
          <span className="text-[14px] font-bold tracking-tight text-[var(--color-text-primary)]">TOKEN/CODE</span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="rounded-lg p-1.5 text-[var(--color-text-tertiary)] transition-smooth hover:bg-[var(--color-bg-tertiary)] hover:text-[var(--color-text-primary)]"
          title="隐藏侧栏"
        >
          <ChevronLeftIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4">
        <button
          type="button"
          onClick={onNewSession}
          className="w-full rounded-xl bg-[var(--color-accent)] px-4 py-2.5 text-xs font-medium text-[var(--color-text-inverse)] shadow-[var(--shadow-sm)] transition-smooth hover:bg-[var(--color-accent-hover)]"
          data-testid="new-session-button"
        >
          + 新任务
        </button>
      </div>

      <div className="px-4 pt-4">
        <label className="flex h-[42px] items-center gap-2 rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-input)] px-4 text-[13px] text-[var(--color-text-tertiary)] transition-smooth focus-within:border-[var(--color-border-focus)]">
          <SearchIcon className="h-4 w-4 shrink-0" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索任务..."
            className="min-w-0 flex-1 bg-transparent text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-tertiary)]"
          />
        </label>
      </div>

      <div className="mt-5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
        {groupedSessions.map((group) => (
          <section key={group.id} className="mb-5">
            <div className="mb-1.5 flex items-center gap-2 px-5 text-[13px] font-semibold tracking-tight text-[var(--color-text-primary)]">
              <FolderIcon className="h-4 w-4" />
              <span className="min-w-0 truncate">{group.label}</span>
              <span className="ml-auto text-[12px] font-normal text-[var(--color-text-tertiary)]">{group.sessions.length} 个任务</span>
            </div>
            <div className="space-y-0.5 px-3">
              {group.sessions.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  disabled={loading}
                  onClick={() => onSelectSession(session.id)}
                  className={[
                    "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-smooth",
                    session.id === activeSessionId
                      ? "bg-[var(--color-bg-tertiary)] text-[var(--color-text-primary)]"
                      : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]",
                  ].join(" ")}
                >
                  <MessageSquareIcon className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-tertiary)]" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{session.title}</span>
                  <span className="shrink-0 text-[12px] text-[var(--color-text-tertiary)]">{formatShortTime(session.updatedAt)}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-3 border-t border-[var(--color-border-subtle)] px-3 pt-3">
        <div className="rounded-xl px-3 py-2 text-[12px] leading-5 text-[var(--color-text-muted)]">
          <div className="truncate text-sm font-semibold text-[var(--color-text-primary)]">{project?.name ?? "未选择项目"}</div>
          <div className="truncate">{project?.rootPath ?? ""}</div>
        </div>
        <button
          type="button"
          className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--color-text-muted)] transition-smooth hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
        >
          <SettingsIcon className="h-4 w-4" />
          设置
        </button>
      </div>
    </div>
  );
}

function groupSessions(sessions: AgentSessionRecord[], projects: ProjectSummary[], selectedProject?: ProjectSummary) {
  const projectNameById = new Map(projects.map((project) => [project.id, project.name]));
  if (selectedProject) projectNameById.set(selectedProject.id, selectedProject.name);
  const groups = new Map<string, { id: string; label: string; sessions: AgentSessionRecord[] }>();
  for (const session of sessions) {
    const id = session.projectId ?? "unbound";
    const label = session.projectId ? projectNameById.get(session.projectId) ?? "当前项目" : "未绑定项目";
    if (!groups.has(id)) groups.set(id, { id, label, sessions: [] });
    groups.get(id)!.sessions.push(session);
  }
  return Array.from(groups.values());
}
