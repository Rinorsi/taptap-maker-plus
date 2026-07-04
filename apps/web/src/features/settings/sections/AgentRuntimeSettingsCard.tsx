import { useEffect, useMemo, useState } from "react";
import { Bot, ListChecks, RefreshCw, TerminalSquare } from "lucide-react";
import type { ProjectSummary } from "../../../api";
import { Button } from "../../../components/ui/Button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/Select";
import {
  checkAgentRuntime,
  getAgentRuntimeSettings,
  listAgentRuntimeModels,
  saveAgentRuntimeSettings,
  setupAgentCodexRuntime,
  testAgentRuntimeFirstByte,
  type AgentFirstByteTestResult,
  type AgentModelListResult,
  type AgentRuntimeApiProtocol,
  type AgentRuntimeSettings,
  type AgentRuntimeStatus
} from "../../agent/api";
import type { AgentRuntimeProvider } from "../../agent/contracts";
import { SectionHeader } from "../settingsUi";

type AgentApiPreset = {
  id: string;
  label: string;
  description: string;
  provider: AgentRuntimeProvider;
  baseUrl: string;
  apiProtocol: AgentRuntimeApiProtocol;
};

const API_PRESETS: AgentApiPreset[] = [
  {
    id: "openai-responses",
    label: "OpenAI Responses",
    description: "原生 Responses API，路径预览为 /v1/responses。",
    provider: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    apiProtocol: "responses"
  },
  {
    id: "anthropic-messages",
    label: "Anthropic Claude",
    description: "Anthropic Messages API，路径预览为 /v1/messages，模型列表来自 /v1/models。",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    apiProtocol: "chat-completions"
  },
  {
    id: "deepseek-chat",
    label: "DeepSeek Chat",
    description: "Chat Completions 兼容端点，路径预览为 /v1/chat/completions。",
    provider: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    apiProtocol: "chat-completions"
  },
  {
    id: "dashscope-chat",
    label: "Qwen / DashScope",
    description: "阿里云百炼 OpenAI-compatible endpoint。",
    provider: "openai-compatible",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiProtocol: "chat-completions"
  },
  {
    id: "openrouter-chat",
    label: "OpenRouter",
    description: "OpenRouter OpenAI-compatible endpoint。",
    provider: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    apiProtocol: "chat-completions"
  },
  {
    id: "siliconflow-chat",
    label: "SiliconFlow",
    description: "硅基流动 OpenAI-compatible endpoint。",
    provider: "openai-compatible",
    baseUrl: "https://api.siliconflow.cn/v1",
    apiProtocol: "chat-completions"
  },
  {
    id: "local-chat",
    label: "本地 OpenAI-compatible",
    description: "LM Studio / Ollama / 自部署网关。",
    provider: "openai-compatible",
    baseUrl: "http://127.0.0.1:1234/v1",
    apiProtocol: "chat-completions"
  }
];

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "").replace(/\/responses$/, "");
}

