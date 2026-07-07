import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { SessionListItem } from '../../lib/tauri-bridge';
import { useT } from '../../lib/i18n';

/** A group option offered in the "add to group" section. */
export interface GroupOption {
  id: string;
  label: string;
}

interface SessionContextMenuProps {
  x: number;
  y: number;
  session: SessionListItem;
  onRename: (session: SessionListItem) => void;
  onRevealInFinder: (session: SessionListItem) => void;
  onExport: (session: SessionListItem) => void;
  onDelete: (session: SessionListItem) => void;
  onPin?: (session: SessionListItem) => void;
  isPinned?: boolean;
  // --- Session grouping ---
  /** Create a new group in this session's workspace and drop it in. */
  onCreateGroupWithSession?: (session: SessionListItem) => void;
  /** Groups in this session's workspace it can be moved into (excludes current). */
  availableGroups?: GroupOption[];
  onAddToGroup?: (session: SessionListItem, groupId: string) => void;
  /** Non-null when the session is currently in a group → enables "remove". */
  currentGroupId?: string | null;
  onRemoveFromGroup?: (session: SessionListItem) => void;
  onClose: () => void;
}

const itemCls =
  'w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-text-primary ' +
  'hover:bg-bg-secondary transition-smooth';


function suppressTokenicodeContextMenuEvent(event: ReactMouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function stopTokenicodeMenuPointerEvent(event: ReactMouseEvent<HTMLElement>) {
  event.stopPropagation();
  if (event.button !== 0) event.preventDefault();
}

function runTokenicodeMenuAction(
  event: ReactMouseEvent<HTMLButtonElement>,
  action: () => void,
) {
  event.preventDefault();
  event.stopPropagation();
  if (event.button !== 0) return;
  action();
}

export function SessionContextMenu({
  x,
  y,
  session,
  onRename,
  onRevealInFinder,
  onExport,
  onDelete,
  onPin,
  isPinned,
  onCreateGroupWithSession,
  availableGroups,
  onAddToGroup,
  currentGroupId,
  onRemoveFromGroup,
  onClose,
}: SessionContextMenuProps) {
  const t = useT();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const showGrouping =
    !!onCreateGroupWithSession || !!onRemoveFromGroup || (availableGroups?.length ?? 0) > 0;

  return createPortal(
    <div
      ref={menuRef}
      data-local-context-menu
      data-no-app-context-menu
      role="menu"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={stopTokenicodeMenuPointerEvent}
      onContextMenu={suppressTokenicodeContextMenuEvent}
      className="fixed z-[9999] min-w-[180px] py-1.5 rounded-xl
        bg-bg-card border border-border-subtle shadow-xl animate-fade-in
        max-h-[70vh] overflow-y-auto"
      style={{ left: x, top: y }}
    >
      <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onRename(session); })} className={itemCls}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M11.5 1.5l3 3L5 14H2v-3L11.5 1.5z" />
        </svg>
        {t('conv.rename')}
      </button>

      {onPin && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onPin(session); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9.5 2L14 6.5L8.5 12L6 14L4.5 11.5L2 9.5L4 7.5L9.5 2z" />
            <path d="M4.5 11.5L1.5 14.5" />
          </svg>
          {isPinned ? t('conv.unpin') : t('conv.pin')}
        </button>
      )}

      {/* --- Session grouping --- */}
      {showGrouping && <div className="my-1 border-t border-border-subtle" />}

      {onCreateGroupWithSession && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onCreateGroupWithSession(session); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="2.5" width="11" height="11" rx="3" />
            <path d="M8 5.5v5M5.5 8h5" />
          </svg>
          创建任务组
        </button>
      )}

      {availableGroups && availableGroups.length > 0 && onAddToGroup && (
        <>
          <div className="px-3 pt-1.5 pb-0.5 text-[10px] text-text-tertiary select-none">
            加入任务组
          </div>
          {availableGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onAddToGroup(session, g.id); })}
              className={itemCls}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                className="text-accent/70">
                <rect x="3" y="3" width="10" height="10" rx="2.5" />
              </svg>
              <span className="truncate">{g.label}</span>
            </button>
          ))}
        </>
      )}

      {currentGroupId && onRemoveFromGroup && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onRemoveFromGroup(session); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8h10" />
          </svg>
          移出任务组
        </button>
      )}

      {(session.path || true) && <div className="my-1 border-t border-border-subtle" />}

      {session.path && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onRevealInFinder(session); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M2 4h4l2 2h6v7H2V4z" />
          </svg>
          {t('conv.revealInFinder')}
        </button>
      )}

      {session.path && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onExport(session); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4 14h8M8 2v9M5 8l3 3 3-3" />
          </svg>
          {t('conv.export')}
        </button>
      )}

      <div className="my-1 border-t border-border-subtle" />

      <button
        type="button"
        onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onDelete(session); })}
        className="w-full flex items-center gap-2.5 px-3 py-1.5
          text-xs text-red-500 hover:bg-red-500/10 transition-smooth"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 4h12M5.333 4V2.667a1.333 1.333 0 011.334-1.334h2.666a1.333 1.333 0 011.334 1.334V4m2 0v9.333a1.333 1.333 0 01-1.334 1.334H4.667a1.333 1.333 0 01-1.334-1.334V4h9.334z" />
        </svg>
        {t('conv.delete')}
      </button>
    </div>,
    document.body,
  );
}

