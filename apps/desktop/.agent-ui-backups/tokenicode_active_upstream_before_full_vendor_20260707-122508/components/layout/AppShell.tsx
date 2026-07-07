import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

export interface AppShellProps {
  sidebar: ReactNode;
  main: ReactNode;
  secondary?: ReactNode;
  sidebarOpen?: boolean;
  secondaryOpen?: boolean;
  onSidebarOpenChange?: (open: boolean) => void;
  onSecondaryOpenChange?: (open: boolean) => void;
}

const MIN_PANEL_WIDTH = 200;
const MAX_PANEL_WIDTH = 600;
const COLLAPSE_THRESHOLD = 120;

/* Sidebar width constants */
const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 450;
const SIDEBAR_COLLAPSE_THRESHOLD = 100;

/* Preview panel width constants */
const MIN_PREVIEW_WIDTH = 300;
const MAX_PREVIEW_WIDTH = 1200;

export function AppShell({
  sidebar,
  main,
  secondary,
  sidebarOpen: controlledSidebarOpen,
  secondaryOpen: controlledSecondaryOpen,
  onSidebarOpenChange,
  onSecondaryOpenChange,
}: AppShellProps) {
  const [internalSidebarOpen, setInternalSidebarOpen] = useState(true);
  const [internalSecondaryOpen, setInternalSecondaryOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(() => readNumber("tokenicode.sidebarWidth", 260));
  const [secondaryPanelWidth, setSecondaryPanelWidth] = useState(() => readNumber("tokenicode.secondaryPanelWidth", 420));
  const sidebarOpen = controlledSidebarOpen ?? internalSidebarOpen;
  const secondaryPanelOpen = controlledSecondaryOpen ?? internalSecondaryOpen;
  const setSidebarOpen = useCallback((open: boolean) => {
    if (controlledSidebarOpen === undefined) setInternalSidebarOpen(open);
    onSidebarOpenChange?.(open);
  }, [controlledSidebarOpen, onSidebarOpenChange]);
  const setSecondaryOpen = useCallback((open: boolean) => {
    if (controlledSecondaryOpen === undefined) setInternalSecondaryOpen(open);
    onSecondaryOpenChange?.(open);
  }, [controlledSecondaryOpen, onSecondaryOpenChange]);

  useEffect(() => localStorage.setItem("tokenicode.sidebarWidth", String(sidebarWidth)), [sidebarWidth]);
  useEffect(() => localStorage.setItem("tokenicode.secondaryPanelWidth", String(secondaryPanelWidth)), [secondaryPanelWidth]);

  // --- Right-side panel dragging (secondary + preview) ---
  const isRightDragging = useRef(false);
  const rightStartX = useRef(0);
  const rightStartWidth = useRef(0);
  const secondaryPanelWidthRef = useRef(secondaryPanelWidth);
  secondaryPanelWidthRef.current = secondaryPanelWidth;

  const handleRightMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isRightDragging.current = true;
    rightStartX.current = e.clientX;
    rightStartWidth.current = secondaryPanelWidthRef.current;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isRightDragging.current) return;
      const delta = rightStartX.current - e.clientX;
      const newWidth = rightStartWidth.current + delta;

      if (newWidth < COLLAPSE_THRESHOLD) {
        isRightDragging.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        setSecondaryOpen(false);
        return;
      }
      setSecondaryPanelWidth(
        Math.max(MIN_PREVIEW_WIDTH, Math.min(MAX_PREVIEW_WIDTH, newWidth)),
      );
      setSecondaryOpen(true);
    };

    const handleMouseUp = () => {
      if (!isRightDragging.current) return;
      isRightDragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      if (isRightDragging.current) {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
  }, [setSecondaryOpen]);

  // --- Sidebar dragging ---
  const isSidebarDragging = useRef(false);
  const sidebarStartX = useRef(0);
  const sidebarStartW = useRef(0);

  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;

  const handleSidebarMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isSidebarDragging.current = true;
    sidebarStartX.current = e.clientX;
    sidebarStartW.current = sidebarWidthRef.current;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!isSidebarDragging.current) return;
      // Dragging right increases sidebar width
      const delta = e.clientX - sidebarStartX.current;
      const newW = sidebarStartW.current + delta;
      if (newW < SIDEBAR_COLLAPSE_THRESHOLD) {
        isSidebarDragging.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        setSidebarOpen(false);
        return;
      }
      setSidebarWidth(
        Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, newW)),
      );
      setSidebarOpen(true);
    };
    const handleUp = () => {
      if (!isSidebarDragging.current) return;
      isSidebarDragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
      if (isSidebarDragging.current) {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
  }, [setSidebarOpen]);

  return (
    <div className="flex h-full w-full overflow-hidden gradient-bg tokenicode-root" data-tokenicode-upstream="AppShell">
      {/* Drag region — data-tauri-drag-region handles both drag and double-click-to-maximize natively */}
      <div
        data-tauri-drag-region
        className="fixed top-0 left-0 right-0 h-[28px] z-50"
      />

      {/* Sidebar — animates to w-0 when hidden */}
      <div
        className="flex-shrink-0 transition-all duration-300 ease-out overflow-hidden"
        style={{ width: sidebarOpen ? `${sidebarWidth}px` : "0px" }}
      >
        <div
          className="h-full overflow-hidden bg-bg-sidebar"
          style={{ width: `${sidebarWidth}px` }}
        >
          {sidebar}
        </div>
      </div>
      {/* Sidebar resize handle — outside overflow-hidden so hit area isn't clipped */}
      {sidebarOpen && (
        <div
          onMouseDown={handleSidebarMouseDown}
          className="w-px h-full flex-shrink-0 relative cursor-col-resize z-20
            bg-border-subtle hover:bg-accent/40 transition-colors group"
        >
          {/* 拖拽热区：向两侧各扩 4px，绝对定位不占布局宽度 → 侧栏紧贴聊天区，只留 1px 分隔线 */}
          <div className="absolute inset-y-0 -left-1 -right-1 cursor-col-resize" />
        </div>
      )}

      {/* Main Panel — full-height, separated by vertical border lines */}
      <div className="flex-1 min-w-0 flex flex-col bg-bg-chat overflow-hidden">
        {main}
      </div>

      {/* Secondary Panel resize handle — w-px 分隔线本体 + 悬浮热区 */}
      {secondary && secondaryPanelOpen && (
        <div
          onMouseDown={handleRightMouseDown}
          className="w-px h-full flex-shrink-0 relative cursor-col-resize z-10
            bg-border-subtle hover:bg-accent/40 transition-colors group"
        >
          {/* 拖拽热区：向两侧各扩 4px，绝对定位不占布局宽度 */}
          <div className="absolute inset-y-0 -left-1 -right-1 cursor-col-resize" />
        </div>
      )}
      {/* Secondary Panel — animates to w-0 when hidden */}
      {secondary && (
        <div
          className="flex-shrink-0 transition-all duration-300 ease-out overflow-hidden"
          style={{ width: secondaryPanelOpen ? `${secondaryPanelWidth}px` : "0px" }}
        >
          <div
            className="h-full overflow-y-auto overflow-x-hidden bg-bg-sidebar"
            style={{ width: `${secondaryPanelWidth}px` }}
          >
            {secondary}
          </div>
        </div>
      )}
    </div>
  );
}

function readNumber(key: string, fallback: number) {
  const raw = localStorage.getItem(key);
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) ? value : fallback;
}


