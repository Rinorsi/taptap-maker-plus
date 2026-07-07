import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const MIN_PANEL_WIDTH = 200;
const MAX_PANEL_WIDTH = 600;
const COLLAPSE_THRESHOLD = 120;

const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 450;
const SIDEBAR_COLLAPSE_THRESHOLD = 100;

const MIN_PREVIEW_WIDTH = 300;
const MAX_PREVIEW_WIDTH = 1200;

export function TokenicodeAppShell({
  sidebar,
  main,
  secondary,
  sidebarOpen,
  secondaryOpen,
  onSidebarOpenChange,
  onSecondaryOpenChange,
}: {
  sidebar: ReactNode;
  main: ReactNode;
  secondary?: ReactNode;
  sidebarOpen: boolean;
  secondaryOpen: boolean;
  onSidebarOpenChange: (open: boolean) => void;
  onSecondaryOpenChange: (open: boolean) => void;
}) {
  const [sidebarWidth, setSidebarWidth] = useState(() => readNumber("tokenicode.sidebarWidth", 260));
  const [secondaryWidth, setSecondaryWidth] = useState(() => readNumber("tokenicode.secondaryPanelWidth", 420));
  const sidebarWidthRef = useRef(sidebarWidth);
  const secondaryWidthRef = useRef(secondaryWidth);
  sidebarWidthRef.current = sidebarWidth;
  secondaryWidthRef.current = secondaryWidth;

  useEffect(() => localStorage.setItem("tokenicode.sidebarWidth", String(sidebarWidth)), [sidebarWidth]);
  useEffect(() => localStorage.setItem("tokenicode.secondaryPanelWidth", String(secondaryWidth)), [secondaryWidth]);

  const beginSidebarResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidthRef.current;
    bindPointerResize((moveEvent) => {
      const nextWidth = startWidth + (moveEvent.clientX - startX);
      if (nextWidth < SIDEBAR_COLLAPSE_THRESHOLD) {
        onSidebarOpenChange(false);
        return;
      }
      onSidebarOpenChange(true);
      setSidebarWidth(Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, nextWidth)));
    });
  }, [onSidebarOpenChange]);

  const beginSecondaryResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = secondaryWidthRef.current;
    bindPointerResize((moveEvent) => {
      const nextWidth = startWidth + (startX - moveEvent.clientX);
      if (nextWidth < COLLAPSE_THRESHOLD) {
        onSecondaryOpenChange(false);
        return;
      }
      onSecondaryOpenChange(true);
      setSecondaryWidth(Math.max(MIN_PREVIEW_WIDTH, Math.min(MAX_PREVIEW_WIDTH, nextWidth)));
    });
  }, [onSecondaryOpenChange]);

  return (
    <div className="tokenicode-root gradient-bg flex h-full w-full overflow-hidden text-[var(--color-text-primary)]" data-tokenicode-root="upstream">
      <div data-tauri-drag-region className="fixed left-0 right-0 top-0 z-50 h-[28px]" />

      <div className="shrink-0 overflow-hidden transition-all duration-300 ease-out" style={{ width: sidebarOpen ? sidebarWidth : 0 }}>
        <aside className="h-full overflow-hidden bg-[var(--color-bg-sidebar)]" style={{ width: sidebarWidth }}>
          {sidebar}
        </aside>
      </div>

      {sidebarOpen ? (
        <ResizeHandle label="调整 TOKENICODE 会话侧栏宽度" onPointerDown={beginSidebarResize} />
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--color-bg-chat)]">
        {main}
      </main>

      {secondary && secondaryOpen ? (
        <ResizeHandle label="调整 TOKENICODE 右侧面板宽度" onPointerDown={beginSecondaryResize} />
      ) : null}

      {secondary ? (
        <div className="shrink-0 overflow-hidden transition-all duration-300 ease-out" style={{ width: secondaryOpen ? secondaryWidth : 0 }}>
          <aside className="h-full overflow-hidden bg-[var(--color-bg-primary)]" style={{ width: secondaryWidth }}>
            {secondary}
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function ResizeHandle({ label, onPointerDown }: { label: string; onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void }) {
  return (
    <div
      role="separator"
      aria-label={label}
      className="relative z-20 h-full w-px shrink-0 cursor-col-resize bg-[var(--color-border-subtle)] transition-colors hover:bg-[var(--color-accent)]/40"
      onPointerDown={onPointerDown}
    >
      <div className="absolute inset-y-0 -left-1 -right-1" />
    </div>
  );
}

function bindPointerResize(onMove: (event: PointerEvent) => void) {
  const onUp = () => {
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
}

function readNumber(key: string, fallback: number) {
  const raw = localStorage.getItem(key);
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) ? value : fallback;
}