/** Project-level (workspace) context menu */
interface ProjectContextMenuProps {
  x: number;
  y: number;
  project: string;
  onNewSession: (project: string) => void;
  onCreateGroup?: (project: string) => void;
  onDeleteAll: (project: string) => void;
  onSelectMode?: (project: string) => void;
  onClose: () => void;
}

export function ProjectContextMenu({
  x,
  y,
  project,
  onNewSession,
  onCreateGroup,
  onDeleteAll,
  onSelectMode,
  onClose,
}: ProjectContextMenuProps) {
  const t = useT();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menuRef}
      data-local-context-menu
      data-no-app-context-menu
      role="menu"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={stopTokenicodeMenuPointerEvent}
      onContextMenu={suppressTokenicodeContextMenuEvent}
      className="fixed z-[9999] min-w-[170px] py-1.5 rounded-xl
        bg-bg-card border border-border-subtle shadow-xl animate-fade-in"
      style={{ left: x, top: y }}
    >
      <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onNewSession(project); })} className={itemCls}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M8 3v10M3 8h10" />
        </svg>
        {t('conv.newChat')}
      </button>

      {onCreateGroup && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onCreateGroup(project); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="2.5" width="11" height="11" rx="3" />
            <path d="M8 5.5v5M5.5 8h5" />
          </svg>
          创建任务组
        </button>
      )}

      {onSelectMode && (
        <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onSelectMode(project); })} className={itemCls}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="2" width="5" height="5" rx="1" />
            <rect x="9" y="2" width="5" height="5" rx="1" />
            <rect x="2" y="9" width="5" height="5" rx="1" />
            <rect x="9" y="9" width="5" height="5" rx="1" />
          </svg>
          {t('conv.selectMode')}
        </button>
      )}

      <div className="my-1 border-t border-border-subtle" />

      <button
        type="button"
        onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onDeleteAll(project); })}
        className="w-full flex items-center gap-2.5 px-3 py-1.5
          text-xs text-red-500 hover:bg-red-500/10 transition-smooth"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 4h12M5.333 4V2.667a1.333 1.333 0 011.334-1.334h2.666a1.333 1.333 0 011.334 1.334V4m2 0v9.333a1.333 1.333 0 01-1.334 1.334H4.667a1.333 1.333 0 01-1.334-1.334V4h9.334z" />
        </svg>
        {t('conv.deleteAll')}
      </button>
    </div>,
    document.body,
  );
}

/** Group-level context menu (rename / delete a task group) */
interface GroupContextMenuProps {
  x: number;
  y: number;
  groupId: string;
  onRename: (groupId: string) => void;
  onDelete: (groupId: string) => void;
  onClose: () => void;
}

export function GroupContextMenu({
  x,
  y,
  groupId,
  onRename,
  onDelete,
  onClose,
}: GroupContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menuRef}
      data-local-context-menu
      data-no-app-context-menu
      role="menu"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={stopTokenicodeMenuPointerEvent}
      onContextMenu={suppressTokenicodeContextMenuEvent}
      className="fixed z-[9999] min-w-[150px] py-1.5 rounded-xl
        bg-bg-card border border-border-subtle shadow-xl animate-fade-in"
      style={{ left: x, top: y }}
    >
      <button type="button" onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onRename(groupId); })} className={itemCls}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M11.5 1.5l3 3L5 14H2v-3L11.5 1.5z" />
        </svg>
        重命名任务组
      </button>

      <div className="my-1 border-t border-border-subtle" />

      <button
        type="button"
        onClick={(event) => runTokenicodeMenuAction(event, () => { onClose(); onDelete(groupId); })}
        className="w-full flex items-center gap-2.5 px-3 py-1.5
          text-xs text-red-500 hover:bg-red-500/10 transition-smooth"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 4h12M5.333 4V2.667a1.333 1.333 0 011.334-1.334h2.666a1.333 1.333 0 011.334 1.334V4m2 0v9.333a1.333 1.333 0 01-1.334 1.334H4.667a1.333 1.333 0 01-1.334-1.334V4h9.334z" />
        </svg>
        删除任务组
      </button>
    </div>,
    document.body,
  );
}
