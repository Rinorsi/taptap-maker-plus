import { Gamepad2, MonitorSmartphone, PanelTop, PictureInPicture, VolumeX } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import type { SettingsPreferences } from "../preferences";
import { SectionHeader } from "../settingsUi";

export function GameDevelopmentSettingsSection({
  prefs,
  setPref,
}: {
  prefs: SettingsPreferences;
  setPref: <K extends keyof SettingsPreferences>(key: K, value: SettingsPreferences[K]) => void;
}) {
  const keepsBackground = prefs.makerPreviewBackground === "keep";
  const muted = prefs.makerPreviewBackgroundAudio === "mute";
  const separate = prefs.makerPreviewWindowMode === "separate";
  const keepsSession = prefs.makerPreviewSession === "keep";

  return (
    <div id="settings-game-development" className="scroll-mt-12 flex flex-col gap-6">
      <SectionHeader title="游戏开发" icon={<Gamepad2 />} description="TapTap Maker 预览、登录态和后台实例策略。" />
      
      {/* Split-Pane Card */}
      <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] overflow-hidden rounded-[16px] border border-border bg-surface-panel shadow-sm">
        {/* Left Panel: Status Dashboard */}
        <div className="flex flex-col border-b md:border-b-0 md:border-r border-border-soft bg-surface-app/40 p-5 md:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#00d9c5]/10 text-[#00d9c5] shadow-sm">
              <Gamepad2 className="h-6 w-6" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="text-[14px] font-bold text-text truncate">Maker 实例状态</div>
              <div className="text-[11px] font-mono text-text-muted mt-0.5 truncate">
                 WebView Container
              </div>
              <div className="mt-2 flex">
                <div className="flex shrink-0 items-center rounded-md px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-green-500/10 text-green-500 border border-green-500/20">
                  <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.8)] animate-pulse" />
                  STANDBY
                </div>
              </div>
            </div>
          </div>
          
          <div className="mt-8 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-surface-app/80 p-3 shadow-sm border border-white/5">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-text-subtle mb-1">
                 <PanelTop className="h-3 w-3" /> 实例留存
              </div>
              <div className="truncate text-[12px] font-semibold text-text">{keepsBackground ? "后台保留" : "切走关闭"}</div>
            </div>
            <div className="rounded-lg bg-surface-app/80 p-3 shadow-sm border border-white/5">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-text-subtle mb-1">
                 <VolumeX className="h-3 w-3" /> 后台音频
              </div>
              <div className="truncate text-[12px] font-semibold text-text">{muted ? "后台静音" : "保持声音"}</div>
            </div>
            <div className="rounded-lg bg-surface-app/80 p-3 shadow-sm border border-white/5">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-text-subtle mb-1">
                 <PictureInPicture className="h-3 w-3" /> 窗口模式
              </div>
              <div className="truncate text-[12px] font-semibold text-text">{separate ? "独立窗口" : "嵌入工作台"}</div>
            </div>
            <div className="rounded-lg bg-surface-app/80 p-3 shadow-sm border border-white/5">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-text-subtle mb-1">
                 <MonitorSmartphone className="h-3 w-3" /> 登录会话
              </div>
              <div className="truncate text-[12px] font-semibold text-text">{keepsSession ? "保存登录" : "退出清空"}</div>
            </div>
          </div>
          
          <div className="mt-auto pt-6 flex-1">
            <div className="text-[11px] leading-relaxed text-text-muted">
              活跃实例提示已接入顶部和侧栏；鼠标悬停会显示运行中与静音状态。
            </div>
          </div>
        </div>
        
        {/* Right Panel: Settings Rows */}
        <div className="flex flex-col px-5 md:px-6 py-2">
          
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">切走游戏开发页</span>
            </div>
            <div className="shrink-0">
              <div className="flex max-w-full bg-surface-app/50 p-1 rounded-lg border border-border-soft shadow-inner">
                <button 
                  onClick={() => setPref("makerPreviewBackground", "hide")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${!keepsBackground ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  切走即关闭
                </button>
                <button 
                  onClick={() => setPref("makerPreviewBackground", "keep")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${keepsBackground ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  后台保留
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">后台声音</span>
            </div>
            <div className="shrink-0">
              <div className="flex max-w-full bg-surface-app/50 p-1 rounded-lg border border-border-soft shadow-inner">
                <button 
                  onClick={() => setPref("makerPreviewBackgroundAudio", "mute")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${muted ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  后台静音
                </button>
                <button 
                  onClick={() => setPref("makerPreviewBackgroundAudio", "keep")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${!muted ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  保持声音
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">窗口模式</span>
            </div>
            <div className="shrink-0">
              <div className="flex max-w-full bg-surface-app/50 p-1 rounded-lg border border-border-soft shadow-inner">
                <button 
                  onClick={() => setPref("makerPreviewWindowMode", "embedded")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${!separate ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  嵌入工作台
                </button>
                <button 
                  onClick={() => setPref("makerPreviewWindowMode", "separate")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${separate ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  独立窗口
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">登录态保存</span>
            </div>
            <div className="shrink-0">
              <div className="flex max-w-full bg-surface-app/50 p-1 rounded-lg border border-border-soft shadow-inner">
                <button 
                  onClick={() => setPref("makerPreviewSession", "keep")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${keepsSession ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  保存登录态
                </button>
                <button 
                  onClick={() => setPref("makerPreviewSession", "clear-on-exit")}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none ${!keepsSession ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  退出时清空
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">清空登录态</span>
            </div>
            <div className="shrink-0">
              <Button variant="outline" size="sm" disabled className="h-8 text-[11px]">
                待接入
              </Button>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