export function AgentRuntimeSettingsCard({ project }: { project?: ProjectSummary }) {
  const [runtimeSettings, setRuntimeSettings] = useState<AgentRuntimeSettings>();
  const [runtimeStatus, setRuntimeStatus] = useState<AgentRuntimeStatus>();
  const [baseUrl, setBaseUrl] = useState("");
  const [modelId, setModelId] = useState("");
  const [apiProtocol, setApiProtocol] = useState<AgentRuntimeApiProtocol>("responses");
  const [provider, setProvider] = useState<AgentRuntimeProvider>("openai-compatible");
  const [apiKey, setApiKey] = useState("");
  const [runtimeNotice, setRuntimeNotice] = useState("");
  const [runtimeBusy, setRuntimeBusy] = useState(false);
  const [modelList, setModelList] = useState<AgentModelListResult>();
  const [firstByte, setFirstByte] = useState<AgentFirstByteTestResult>();

  useEffect(() => {
    void refreshAgentRuntime();
  }, [project?.id]);

  const selectedPresetId = useMemo(() => {
    const normalized = normalizeBaseUrl(baseUrl);
    return API_PRESETS.find((preset) => preset.provider === provider && normalizeBaseUrl(preset.baseUrl) === normalized && preset.apiProtocol === apiProtocol)?.id ?? "custom";
  }, [apiProtocol, baseUrl, provider]);

  const activePresetLabel = useMemo(() => {
    if (selectedPresetId === "custom") return "自定义 API 连接";
    return API_PRESETS.find(p => p.id === selectedPresetId)?.label || "未配置";
  }, [selectedPresetId]);

  async function refreshAgentRuntime() {
    setRuntimeBusy(true);
    setRuntimeNotice("");
    try {
      const [settings, status] = await Promise.all([
        getAgentRuntimeSettings(),
        checkAgentRuntime(project?.id)
      ]);
      setRuntimeSettings(settings);
      setRuntimeStatus(status);
      setBaseUrl(settings.baseUrl);
      setModelId(settings.modelId);
      setApiProtocol(settings.apiProtocol);
      setProvider(settings.provider);
    } catch (error) {
      setRuntimeNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRuntimeBusy(false);
    }
  }

  async function saveRuntime() {
    setRuntimeBusy(true);
    setRuntimeNotice("");
    try {
      const result = await saveAgentRuntimeSettings({
        provider,
        apiProtocol,
        baseUrl,
        modelId,
        apiKey: apiKey.trim() || undefined
      });
      setApiKey("");
      setRuntimeSettings(result.settings);
      setRuntimeStatus(result.status);
      setRuntimeNotice("保存成功");
      return result;
    } catch (error) {
      setRuntimeNotice(error instanceof Error ? error.message : String(error));
      throw error;
    } finally {
      setRuntimeBusy(false);
      setTimeout(() => setRuntimeNotice(""), 3000);
    }
  }

  async function fetchModels() {
    setRuntimeBusy(true);
    setRuntimeNotice("");
    try {
      await saveAgentRuntimeSettings({
        provider,
        apiProtocol,
        baseUrl,
        modelId,
        apiKey: apiKey.trim() || undefined
      });
      const result = await listAgentRuntimeModels();
      setModelList(result);
      if (!result.ok) {
        setRuntimeNotice(`获取失败: ${result.error ?? "未知错误"}`);
      }
    } catch (error) {
      setRuntimeNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRuntimeBusy(false);
    }
  }

  async function testFirstByte() {
    setRuntimeBusy(true);
    setRuntimeNotice("");
    try {
      await saveAgentRuntimeSettings({
        provider,
        apiProtocol,
        baseUrl,
        modelId,
        apiKey: apiKey.trim() || undefined
      });
      const result = await testAgentRuntimeFirstByte();
      setFirstByte(result);
    } catch (error) {
      setRuntimeNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRuntimeBusy(false);
    }
  }

  async function checkBundledCodexRuntime() {
    setRuntimeBusy(true);
    setRuntimeNotice("正在检测内置执行引擎...");
    try {
      const result = await setupAgentCodexRuntime();
      setRuntimeStatus(result.status);
      if (result.result.ok) {
        setRuntimeNotice("内置执行引擎可用");
      } else {
        setRuntimeNotice(`内置执行引擎不可用: ${result.result.stderr || result.result.stdout}`);
      }
    } catch (error) {
      setRuntimeNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRuntimeBusy(false);
      setTimeout(() => setRuntimeNotice(""), 3000);
    }
  }

  function applyPreset(presetId: string) {
    if (presetId === "custom") return;
    const preset = API_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setBaseUrl(preset.baseUrl);
    setApiProtocol(preset.apiProtocol);
    setProvider(preset.provider);
  }

  const isConnected = firstByte?.ok || runtimeStatus?.openaiCompatible.configured;
  const connectionBadgeClass = firstByte?.ok 
    ? 'bg-green-500/10 text-green-500' 
    : (runtimeStatus?.openaiCompatible.configured ? 'bg-blue-500/10 text-blue-500' : 'bg-red-500/10 text-red-500');
  const connectionBadgeText = firstByte?.ok ? "已连接" : (runtimeStatus?.openaiCompatible.configured ? "已配置" : "未配置");
  const endpointKindLabel = provider === "anthropic" ? "Anthropic Messages" : (apiProtocol === 'responses' ? 'Responses' : 'Chat');
  const endpointPlaceholder = provider === "anthropic" ? "https://api.anthropic.com/v1" : "https://api.example.com/v1";
  const apiKeyPlaceholder = runtimeStatus?.openaiCompatible.apiKeyConfigured ? "已配置，留空不修改" : (provider === "anthropic" ? "sk-ant-..." : "sk-...");

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        title="AI 模型接入"
        icon={<Bot />}
        badge={runtimeStatus?.openaiCompatible.configured ? "可用" : "需配置"}
        description="配置 OpenAI-compatible 或 Anthropic API，支持模型列表获取与首字节测试。"
      />

      {/* API Connection Split-Pane Card */}
      <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] overflow-hidden rounded-[16px] border border-border bg-surface-panel shadow-sm">
        {/* Left Panel: Status Dashboard */}
        <div className="flex flex-col border-b md:border-b-0 md:border-r border-border-soft bg-surface-app/40 p-5 md:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-sm">
              <Bot className="h-6 w-6" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="text-[14px] font-bold text-text truncate" title={activePresetLabel}>
                {activePresetLabel}
              </div>
              <div className="text-[11px] font-mono text-text-muted mt-0.5 truncate" title={modelId || "未指定模型"}>
                {modelId || "未指定模型"}
              </div>
            </div>
          </div>
          
          <div className="mt-8 flex flex-col gap-1.5">
            <div className="flex justify-between text-[11px] font-medium text-text-muted">
              <span>首字节延迟 (Latency)</span>
              <span>{firstByte?.ok ? `${firstByte.firstByteMs}ms` : (firstByte?.error ? "Error" : "--")}</span>
            </div>
            <div className="h-[5px] w-full overflow-hidden rounded-full bg-border">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${firstByte?.ok ? 'bg-green-500' : (firstByte?.error ? 'bg-red-500' : 'bg-brand')}`} 
                style={{ width: firstByte?.ok ? Math.min(100, Math.max(5, (1000 - (firstByte.firstByteMs || 0)) / 10)) + '%' : (firstByte?.error ? '100%' : '0%') }} 
              />
            </div>
          </div>
          
          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-surface-app/80 p-3 shadow-sm border border-white/5">
              <div className="text-[10px] font-medium text-text-subtle">当前协议</div>
              <div className="mt-1 truncate text-[12px] font-semibold text-text">{endpointKindLabel}</div>
            </div>
            <div className="rounded-lg bg-surface-app/80 p-3 shadow-sm border border-white/5">
              <div className="text-[10px] font-medium text-text-subtle">AGENTS.md</div>
              <div className="mt-1 truncate text-[12px] font-semibold text-text">{runtimeStatus?.project.agentsMdDetected ? '已检测' : '未应用'}</div>
            </div>
          </div>
          
          <div className="mt-4 flex flex-col gap-1.5 rounded-lg border border-border/50 bg-surface-app/50 p-3">
             <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-text-subtle">模型 ID</span>
                <Button variant="ghost" size="icon" className="h-5 w-5 hover:bg-surface-panel hover:text-text text-text-muted transition-colors" onClick={() => void fetchModels()} disabled={runtimeBusy} title="拉取模型列表">
                  <ListChecks className="h-3 w-3" />
                </Button>
             </div>
             {modelList?.ok && modelList.models.length > 0 ? (
               <Select value={modelId} onValueChange={setModelId}>
                 <SelectTrigger className="h-7 w-full border-border/50 bg-surface-panel px-2 text-[11px] font-mono shadow-none focus:ring-1 focus:ring-brand data-[state=open]:border-brand">
                   <SelectValue placeholder="选择模型..." />
                 </SelectTrigger>
                 <SelectContent>
                   {(modelList.models.includes(modelId) ? modelList.models : (modelId ? [modelId, ...modelList.models] : modelList.models)).map(model => (
                     <SelectItem key={model} value={model} className="text-[11px] font-mono">{model}</SelectItem>
                   ))}
                 </SelectContent>
               </Select>
             ) : (
               <input value={modelId} onChange={e => setModelId(e.target.value)} className="h-7 w-full rounded border border-border/50 bg-surface-panel px-2 font-mono text-[11px] text-text outline-none focus:border-brand transition-colors" spellCheck={false} placeholder="deepseek-chat" />
             )}
          </div>
          
          <div className="mt-auto pt-6 flex flex-col gap-2">
            {firstByte?.error && (
              <div className="text-[10px] text-red-500 bg-red-500/10 p-2 rounded-md mb-2 break-words max-h-20 overflow-auto">
                {firstByte.error}
              </div>
            )}
            <Button className="w-full font-medium" variant="outline" onClick={() => void testFirstByte()} disabled={runtimeBusy}>
              <RefreshCw className={`mr-2 h-3.5 w-3.5 ${runtimeBusy ? 'animate-spin' : ''}`} />
              测试首字节延迟
            </Button>
          </div>
        </div>
        
        {/* Right Panel: Settings Rows */}
        <div className="flex flex-col px-5 md:px-6 py-2">
          
          {/* Preset Row */}
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">供应商预设</span>
            </div>
            <div className="w-[180px] shrink-0">
              <Select value={selectedPresetId} onValueChange={(val) => applyPreset(val)}>
                <SelectTrigger className="h-8 text-xs bg-surface-app">
                  <SelectValue placeholder="选择预设" />
                </SelectTrigger>
                <SelectContent>
                  {API_PRESETS.map(p => <SelectItem key={p.id} value={p.id} className="text-xs">{p.label}</SelectItem>)}
                  <SelectItem value="custom" className="text-xs">自定义连接</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          
          {/* Protocol Row */}
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex min-w-0 flex-1 flex-col pr-4">
              <span className="text-[13px] font-medium text-text">API 标准协议</span>
              {provider === "anthropic" ? <span className="mt-1 text-[11px] text-text-muted">Anthropic Messages API。</span> : null}
            </div>
            <div className="shrink-0">
              <div className="flex max-w-full bg-surface-app/50 p-1 rounded-lg border border-border-soft shadow-inner">
                <button 
                  disabled={provider === "anthropic"}
                  onClick={() => setApiProtocol('responses')}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none disabled:cursor-not-allowed disabled:opacity-45 ${apiProtocol === 'responses' && provider !== "anthropic" ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  Responses
                </button>
                <button 
                  disabled={provider === "anthropic"}
                  onClick={() => setApiProtocol('chat-completions')}
                  className={`relative whitespace-nowrap px-4 py-1.5 text-center text-[12px] font-medium transition-all duration-200 rounded-md outline-none disabled:cursor-not-allowed disabled:opacity-45 ${apiProtocol === 'chat-completions' || provider === "anthropic" ? 'text-brand shadow-[0_1px_3px_rgba(0,0,0,0.1)] bg-surface-panel border border-border-soft' : 'text-text-subtle hover:text-text hover:bg-surface-muted/50 border border-transparent'}`}
                >
                  {provider === "anthropic" ? "Messages" : "Chat"}
                </button>
              </div>
            </div>
          </div>

          {/* Base URL Row */}
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">Base URL</span>
            </div>
            <div className="w-[220px] shrink-0">
              <input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} className="h-8 w-full rounded-md border border-border/50 bg-surface-app px-2.5 font-mono text-[11px] text-text outline-none focus:border-brand transition-colors" spellCheck={false} placeholder={endpointPlaceholder} />
            </div>
          </div>
          
          {/* API Key Row */}
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">API Key</span>
            </div>
            <div className="w-[220px] shrink-0">
              <input value={apiKey} onChange={e => setApiKey(e.target.value)} type="password" className="h-8 w-full rounded-md border border-border/50 bg-surface-app px-2.5 font-mono text-[11px] text-text outline-none focus:border-brand transition-colors" spellCheck={false} placeholder={apiKeyPlaceholder} />
            </div>
          </div>

          {/* Footer Save Row */}
          <div className="flex items-center justify-between py-4 mt-auto">
            <span className={`text-[11px] font-medium flex-1 min-w-0 pr-4 break-words line-clamp-3 ${runtimeNotice.includes('失败') || runtimeNotice.includes('未连接') ? 'text-red-500' : 'text-brand'}`}>
              {runtimeNotice}
            </span>
            <div className="flex shrink-0 items-center gap-3">
              <div className={`flex shrink-0 items-center rounded-md px-2 py-1 text-[11px] font-bold ${connectionBadgeClass}`}>
                {connectionBadgeText}
              </div>
              <Button size="sm" className="px-5 font-medium shrink-0" onClick={() => void saveRuntime()} disabled={runtimeBusy}>
                 保存配置
              </Button>
            </div>
          </div>
        </div>
      </div>
      
      {/* Local agent runtime split-pane card */}
      <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] overflow-hidden rounded-[16px] border border-border bg-surface-panel shadow-sm">
        <div className="flex flex-col border-b md:border-b-0 md:border-r border-border-soft bg-surface-app/40 p-5 md:p-6">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-500/10 text-purple-500 shadow-sm">
                <TerminalSquare className="h-6 w-6" />
              </div>
              <div className="flex flex-col">
                <div className="text-[14px] font-bold text-text">本地执行引擎</div>
                <div className="text-[11px] text-text-muted mt-0.5">本地项目级运行环境</div>
              </div>
            </div>
          </div>
          <div className="mt-8 flex-1">
            <div className="text-[11.5px] leading-relaxed text-text-muted">
              TapTap Maker Plus 随桌面包内置 Agent 执行引擎；无需单独配置环境。这里仅检测环境与沙箱运行状态。
            </div>
          </div>
          <div className="mt-auto pt-6 flex flex-col gap-2">
            <Button className="w-full font-medium" variant="outline" onClick={() => void checkBundledCodexRuntime()} disabled={runtimeBusy}>
              <TerminalSquare className="mr-2 h-3.5 w-3.5" />
              检测内置引擎
            </Button>
          </div>
        </div>
        
        <div className="flex flex-col px-5 md:px-6 py-2 justify-center">
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">运行状态</span>
            </div>
            <div className={`rounded-md px-2 py-1 text-[11px] font-semibold ${runtimeStatus?.codex.cliAvailable ? 'bg-green-500/10 text-green-500' : 'bg-surface-app text-text-muted'}`}>
              {runtimeStatus?.codex.cliAvailable ? "可用" : "不可用"}
            </div>
          </div>
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">身份认证凭证</span>
            </div>
            <div className={`rounded-md px-2 py-1 text-[11px] font-semibold ${runtimeStatus?.codex.authDetected ? 'bg-green-500/10 text-green-500' : 'bg-surface-app text-text-muted'}`}>
              {runtimeStatus?.codex.authDetected ? "已登录" : "未检测到凭证"}
            </div>
          </div>
          <div className="flex items-center justify-between border-b border-border-soft py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">工作目录 (CWD)</span>
            </div>
            <div className="truncate rounded-md bg-surface-app/50 px-2.5 py-1 font-mono text-[10.5px] text-text-muted border border-border/50 max-w-[280px]">
               {runtimeStatus?.project.rootPath || project?.rootPath || "未选择"}
            </div>
          </div>
          <div className="flex items-center justify-between py-4">
            <div className="flex flex-col pr-4 min-w-0 flex-1">
              <span className="text-[13px] font-medium text-text">项目环境 (AGENTS.md)</span>
            </div>
            <div className={`rounded-md px-2 py-1 text-[11px] font-semibold ${runtimeStatus?.project.agentsMdDetected ? 'bg-blue-500/10 text-blue-500' : 'bg-surface-app text-text-muted'}`}>
              {runtimeStatus?.project.agentsMdDetected ? "已初始化" : "未检测到"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

