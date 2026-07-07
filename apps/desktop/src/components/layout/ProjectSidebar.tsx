import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { ArrowLeft, Menu, FolderSync, LayoutDashboard, Home, Image as ImageIcon, Video, Music, Box, Hammer, Settings2, GitBranch, Activity, Bot, Search, ChevronDown, Info, Megaphone } from "lucide-react";
import type { ProjectSummary, TaskRecord } from "../../api";
import { workbenchRoutes, type WorkbenchModule } from "../../app/routes";
import { AppContextMenu } from "../../commands";
import { cn } from "../../lib/utils";
import { settingsTabGroups, settingsTabs, type SettingsTab } from "../../features/settings/settingsTabs";
import { ProjectIcon } from "./ProjectIcon";

type Props = {
  projects: ProjectSummary[];
  selectedProjectId: string;
  activeModule: WorkbenchModule;
  activeSettingsTab: SettingsTab;
  tasks: TaskRecord[];
  collapsed: boolean;
  width: number;
  developerMode: boolean;
  announcementUnread?: boolean;
  gamePreviewInstanceActive?: boolean;
  gamePreviewInstanceMuted?: boolean;
  onToggleCollapsed: () => void;
  onClearProject: () => void;
  onSelectModule: (module: WorkbenchModule) => void;
  onSelectSettingsTab: (tab: SettingsTab) => void;
  onExitSettings: () => void;
  onScanProjects: () => void;
  onOpenAnnouncement: () => void;
};

const moduleIcons: Record<string, React.ElementType> = {
  "home": Home,
  "workspace": LayoutDashboard,
  "assets": LayoutDashboard,
  "studio-canvas": GitBranch,
  "studio-image": ImageIcon,
  "studio-video": Video,
  "studio-music": Music,
  "studio-3d": Box,
  "about": Info,
  "workflow": GitBranch,
  "build": Hammer,
  "runs": Activity,
  "agent": Bot,
  "settings": Settings2,
};

