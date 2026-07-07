import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const MIN_SIDEBAR_WIDTH = 220;
const MAX_SIDEBAR_WIDTH = 420;
const SIDEBAR_COLLAPSE_THRESHOLD = 120;
const MIN_SECONDARY_WIDTH = 360;
const MAX_SECONDARY_WIDTH = 980;
const SECONDARY_COLLAPSE_THRESHOLD = 180;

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
  const [sidebarWidth, setSidebarWidth] = useState(() => readNumber("taptap.agent.tokenicode.sidebarWidth", 280));
  const [secondaryWidth, setSecondaryWidth] = useState(() => readNumber("taptap.agent.tokenicode.secondaryWidth", 560));
  const sidebarWidthRef = useRef(sidebarWidth);
  const secondaryWidthRef = useRef(secondaryWidth);
  sidebarWidthRef.current = sidebarWidth;
  secondaryWidthRef.current = secondaryWidth;

  useEffect(() => {
    localStorage.setItem("taptap.agent.tokenicode.sidebarWidth", String(sidebarWidth));
  }, [sidebarWidth]);

  useEffect(() => {
    localStorage.setItem("taptap.agent.tokenicode.secondaryWidth", String(secondaryWidth));
  }, [secondaryWidth]);

  const beginSidebarResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidthRef.current;
    const onMove = (moveEvent: PointerEvent) => {
      const nextWidth = startWidth + (moveEvent.clientX - startX);
      if (nextWidth < SIDEBAR_COLLAPSE_THRESHOLD) {
        onSidebarOpenChange(false);
        return;
      }
      onSidebarOpenChange(true);
      setSidebarWidth(Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, nextWidth)));
    };
    bindPointerResize(onMove);
  }, [onSidebarOpenChange]);

  const beginSecondaryResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = secondaryWidthRef.current;
    const onMove = (moveEvent: PointerEvent) => {
      const nextWidth = startWidth + (startX - moveEvent.clientX);
      if (nextWidth < SECONDARY_COLLAPSE_THRESHOLD) {
        onSecondaryOpenChange(false);
        return;
      }
      onSecondaryOpenChange(true);
      setSecondaryWidth(Math.max(MIN_SECONDARY_WIDTH, Math.min(MAX_SECONDARY_WIDTH, nextWidth)));
    };
    bindPointerResize(onMove);
  }, [onSecondaryOpenChange]);

  return (
    <div className="tokenicode-root gradient-bg flex h-full w-full overflow-hidden text-[var(--color-text-primary)]">
      <div data-tauri-drag-region className="fixed left-0 right-0 top-0 z-50 h-[28px]" />

      <div className="shrink-0 overflow-hidden transition-all duration-300 ease-out" style={{ width: sidebarOpen ? sidebarWidth : 0 }}>
        <div className="h-full overflow-hidden bg-[var(--color-bg-sidebar)]" style={{ width: sidebarWidth }}>
          {sidebar}
        </div>
      </div>

      {sidebarOpen ? (
        <div
          role="separator"
          aria-label="调整 TOKENICODE 会话侧栏宽度"
          className="relative z-20 h-full w-px shrink-0 cursor-col-resize bg-[var(--color-border-subtle)] transition-colors hover:bg-[var(--color-accent)]/40"
          onPointerDown={beginSidebarResize}
        >
          <div className="absolute inset-y-0 -left-1 -right-1" />
        </div>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--color-bg-chat)]">
        {main}
      </main>

      {secondary && secondaryOpen ? (
        <div
          role="separator"
          aria-label="调整 TOKENICODE 右侧游戏预览宽度"
          className="relative z-20 h-full w-px shrink-0 cursor-col-resize bg-[var(--color-border-subtle)] transition-colors hover:bg-[var(--color-accent)]/40"
          onPointerDown={beginSecondaryResize}
        >
          <div className="absolute inset-y-0 -left-1 -right-1" />
        </div>
      ) : null}

      {secondary ? (
        <div className="shrink-0 overflow-hidden transition-all duration-300 ease-out" style={{ width: secondaryOpen ? secondaryWidth : 0 }}>
          <aside className="h-full overflow-hidden bg-[var(--color-bg-sidebar)]" style={{ width: secondaryWidth }}>
            {secondary}
          </aside>
        </div>
      ) : null}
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