function normalizeSettingsSearchText(value: string) {
  return value
    .toLowerCase()
    .replace(/[\s_\-()[\]（）/\\:：,.，。"'“”]+/g, "");
}

export function ProjectSidebar({ projects, selectedProjectId, activeModule, activeSettingsTab, collapsed, width, developerMode, announcementUnread = false, gamePreviewInstanceActive = false, gamePreviewInstanceMuted = false, onToggleCollapsed, onClearProject, onSelectModule, onSelectSettingsTab, onExitSettings, onOpenAnnouncement }: Props) {
  const [settingsSearch, setSettingsSearch] = useState("");
  const [disabledPagesOpen, setDisabledPagesOpen] = useState(false);
  const [openSettingsGroups, setOpenSettingsGroups] = useState<Set<string>>(() => new Set(settingsTabGroups.map((group) => group.id)));
  
  const activeProject = projects.find(p => p.id === selectedProjectId);

  // 核心逻辑：是否处于“已打开项目”状态
  const isProjectOpened = !!activeProject;
  const isSettingsMode = activeModule === "settings";
  const disabledRoutes = workbenchRoutes.filter((route) => route.developerOnly);
  const visibleSettingsTabs = useMemo(() => {
    const query = normalizeSettingsSearchText(settingsSearch);
    if (!query) return settingsTabs;
    return settingsTabs.filter((tab) => {
      const searchableText = [
        tab.label,
        tab.id,
        ...tab.keywords,
      ].map(normalizeSettingsSearchText).join("");
      return searchableText.includes(query);
    });
  }, [settingsSearch]);
  const visibleSettingsGroups = useMemo(() => {
    const visibleIds = new Set(visibleSettingsTabs.map((tab) => tab.id));
    return settingsTabGroups
      .map((group) => ({
        group,
        tabs: group.tabs
          .flatMap((tabId) => {
            const tab = settingsTabs.find((entry) => entry.id === tabId);
            if (!tab || !visibleIds.has(tab.id)) return [];
            return [tab];
          }),
      }))
      .filter((entry) => entry.tabs.length > 0);
  }, [visibleSettingsTabs]);
  const toggleSettingsGroup = (groupId: string) => {
    setOpenSettingsGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  if (isSettingsMode) {
    return (
      <motion.aside
        initial={false}
        animate={{ width: width }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex h-full shrink-0 select-none flex-col overflow-hidden border-r border-border bg-surface-panel"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 overflow-hidden border-b border-border-soft bg-surface-app px-3">
          <button
            onClick={onExitSettings}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-none"
            title="返回工作台"
            type="button"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-bold text-text">设置</span>
          </div>
        </div>

        {!collapsed ? (
          <div className="border-b border-border-soft bg-surface-app px-3 py-2">
            <label className="flex h-8 items-center gap-2 rounded-lg border border-border bg-surface-panel px-3 text-text-muted focus-within:border-brand focus-within:text-text">
              <Search className="h-4 w-4 shrink-0" />
              <input
                value={settingsSearch}
                onChange={(event) => setSettingsSearch(event.currentTarget.value)}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none placeholder:text-text-subtle"
                placeholder="搜索设置"
              />
            </label>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <div className={cn("p-3", collapsed ? "px-2" : "px-3")}>
            <div className="space-y-3">
              {visibleSettingsGroups.map(({ group, tabs }) => {
                const GroupIcon = group.icon;
                const groupOpen = settingsSearch.trim() ? true : openSettingsGroups.has(group.id);
                const groupActive = group.tabs.includes(activeSettingsTab);
                return (
                  <div key={group.id} className="min-w-0">
                    <div
                      className={cn(
                        "flex w-full cursor-pointer select-none items-center rounded-lg outline-none transition-colors",
                        collapsed ? "h-[42px] justify-center p-0" : "justify-start text-left",
                        groupActive
                          ? "bg-surface-muted text-text"
                          : "text-text-subtle hover:bg-surface-muted hover:text-text",
                      )}
                    >
                      <button
                        type="button"
                        title={group.label}
                        className={cn(
                          "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg outline-none",
                          collapsed ? "h-[42px] justify-center p-0" : "px-2.5 py-2 text-left",
                        )}
                        onClick={() => onSelectSettingsTab(tabs[0]?.id ?? activeSettingsTab)}
                      >
                        <GroupIcon className="h-[18px] w-[18px] shrink-0" strokeWidth={groupActive ? 2.4 : 2} />
                        {!collapsed ? <span className="min-w-0 flex-1 truncate text-left text-[12px] font-bold uppercase tracking-wide">{group.label}</span> : null}
                      </button>
                      {!collapsed ? (
                        <button
                          type="button"
                          title={groupOpen ? "收起分类" : "展开分类"}
                          className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-subtle transition-colors hover:bg-surface-muted hover:text-text"
                          onClick={() => toggleSettingsGroup(group.id)}
                        >
                          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", groupOpen ? "rotate-180" : "")} />
                        </button>
                      ) : null}
                    </div>
                    {!collapsed && groupOpen ? (
                      <ul className="mt-1 space-y-1 border-l border-border-soft pl-2 ml-[17px]">
                        {tabs.map((tab) => {
                          const Icon = tab.icon;
                          const active = activeSettingsTab === tab.id;
                          return (
                            <li key={tab.id}>
                              <button
                                type="button"
                                title={tab.label}
                                className={cn(
                                  "flex w-full cursor-pointer select-none items-center rounded-lg outline-none transition-colors",
                                  "justify-start gap-2.5 px-2.5 py-2 text-left",
                                  active
                                    ? "bg-brand/10 font-semibold text-brand-strong shadow-[inset_3px_0_0_0_var(--brand)]"
                                    : "text-text-muted hover:bg-surface-muted hover:text-text",
                                )}
                                onClick={() => onSelectSettingsTab(tab.id)}
                              >
                                <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={active ? 2.5 : 2} />
                                <span className="min-w-0 flex-1 truncate text-[13px] text-left">{tab.label}</span>
                                {settingsSearch.trim() ? (
                                  <span className="ml-auto max-w-[92px] truncate text-[10px] font-normal text-text-subtle">
                                    {tab.keywords.find((keyword) =>
                                      normalizeSettingsSearchText(keyword).includes(normalizeSettingsSearchText(settingsSearch)),
                                    ) ?? "相关设置"}
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
              {!visibleSettingsGroups.length ? (
                <div className="px-3 py-2 text-[12px] text-text-subtle">没有找到相关设置项</div>
              ) : null}
            </div>
          </div>
        </div>
      </motion.aside>
    );
  }

  return (
    <motion.aside 
      initial={false}
      animate={{ width: collapsed ? 56 : width }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col bg-surface-panel shrink-0 overflow-hidden border-r border-border relative h-full select-none"
    >
      {/* 顶栏 (Header) */}
      <div className="flex h-[52px] shrink-0 items-center justify-between px-3 overflow-hidden bg-surface-app border-b border-border-soft">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button 
            onClick={onToggleCollapsed}
            className={cn("inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors cursor-pointer rounded-md text-xs h-8 w-8 shrink-0 p-0 hover:bg-surface-muted text-text focus-visible:outline-none", collapsed ? "mx-auto" : "")}
            title={collapsed ? "展开侧栏" : "收起侧栏"}
          >
            <Menu className="w-4 h-4" />
          </button>
          
          {!collapsed && (
            <div className="flex items-center gap-2 group min-w-0 flex-1">
              {isProjectOpened ? (
                // 状态 B: 已打开项目，显示带官方图标的项目名称
                <>
                  <ProjectIcon project={activeProject} className="h-5 w-5 rounded border border-border" />
                  <AppContextMenu context={{ objectType: "project", projectId: activeProject.id }}>
                    <span className="text-[14px] font-semibold text-text truncate">
                      {activeProject.name}
                    </span>
                  </AppContextMenu>
                  <button 
                    type="button" 
                    className="flex items-center opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 hover:bg-surface-muted rounded transition-opacity cursor-pointer text-text-muted hover:text-text shrink-0" 
                    title="退出当前项目"
                    onClick={() => {
                      onClearProject();
                      onSelectModule("home");
                    }}
                  >
                    <FolderSync className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                // 状态 A: 未打开项目，显示纯净的 Logo 文字
                <span className="text-[14px] font-bold text-text truncate px-1">
                  TapTap MCP
                </span>
              )}
            </div>
          )}
        </div>
        
        {/* 仅在打开项目且未折叠时，显示发布按钮 */}
        {!collapsed && isProjectOpened && (
          <div className="flex shrink-0 items-center gap-2 pl-1">
            <button className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-[12px] font-medium transition-colors cursor-pointer text-text-muted bg-surface-muted hover:bg-border-soft hover:text-text px-3 py-1 h-7 rounded-full">
              <svg width="10" height="10" viewBox="-0.5 0 12 11" xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 fill-current opacity-80">
                <path d="M11.0087 0.660044C10.9117 0.46611 10.6751 0.385584 10.4795 0.48255L0.171762 5.60192C-0.0221713 5.69889 -0.102698 5.93554 -0.00573077 6.13111C0.0156354 6.17383 0.0435778 6.21164 0.076446 6.24287C0.119166 6.28397 0.170112 6.31518 0.230935 6.3349L3.69863 7.42451L4.23111 6.76384L1.40109 5.87472L9.16477 2.01589L5.01174 7.04322C5.00206 7.05458 4.99327 7.06667 4.98544 7.07938L4.50555 7.67594V10.151C4.50555 10.3696 4.6814 10.5454 4.89998 10.5454C5.11855 10.5454 5.29441 10.3696 5.29441 10.151V7.92245L9.06615 9.10573C9.11052 9.11888 9.1549 9.12544 9.19926 9.12379C9.3899 9.12872 9.56246 8.99396 9.59862 8.80004L11.0432 0.909811C11.0481 0.883519 11.0498 0.855577 11.0498 0.829285C11.0481 0.7734 11.0366 0.71424 11.0087 0.660018L11.0087 0.660044ZM8.90178 8.22815L5.84988 7.27001L9.99796 2.24761L8.90177 8.22814L8.90178 8.22815Z"></path>
              </svg>
              <span>发布</span>
            </button>
          </div>
        )}
      </div>

      {/* 主区域列表 */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
         <div className={cn("p-3 pb-0", collapsed ? "px-2" : "px-3")}>
            <ul className="space-y-1">
              {workbenchRoutes.map((route) => {
                if (route.id === "settings") return null;
                if (route.developerOnly) return null;
                const isHomeOrSettings = route.id === "home" || route.id === "about";
                
                // 双状态逻辑核心：
                // 如果未打开项目，则完全不渲染那些与项目相关的模块，保持界面纯净
                if (!isProjectOpened && !isHomeOrSettings) {
                  return null;
                }

                const isActive = activeModule === route.id;
                const Icon = moduleIcons[route.id] || LayoutDashboard;
                const showPreviewDot = route.id === "agent" && gamePreviewInstanceActive;
                
                return (
                  <li key={route.id}>
                    <button 
                      type="button" 
                      title={showPreviewDot ? `${route.label}。活跃实例：运行中；静音：${gamePreviewInstanceMuted ? "是" : "否"}` : route.label} 
                      className={cn(
                        "relative flex w-full cursor-pointer select-none items-center rounded-lg transition-colors outline-none",
                        // 采用更舒展的内边距和字号，匹配官方 TapTap 侧边栏视觉
                        collapsed ? "justify-center h-[44px] p-0" : "justify-start py-[10px] px-3 gap-3 text-left",
                        isActive 
                          ? "bg-surface-muted text-text font-semibold" 
                          : "text-text-muted hover:bg-surface-muted hover:text-text"
                      )}
                      onClick={() => onSelectModule(route.id)}
                    >
                      <Icon className={cn("shrink-0", collapsed ? "w-[20px] h-[20px]" : "w-[20px] h-[20px]")} strokeWidth={isActive ? 2.5 : 2} />
                      {!collapsed && (
                        <>
                          <span className="min-w-0 flex-1 truncate text-left text-[14px]">{route.label}</span>
                          {showPreviewDot ? <PreviewInstanceDot muted={gamePreviewInstanceMuted} /> : null}
                          {route.developerOnly ? (
                            <span
                              className="shrink-0 rounded-full border border-border-soft bg-surface-app px-1.5 py-0.5 text-[9px] font-semibold text-text-subtle"
                              title={route.hiddenPageNote}
                            >
                              禁用
                            </span>
                          ) : null}
                        </>
                      )}
                      {collapsed && showPreviewDot ? <PreviewInstanceDot muted={gamePreviewInstanceMuted} collapsed /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
         </div>
      </div>

      <div className={cn("shrink-0 border-t border-border-soft p-3", collapsed ? "px-2" : "px-3")}>
        {developerMode && isProjectOpened && disabledRoutes.length ? (
          <div className={cn("mb-2", collapsed ? "flex flex-col items-center" : "")}>
            {collapsed ? (
              <button
                type="button"
                title="禁用页面"
                className={cn(
                  "flex h-[44px] w-full cursor-pointer select-none items-center justify-center rounded-lg text-text-muted outline-none transition-colors hover:bg-surface-muted hover:text-text",
                  disabledRoutes.some((route) => route.id === activeModule) ? "bg-surface-muted text-text" : "",
                )}
                onClick={() => setDisabledPagesOpen((value) => !value)}
              >
                <ChevronDown
                  className={cn("h-[18px] w-[18px] rotate-180 transition-transform", disabledPagesOpen ? "rotate-0" : "")}
                />
              </button>
            ) : (
              <button
                type="button"
                className="flex w-full cursor-pointer select-none items-center justify-start rounded-lg px-3 py-2 text-left text-[12px] font-semibold text-text-subtle outline-none transition-colors hover:bg-surface-muted hover:text-text"
                onClick={() => setDisabledPagesOpen((value) => !value)}
              >
                <span className="min-w-0 flex-1 truncate text-left">禁用页面</span>
                <ChevronDown
                  className={cn("h-4 w-4 shrink-0 rotate-180 transition-transform", disabledPagesOpen ? "rotate-0" : "")}
                />
              </button>
            )}

            <AnimatePresence initial={false}>
              {disabledPagesOpen ? (
                <motion.ul
                  initial={{ height: 0, opacity: 0, y: -4 }}
                  animate={{ height: "auto", opacity: 1, y: 0 }}
                  exit={{ height: 0, opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className={cn("mt-1 space-y-1 overflow-hidden", collapsed ? "w-full" : "")}
                >
                  {disabledRoutes.map((route) => {
                    const isActive = activeModule === route.id;
                    const Icon = moduleIcons[route.id] || LayoutDashboard;
                    return (
                      <li key={route.id}>
                        <button
                          type="button"
                          title={route.hiddenPageNote ? `${route.label}：${route.hiddenPageNote}` : route.label}
                          className={cn(
                            "flex w-full cursor-pointer select-none items-center rounded-lg text-text-muted outline-none transition-colors hover:bg-surface-muted hover:text-text",
                            collapsed ? "h-[40px] justify-center p-0" : "justify-start gap-3 px-3 py-2 text-left",
                            isActive ? "bg-surface-muted font-semibold text-text" : "",
                          )}
                          onClick={() => onSelectModule(route.id)}
                        >
                          <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2.5 : 2} />
                          {!collapsed ? (
                            <>
                              <span className="min-w-0 flex-1 truncate text-left text-[13px]">{route.label}</span>
                              <span
                                className="shrink-0 rounded-full border border-border-soft bg-surface-app px-1.5 py-0.5 text-[9px] font-semibold text-text-subtle"
                                title={route.hiddenPageNote}
                              >
                                禁用
                              </span>
                            </>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </motion.ul>
              ) : null}
            </AnimatePresence>
          </div>
        ) : null}

        {collapsed ? (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              title="公告"
              className="relative flex h-[44px] w-full cursor-pointer select-none items-center justify-center rounded-lg text-text-muted outline-none transition-colors hover:bg-surface-muted hover:text-text"
              onClick={onOpenAnnouncement}
            >
              <Megaphone className="h-[20px] w-[20px] shrink-0" />
              {announcementUnread ? (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
              ) : null}
            </button>
            <button
              type="button"
              title="设置"
              className="flex h-[44px] w-full cursor-pointer select-none items-center justify-center rounded-lg text-text-muted outline-none transition-colors hover:bg-surface-muted hover:text-text"
              onClick={() => onSelectModule("settings")}
            >
              <Settings2 className="h-[20px] w-[20px] shrink-0" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_44px] gap-1">
            <button
              type="button"
              title="设置"
              className="flex w-full cursor-pointer select-none items-center justify-start rounded-lg px-3 py-[10px] text-left text-text-muted outline-none transition-colors hover:bg-surface-muted hover:text-text"
              onClick={() => onSelectModule("settings")}
            >
              <Settings2 className="h-[20px] w-[20px] shrink-0" />
              <span className="ml-3 truncate text-[14px]">设置</span>
            </button>
            <button
              type="button"
              title="公告"
              className="relative flex h-[44px] cursor-pointer select-none items-center justify-center rounded-lg text-text-muted outline-none transition-colors hover:bg-surface-muted hover:text-text"
              onClick={onOpenAnnouncement}
            >
              <Megaphone className="h-[20px] w-[20px] shrink-0" />
              {announcementUnread ? (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
              ) : null}
            </button>
          </div>
        )}
      </div>
    </motion.aside>
  );
}

function PreviewInstanceDot({ muted, collapsed = false }: { muted: boolean; collapsed?: boolean }) {
  return (
    <span
      className={cn(
        "h-2 w-2 shrink-0 rounded-full border shadow-[0_0_8px_rgba(0,217,197,0.85)]",
        muted ? "border-amber-200 bg-amber-300" : "border-[#00ffeb] bg-[#00d9c5]",
        collapsed && "absolute right-2 top-2",
      )}
      aria-label={`活跃实例，静音${muted ? "开启" : "关闭"}`}
    />
  );
}
