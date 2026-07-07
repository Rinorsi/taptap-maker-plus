# 09. 开发大纲与 Task 清单

生成日期：2026-07-04  
目标代码库：`G:\TapTap_Maker\MCP`  
当前规划边界：desktop-only Agent 页 UI 底层全面切换为 TOKENICODE；保留本项目右侧游戏预览窗口、Codex CLI/server API、Maker action preview/approve/execute、项目上下文与日志能力。此前旧 UI 方案的验收状态已重置，需在 TOKENICODE 迁移后重新验收。

---

## 0. 状态标记

```text
[x] 已完成或当前代码已具备
[~] 有基础，但未形成目标能力
[ ] 未实现，需要研发
[!] 风险项，研发前必须复核真实文件/schema/log
```

---

## 0.1 本轮参考 Agent 页 / desktop 迁移承载核对

核对日期：2026-07-07

| 状态 | 任务/能力 | 当前承载结论 | 证据 |
|---|---|---|---|
| [x] | desktop-only 命名 | UI workspace 已迁到 `apps\desktop` / `@taptap/desktop`；Tauri dev/build 指向 desktop UI；本轮 `npm run typecheck --workspace @taptap/desktop` 通过。 | `G:\TapTap_Maker\MCP\package.json`、`G:\TapTap_Maker\MCP\apps\desktop\package.json`、`G:\TapTap_Maker\MCP\src-tauri\tauri.conf.json`、`G:\TapTap_Maker\MCP\scripts\ensure-dev-desktop-ui.mjs` |
| [~] | Codex CLI 后端 | 本项目继续由 Codex CLI / OpenAI-compatible / Anthropic provider 层承载；本轮已新增 session SSE 事件通道、真实 pending assistant message upsert、OpenAI-compatible SSE token delta；Codex CLI 分支当前只发真实运行状态和最终结果，尚未完成 CLI 结构化 stream_event / permission / diff 映射。 | `G:\TapTap_Maker\MCP\apps\server\src\agent\codexRuntimeBridge.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\sessionEvents.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\openaiCompatibleProvider.ts` |
| [x] | Agent 页渲染底座 | 已按 TOKENICODE `AppShell` / `Sidebar` / `ChatPanel` / `InputBar` 承载 active Agent 页；vendor `src` 与 active `upstream` 同为 134 个文件，缺失 0；Playwright 验证 `data-tokenicode-agent-page=1`、旧 shell DOM 为 0；旧混合 `TokenicodeChatSurface` / `TokenicodeInputBar` / `TokenicodeSidebar` / timeline bridge 已退出 active `tokenicode` 主目录并移入备份；本项目状态仅通过 `TokenicodeAgentAdapter` 薄层接入。 | `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\TokenicodeAgentPage.tsx`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\upstream\App.css`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeAgentAdapter.tsx`、`G:\TapTap_Maker\MCP\apps\desktop\.agent-ui-backups\tokenicode_mixed_active_retired_20260707`、`G:\TapTap_Maker\MCP\scripts\verify-agent-chat-message-adapter.ts` |
| [~] | 桌面顶栏 / 页面切换 / 窗口控制 | Agent 模块下已恢复本项目 `TopBar`；浏览器验证 `生成/开发/启动 MCP` 顶栏存在，`TopBar` 两套 header 均使用 Tauri 原生 `data-tauri-drag-region="deep"`，交互岛阻断拖拽；Tauri UI Automation 已实际验证最大化/还原、最小化/恢复；关闭按钮存在且源码接 `getCurrentWindow().close()` 与 `desktop_window_action("close")` 兜底，但未实际点击关闭当前开发进程。 | `G:\TapTap_Maker\MCP\apps\desktop\src\app\AppShell.tsx`、`G:\TapTap_Maker\MCP\apps\desktop\src\components\layout\TopBar.tsx`、`G:\TapTap_Maker\MCP\src-tauri\src\lib.rs`、`G:\TapTap_Maker\MCP\scripts\verify-agent-chat-message-adapter.ts` |
| [x] | 保留本项目右侧游戏预览 | 已把预览作为 TOKENICODE `SecondaryPanel` 的 `gamePreview` extension slot 接入，保留 `remoteMakerPreview.ts`；浏览器验证 fallback 文案正常；Tauri UI Automation 读到 `TapTap 制造 - Web 内容`、`重载预览`、`隐藏预览`，且 fallback 文案计数为 0。 | `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeGamePreviewSlot.tsx`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\PreviewSecondaryPanel.tsx`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\remoteMakerPreview.ts` |
| [~] | P0-UX 基础聊天体验 | 已切到 TOKENICODE `ChatPanel` / `MessageBubble` / `InputBar` / `TiptapEditor` 主路径；`TokenicodeAgentAdapter` 现在直接对接 `AgentRuntimeSessionManager`，发送、停止、permission/question/plan control response 不再走旧 `sendMessage()` 一次性等待路线；本轮已撤掉旧混合 UI 将 harness timeline/action preview 摊平成多条 `thinking` / `tool_use` 的做法，避免伪造 TOKENICODE 原生对话节奏；但 task 下列出的编辑/重发/重新生成/失败重试等仍需按 TOKENICODE UI 逐项实操重验，不能按旧 UI 勾完成。 | `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\AgentRuntimeSessionManager.ts`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeAgentAdapter.tsx`、`G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeSessionManager.ts`、`G:\TapTap_Maker\MCP\scripts\verify-agent-chat-message-adapter.ts` |
| [~] | 长期 Agent runtime session 边界 | 已新增 server 侧 `AgentRuntimeSessionManager`，具备 `spawn` / `sendInput` / `respondControlRequest` / `stop`，并通过 `sessionEvents` 发布消息与状态；`TokenicodeAgentAdapter` 直接调用 desktop `AgentRuntimeSessionManager`，不再从 TOKENICODE 主输入流调用旧 `agent.sendMessage()`；本轮已把 desktop facade 的桌面主路径迁到 Tauri `agent_runtime_spawn` / `agent_runtime_send_input` / `agent_runtime_respond_control_request` / `agent_runtime_stop` / `agent_runtime_subscribe_events`，浏览器保留 HTTP/SSE fallback。当前 Rust command 内部仍转发到现有 `DesktopServer` HTTP endpoints 以复用真实 Node 后端语义；彻底无端口还需下一步把 Rust -> Node manager 改为 sidecar IPC/stdio 或把 runtime manager 下沉到 Rust。 | `G:\TapTap_Maker\MCP\src-tauri\src\lib.rs`、`G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeSessionManager.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\AgentRuntimeSessionManager.ts`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeAgentAdapter.tsx`、`G:\TapTap_Maker\MCP\scripts\verify-agent-chat-message-adapter.ts` |
| [x] | REST/SSE 会话适配 Agent 消息模型 | 已保留 `/api/agent/sessions/:sessionId/events` 与 `message_upsert`，`useAgentWorkspace` 订阅 session events，`TokenicodeAgentAdapter` 只把本项目 `AgentMessageRecord` 交给 `TokenicodeAgentMessageAdapter` 薄映射为 TOKENICODE `ChatMessage`，不再把 harness `timelineEvents` / `AgentActionPreviewRecord` 合成为多条 TOKENICODE `tool_use` / `thinking` 消息；`metadata.pendingPermission` 已映射为 TOKENICODE 原生 `permission` 消息，真实 `runtimeToolEvents` 已映射为 TOKENICODE 原生 `tool_use` / `tool_result` 消息；`verify:agent-chat` 覆盖该边界。 | `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\hooks\useAgentWorkspace.ts`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeAgentAdapter.tsx`、`G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeAgentMessageAdapter.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\sessionEvents.ts` |
| [~] | Maker Agent Harness UI 映射 | 后端 action preview、Maker tool/build、file action、Evidence Bundle 与验证脚本保留；本轮已停止在 TOKENICODE 主聊天流里展示自造 timeline/file/tool/action preview 卡片，并把服务端 `metadata.pendingPermission` 映射到 TOKENICODE `permission` 卡、真实 runtime tool event 映射到 TOKENICODE `tool_use` / `tool_result`；`AgentRuntimeSessionManager.respondControlRequest` 已把 `action-preview:*` 走真实 preview decision/execute，并把普通 `pendingPermission` 解析为已响应 metadata；`AskUserQuestion` 与 `ExitPlanMode` 当前以 follow-up input 继续本项目 runtime turn，仍不是 TOKENICODE Rust/Claude stdin 原生 control_request transport。 | `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\tokenicode\bridge\TokenicodeAgentMessageAdapter.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeSessionManager.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\sessionStore.ts`、`G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts`、`G:\TapTap_Maker\MCP\scripts\verify-agent-chat-message-adapter.ts` |
| [ ] | Butler / Asset Sidecar / subagent / Studio Mode | 本轮未迁移；仍按原任务清单后置。 | 本文 P0-H、P0-I、P1、P3 |

### 0.2 TOKENICODE 迁移验收重置说明

- 2026-07-06：Agent 页 UI 底层目标切换为 TOKENICODE。此前因旧 `v0.14.1` 自造 Agent UI / assistant-ui 壳 / 旧 `Thread.tsx` 方案而勾选的 UI 与对话闭环任务，全部改为未完成，并标注“TOKENICODE 迁移后重新验收”。
- 不删除历史任务和实现说明；这些内容只作为迁移输入和后端能力证据，不再代表当前 UI 完成状态。
- 本阶段完成状态必须以新 TokenicodeAdapter 或等价边界、TOKENICODE 风格 Agent 主页面壳、聊天区、输入区、会话列表、权限/工具/rewind/checkpoint 思路、以及本项目右侧游戏预览回归验证为准。

### 0.3 TOKENICODE upstream diff 收敛说明

核对日期：2026-07-07。vendor `src` 与 active `upstream` 同为 134 个文件，缺失 0、额外 0；剩余 9 个 diff 均记录为薄适配或兼容性修复：

| 文件 | 结论 | 原因/证据 |
|---|---|---|
| `components\chat\InputBar.tsx` | 保留薄适配 | 只增加 `TokenicodeAgentSubmitBridge` 调用，把 TOKENICODE 输入/停止交给本项目 `AgentRuntimeSessionManager`，避免启动 vendored Claude/Tauri 后端。 |
| `components\chat\PermissionCard.tsx` | 保留薄适配 | 只在 `bridge.respondPermission` 前增加本项目 `respondPermissionViaTokenicodeAgentAdapter`，让 action preview、permission、question、plan response 走本项目真实后端语义。 |
| `components\chat\TiptapEditor.tsx` | 保留兼容性修复 | 只给 `editor.getJSON()`、`editor.view.dom`、placeholder dispatch、`setEditable` 增加未挂载保护，避免桌面 WebView/React 生命周期下空 view 抛错。 |
| `components\layout\SecondaryPanel.tsx` | 保留薄适配 | 只增加 `TokenicodeSecondaryPanelBridge` extension slot，用于把本项目游戏预览接成 TOKENICODE 右侧 panel tab。 |
| `components\settings\FeedbackTab.tsx` | 保留兼容性修复 | 只把 `DataTransferItemList` 转成 `Array.from(items)` 后迭代，兼容当前 TypeScript/DOM 类型检查。 |
| `hooks\useFileAttachments.ts` | 保留兼容性修复 | 只在 Tauri WebView 可用时注册 `getCurrentWebview().onDragDropEvent`，避免浏览器/Playwright fallback 环境直接调用 Tauri WebView API。 |
| `stores\commandStore.ts` | 保留兼容性修复 | 只在非 Tauri WebView 环境跳过 vendored command fetch，避免浏览器 fallback 访问不存在的 Tauri bridge。 |
| `stores\settingsStore.ts` | 保留薄适配 | 只把 `SecondaryPanelTab` 扩展为 `gamePreview`，配合本项目游戏预览 slot。 |
| `stream\StreamController.ts` | 保留兼容性修复 | 只把测试暴露的 `config` 从直接值改为函数，避免暴露 stale config 引用。 |

---

## 1. 当前代码状态快照

### 1.1 已具备的基础

- [ ] Agent 会话存储基础  
  证据：`G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts` 已有 `agent_sessions`、`agent_messages`、`agent_context_snapshots`、`agent_conversation_summaries`、`agent_action_previews`。

- [ ] Agent 前后端会话 API 基础  
  证据：`G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts` 已有 `/api/agent/context`、`/api/agent/runtime/status`、`/api/agent/sessions`、`/api/agent/sessions/:sessionId/messages`、`/api/agent/sessions/:sessionId/action-previews` 等路径。

- [ ] Provider 双路径基础  
  证据：`G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeTypes.ts` 中 `AgentRuntimeProvider = "openai-compatible" | "codex-cli"`。

- [ ] 项目/MCP/工具/资产 API 基础  
  证据：`G:\TapTap_Maker\MCP\apps\server\src\routes\api.ts` 已有项目扫描、项目选择、MCP start/stop/status、tools refresh、tool call、资产扫描、资产移动/删除/导入、构建日志等接口。

- [ ] 资产管理基础  
  证据：`G:\TapTap_Maker\MCP\apps\desktop\src\features\assets\AssetManagerPanel.tsx` 与 `G:\TapTap_Maker\MCP\apps\server\src\services\assetFileOperations.ts` 已覆盖资产列表、预览、导入、移动、复制、删除、重命名、文件夹操作等。

- [ ] 当前 Maker MCP 工具清单可读  
  证据：`G:\TapTap_Maker\MCP\tools.json` 当前工具名为 `batch_generate_images`、`generate_image`、`edit_image`、`create_video_task`、`query_video_task`、`text_to_music`、`create_3d_model_task`、`query_3d_model_task`、`maker_status_lite`、`maker_build_current_directory`。

### 1.2 半完成基础

- [~] Agent 模式基础存在，但只是 `observe` / `draft` / `execute` 三档。  
  目标所需：后台还要有 rule gate、evidence gate、permission gate、validation gate，不能只靠 mode 字段。

- [~] action preview 基础存在，但 action kind 很少。  
  当前 `AgentActionKind` 只有 `refresh_tools`、`create_diagnostic_bundle`、`mcp_package_status`、`terminal_snapshot`、`browser_probe`。  
  目标所需：文件、Maker tool、构建、预览、资源生成、回滚等 action。

- [~] context snapshot / compressor 基础存在。  
  目标所需：Progressive Context Loader、fragment、deferred refs、按需展开。

- [~] conversation summaries 基础存在。  
  目标所需：跨项目/跨对话的 Butler 检索、用户偏好、项目记忆、资产 provenance 记忆。

- [~] asset_provenance 表存在。  
  目标所需：资源侧栏管家生成后自动写入来源、提示词、工具名、生成结果、接入状态。

### 1.3 未实现能力

- [ ] P0-UX 基础聊天体验：消息编辑、重发、附件、粘贴、头像、项目身份。
- [ ] Project Game Agent 的完整对话控制器。
- [ ] Butler Hub 快捷管家。
- [ ] Asset Sidecar Butler 资源侧栏管家。
- [ ] Project Introspection 内部只读工具层。
- [ ] 文件读/写/创建/重命名/删除的 Agent action 层。
- [ ] Maker MCP tool authority / schema resolver。
- [ ] Evidence Bundle。
- [~] RuntimeEventBus / AgentEventBus：本轮已有 session SSE + runtime event sink + message upsert；尚未完成 Codex CLI 结构化事件、权限响应闭环、diff 分块和后台任务。
- [ ] Maker Agent Harness：规则、阶段、上下文、知识库、工具权限、动作预览、证据、验证和 UI timeline 的执行外壳。
- [ ] subagent 调度、回传、销毁协议。
- [ ] progress / decisions / interface-contract 三件套的轻量落地。
- [ ] Plan v2 dependency executor。
- [ ] 记忆治理 UI 与 Memory Curator。

---

## 2. P0：单 Agent 最小可用闭环

目标：先让一个项目内的 Agent 能可靠完成“问、计划、读证据、受控修改、构建预览、读日志、总结下一步”。

### P0-UX：基础聊天体验前置

目标：先把对话产品壳做顺，再进入 Agent Orchestrator、Maker MCP、知识库和 Butler。

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 会话列表/新建/切换 | TOKENICODE 迁移后重新验收：保留本项目 session API，按 TOKENICODE `Sidebar` / `ConversationList` 体验重建并验证空状态、项目归属和切换。 |
| [ ] | 会话重命名/归档 | TOKENICODE 迁移后重新验收：保留本项目 PATCH/DELETE，按 TOKENICODE session context menu 思路重接失败态、空标题和归档后 active session 行为。 |
| [ ] | 用户头像 / Agent 头像 / 项目身份 | TOKENICODE 迁移后重新验收：旧 `v0.14.1` 头像和 assistant 正文样式不再作为完成依据；按 TOKENICODE message grouping 和 avatar gutter 思路重接，并保留 Project Game Agent / 用户 / 系统消息 / Butler 后置边界。 |
| [ ] | 消息复制 | TOKENICODE 迁移后重新验收：旧 `Thread.tsx` action bar 不再作为完成依据；迁到 TOKENICODE 风格 message action，并保留剪贴板降级逻辑。 |
| [ ] | 用户消息编辑后重新发送 | TOKENICODE 迁移后重新验收：保留本项目 `attachmentSourceMessageId` 后端语义，但旧 `Thread.tsx` 编辑回填 UI 不再作为完成依据；需接入 TOKENICODE 风格 composer。 |
| [ ] | 用户消息重发 | TOKENICODE 迁移后重新验收：保留本项目附件复制语义；旧历史消息 footer UI 不再作为完成依据。 |
| [ ] | Assistant 重新生成 | TOKENICODE 迁移后重新验收：保留按上一条 user message 追加新回复的语义；旧 assistant footer UI 不再作为完成依据。 |
| [ ] | 失败消息重试 | TOKENICODE 迁移后重新验收：保留复用失败回复前 user message 的语义；旧 runtime error footer UI 不再作为完成依据。 |
| [ ] | 停止生成按钮 | TOKENICODE 迁移后重新验收：保留 `useAgentWorkspace.stopGeneration()`、`AbortController`、后端 `AbortSignal` 和 `runtimeCanceled` / `runtimeStatus: "canceled"` 语义；旧 composer 按钮 UI 不再作为完成依据。 |
| [ ] | 继续生成 | TOKENICODE 迁移后重新验收：保留 `continueSourceMessageId`、来源校验和 runtime prompt 注入语义；旧 assistant 消息继续动作 UI 不再作为完成依据。 |
| [ ] | 输入框快捷体验 | TOKENICODE 迁移后重新验收：按 TOKENICODE `InputBar` / Tiptap editor / slash popover / file chip 思路重接；保留本项目中文输入法防误发、草稿和附件草稿约束。 |
| [ ] | `/` 指令入口 | TOKENICODE 迁移后重新验收：旧 `Thread.tsx` 紧凑浮层和截图不再作为完成依据；按 TOKENICODE SlashCommandPopover 思路接入本项目真实命令集合，未接后端的项保持禁用。 |
| [ ] | `@` 引用入口 | TOKENICODE 迁移后重新验收：保留 `buildAgentComposerReferences(context)`、`metadata.references` 和 runtime prompt 注入语义；旧紧凑浮层和 Playwright 截图不再作为完成依据，需适配 TOKENICODE 输入体验。 |
| [ ] | 对话附件数据模型 | TOKENICODE 迁移后重新验收：保留 `data/agent-attachments/<sessionId>/`、`agent_messages.metadata_json.attachments`、`textPreview` / `textTruncated`、`AgentMessageAttachmentInput.path` 和路径白名单语义；需映射到 TOKENICODE file chip / attachment UI。 |
| [ ] | 上传文件按钮 | TOKENICODE 迁移后重新验收：旧 `Thread.tsx` 上传按钮不再作为完成依据；按 TOKENICODE file chip 体验重接本项目附件持久化。 |
| [ ] | 拖拽文件上传 | TOKENICODE 迁移后重新验收：旧 composer drop/dragover UI 不再作为完成依据；保留单条消息最多 8 个附件限制。 |
| [ ] | 粘贴图片/截图 | TOKENICODE 迁移后重新验收：保留 `clipboardData.files` 到附件持久化语义；需在新 InputBar 下做桌面端 WebView 实测。 |
| [ ] | 粘贴文档/长文本 | TOKENICODE 迁移后重新验收：保留 4000 字符长文本转 `pasted-text-<timestamp>.txt` 附件语义；需在新 InputBar 下重新验收。 |
| [ ] | 附件预览 | TOKENICODE 迁移后重新验收：保留图片缩略、文本 4000 字符预览、截断标记、文件名/大小/类型展示语义；需迁到 TOKENICODE attachment chip/message UI。 |
| [ ] | 附件进入上下文 | TOKENICODE 迁移后重新验收：保留附件与 message/session/project 关联、文本摘要预算、图片引用不塞 base64 的后端语义；UI 迁移后需重新验证上下文发送。 |
| [ ] | 附件错误体验 | TOKENICODE 迁移后重新验收：保留单文件 8 MB、单消息 8 个附件和文本预览失败降级语义；错误提示需在新 InputBar 下重做。 |

详见：`14-p0-ux-chat-foundation-and-attachment-roadmap.md`。

### P0-A：对话控制层

Harness 设计详见：`15-maker-agent-harness-design.md`。P0-A 到 P0-G 应视为 Harness 的分层落地，而不是彼此无关的功能点。

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 新增 Maker Agent Harness 骨架 | 有统一 orchestrator 入口；能接收 sessionId/projectId/message/attachments/runtimeSettings，并输出 runtime events、assistant message、action previews、evidence refs。 |
| [ ] | Runtime Event Contract | pending、context_loading、file_read、knowledge_search、plan_created、approval_requested、tool_call、file_changed、build、validation、blocked、error、final_report 有统一事件语义。 |
| [ ] | 新增 Rule Gate | 能从用户输入中提取只读、允许改文件、允许联网、允许 Maker MCP、禁止猜字段、需先调研等限制。 |
| [ ] | 新增 Evidence Gate | 具体路径、字段、工具 schema、错误日志、构建问题必须先读证据；读不到时向用户要证据。 |
| [ ] | 新增 Mode Router | 后台路由到问答、规划、制作、修复、构建预览、资源、管家，不把“搜索模式”当主模式。 |
| [ ] | 新增 Validation Gate | 代码改完后必须判断需要哪种验证：构建、日志、预览、资源扫描、用户确认。 |
| [ ] | 新增 Dialogue Orchestrator | 串联 rule/evidence/plan/action/validation/report，不再只是把消息转给 provider。 |
| [~] | 复用现有 `AgentMode` | `observe` 对应只读，`draft` 对应规划，`execute` 对应可执行；但仍要加内部门禁。 |

### P0-B：Project Introspection 只读工具层

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | `project.manifest` | 返回当前项目摘要、rootPath、makerProjectId、主要目录、工具数量、资产数量、构建日志状态。 |
| [ ] | `project.code_search` | 支持在项目源码中搜索文本/符号；排除构建产物和大目录。 |
| [ ] | `project.asset_search` | 按名称、类型、路径搜索资产。 |
| [ ] | `project.asset_read` | 读取资产元信息和可预览 URL；图片/音频/视频不塞入大文本。 |
| [ ] | `project.build_state` | 汇总最近构建日志、runtime 状态、`maker_status_lite` 结果。 |
| [ ] | `project.preview_capture` | 获取当前预览状态或截图占位；不能截图时明确返回未验证原因。 |
| [~] | 复用现有 API | 项目、资产、构建日志接口已存在；要包成 Agent 内部只读工具，不让模型直接拼接口。 |

### P0-C：Action Preview 与权限

| 状态 | Task | 验收 |
|---|---|---|
| [~] | 保留 `agent_action_previews` 表 | 当前表可复用。 |
| [ ] | 扩展 action kind：文件读取 | 读文件默认低风险，但越界路径必须拒绝。 |
| [ ] | 扩展 action kind：文件修改 | 显示文件路径、修改摘要、diff 预览、回滚点。 |
| [ ] | 扩展 action kind：文件创建 | 显示目标路径、内容摘要、是否覆盖。 |
| [ ] | 扩展 action kind：资产操作 | 移动/删除/重命名/导入资产必须显示引用扫描影响。 |
| [ ] | 扩展 action kind：Maker tool call | 显示工具名、参数、费用/额度提示、预计结果。 |
| [ ] | 扩展 action kind：构建预览 | `maker_build_current_directory` 与预览刷新必须显示影响和预期耗时。 |
| [ ] | 权限矩阵落地 | 只读、改文件、跑命令、联网、Maker 额度、发布/上传分级。 |

### P0-D：Maker MCP Tool Authority

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Tool schema resolver | 从当前项目工具列表和 `tools.json` 读取 schema，禁止从 prompt 猜字段。 |
| [ ] | Tool availability check | 工具调用前检查项目 MCP runtime 是否启动、工具是否存在。 |
| [ ] | Tool call preflight | 参数 JSON 过 schema 校验后才允许进入 action preview。 |
| [ ] | Tool result normalizer | 将 task、generation、asset 输出统一写入 Evidence Bundle。 |
| [~] | 复用 `POST /api/projects/:projectId/tools/:toolName/call` | 该接口存在，但 Agent 不能绕过 action preview 直接调用。 |

### P0-E：文件服务

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 文本文件 list/read/search | 支持源码和文档，不读取被排除目录。 |
| [ ] | 文本文件 create/edit/write | 统一 diff、备份、回滚点、路径安全检查。 |
| [ ] | rename/move/delete | 高风险默认需要确认；删除前给影响范围。 |
| [~] | 资产文件服务 | 资产管理已有基础，但需要接入 Agent action。 |

### P0-F：构建、预览、日志验证

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Agent 构建 action | 通过 `maker_build_current_directory` 受控调用，不直接判定 timeout 为失败。 |
| [ ] | 构建日志读取 | 构建后读取 `/api/projects/:projectId/build/logs` 与 runtime 状态。 |
| [ ] | 预览刷新 action | 云预览/本地预览按现有 preview shell 机制刷新。 |
| [ ] | 验证报告 | 最终回答必须写明：构建证据、日志证据、预览证据、未验证项。 |

### P0-G：Evidence Bundle

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 定义 Evidence Bundle 结构 | 包含 source、time、projectId、actionId、kind、summary、rawRef、verified。 |
| [ ] | 每次工具调用写 evidence | Maker tool、文件改动、构建、日志、预览都进入证据包。 |
| [ ] | 最终报告引用 evidence | 回答不只说“完成”，要列出证据。 |
| [ ] | 未验证显式标记 | 没有预览/日志/构建证据时，必须标为未验证。 |

### P0-H：快捷管家最小版

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Butler 会话类型 | 新增全局管家入口，默认不绑定单项目写权限。 |
| [ ] | 跨项目摘要检索 | 能列出所有项目摘要、最近任务、关键记忆。 |
| [ ] | 跨对话检索 | 能查历史 Agent 对话摘要，不把旧结论当当前事实。 |
| [ ] | 联网搜索工具门禁 | 涉及最新资料时可联网，结果带来源链接。 |
| [ ] | 转交项目 Agent 卡片 | 需要改项目时生成计划卡，由用户确认后转入项目 Agent。 |

### P0-I：资源侧栏管家最小版

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 资源侧栏嵌入对话 | 在资源生成区域显示 Asset Sidecar Butler。 |
| [ ] | 读取当前素材上下文 | 读取当前选择的资产、生成任务、项目风格摘要。 |
| [ ] | 提示词优化 | 输出可直接用于 `generate_image` / `batch_generate_images` / `edit_image` / `text_to_music` 等工具的提示词。 |
| [ ] | 本地资产去重 | 生成前搜索已有资产，提示是否重复。 |
| [ ] | 额度动作确认 | 调 Maker 资源工具前必须 action preview。 |
| [ ] | provenance 写入 | 生成后记录 prompt、toolName、result path、用途、接入状态。 |

### P0-J：游戏研发阶段感知

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Stage Router | 能把用户输入路由到 Concept、Pre-production、Prototype、Vertical Slice、Production、Alpha、Beta、Release、Live Ops。 |
| [ ] | 阶段门禁卡 | 大任务开始前输出当前阶段、本轮目标、必须读取、允许动作、完成标准、不做范围。 |
| [ ] | Prototype 门禁 | 能区分“先做能玩的”与“最终品质”，原型只验证核心循环。 |
| [ ] | Vertical Slice 门禁 | 做完整小片段时必须同时检查玩法、UI、资源、音频、构建、预览和性能。 |
| [ ] | Production 内容模板 | 从样板扩展内容前，要求模板、命名、资源引用和构建检查。 |
| [ ] | QA / Release 门禁 | 测试和发布任务必须读取日志、构建、`.project` 发布材料和已知问题。 |

### P0-K：UrhoX 初始知识库索引

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 克隆 `urhox-distilled-docs` | 本地路径：`C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs`，commit：`794c3ad`。 |
| [ ] | 盘点主题目录 | 已确认 multiplayer、cloud/storage、2d、3d、ui、gameplay、game-design、ai-workflow、engineering。 |
| [ ] | L0 标题索引 | 当前 `listAgentKnowledgeReferences()` 会扫描 `urhox-distilled-docs` Markdown，输出 title/category/relativePath，不把全文塞进主上下文；`@知识库:*` 可按标题与路径选择。 |
| [~] | L1 摘要索引 | 当前从文档开头的“这是什么/适用场景/核心目标”等段落提取短摘要，随 knowledge payload 进入 runtime prompt；还不是主题级人工摘要包。 |
| [ ] | Reference-only 标记 | knowledge payload 固定携带 `referenceOnly: true`，task 与 prompt 约束为知识库参考，不覆盖当前项目事实。 |
| [ ] | 当前项目事实优先 | 与项目文件、`tools.json`、日志、LSP/引擎定义冲突时，自动采用当前事实。 |

### P0-L：Maker Agent Harness 执行外壳

目标：把 P0-A 到 P0-G、P0-J、P0-K 串成统一 runtime，而不是让 UI、provider、工具和验证各自散落。

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Harness 设计文档 | 已新增 `15-maker-agent-harness-design.md`，明确 Harness 定义、模块、状态机、UI 事件、落地切片和成熟标准。 |
| [ ] | Harness turn 状态机 | 单轮对话能从 idle 进入 rule_gate、stage_routing、context_loading、planning、awaiting_approval、executing、validating、reporting、done 或 blocked/failed/canceled。 |
| [~] | Runtime event bus | 本轮已新增 `AgentRuntimeEvent`、`AgentRuntimeEventSink`、`sessionEvents.ts` 和 `/api/agent/sessions/:sessionId/events`；status/content_delta/thinking/tool/permission 可落到正式对话 timeline，同一条 pending assistant 会被增量 upsert。Codex CLI 结构化 stream_event、permission response、diff 分块仍未接完。 |
| [ ] | Harness result contract | 每轮返回 assistantMessage、runtimeEvents、actionPreviews、evidenceBundle、updatedSessionState。 |
| [ ] | Harness error taxonomy | missing_evidence、permission_denied、tool_unavailable、recoverable、terminal、canceled 有专用错误卡和恢复动作。 |
| [ ] | UI timeline 映射 | thinking/context/file/tool/diff/build/validation/error/final report 用正式对话框通用组件展示。 |
| [ ] | Harness 与 provider 解耦 | Codex CLI、OpenAI-compatible、Anthropic 只作为模型执行层，不能承载工具权限和验证决策。 |
| [~] | Harness 与知识库解耦 | 当前 `urhox-distilled-docs` 通过只读 `knowledgeIndex.ts` 进入 `AgentContextSnapshot.knowledgeReferences`，发送时作为 reference-only payload 进入 runtime prompt；完整 Knowledge Retriever 和按需全文读取仍未做。 |

### P0-M：游戏架构 P0 守卫

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Game loop 守卫 | 检查每帧路径中的阻塞 I/O、重复大资源加载、无界循环。 |
| [ ] | Scene/Node/Component 守卫 | 新对象生成前确认世界对象、UI 对象、临时特效、资源引用或服务端公共状态归属。 |
| [ ] | 状态机守卫 | 多个互斥状态出现时要求显式状态机，不用多个布尔值拼隐式流程。 |
| [ ] | 事件生命周期守卫 | 新增事件订阅、定时器、回调时检查取消订阅和销毁路径。 |
| [ ] | 资源生命周期守卫 | 新增 NanoVG 图片、字体、材质、音频、模型加载时检查缓存和释放。 |
| [ ] | server-authority 守卫 | 多人项目禁止客户端直接修改公共胜负、经济、背包、奖励、地图事件。 |
| [ ] | UI/gameplay 分层守卫 | UI 通过 controller / command / event 进入玩法系统，不直接写权威状态。 |

---

## 3. P1：subagent、轻量门禁与工作流稳定化

目标：在单 Agent 闭环稳定后，用 subagent 提升并行调研和局部任务效率。

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | subagent runner | 主 Agent 可派发只读探索、日志分析、审查、资源提示词优化等局部任务。 |
| [ ] | subagent prompt 七要素 | 每次派发必须包含角色、上下文、输入、任务、输出格式、质量标准、门禁交付物。 |
| [ ] | subagent result contract | 回传必须包含结论、证据、文件/URL 引用、未验证项、接口变更声明。 |
| [ ] | subagent close/cleanup | 完成后关闭临时上下文，只保留结构化摘要和证据引用。 |
| [ ] | 轻量 `progress.md` | 项目级长期任务记录阶段、Todo、构建、验证，不污染小任务。 |
| [ ] | 轻量 `decisions.md` | 关键决策、降级理由、反方意见、最终拍板。 |
| [ ] | 轻量 `interface-contract.md` | 多文件/多模块改动前写清接口、状态、数据流。 |
| [ ] | Gate A-D | 事实读取、计划合同、执行证据、功能验证四个门禁落地。 |
| [ ] | Reviewer subagent | 修改后可触发审查，重点查 schema、权限、构建验证、资源接入。 |

---

## 4. P2：记忆、DAG 与工具治理

目标：让 Butler、项目 Agent、资源管家真正跨会话协作，并减少 token 浪费。

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Memory schema | global_user、workspace、project、asset、thread、temporary 分层。 |
| [ ] | Memory Curator | 自动记忆需要稳定性判断、来源、时效、撤销入口。 |
| [ ] | 记忆 UI | 用户能查看、删除、禁用某条记忆。 |
| [ ] | Progressive Context Loader | fragment priority、stub、defer、expand；不静默丢上下文。 |
| [ ] | Plan dependency executor | 先做 `depends_on` 强制执行、循环依赖拒绝、状态事件。 |
| [ ] | typed sub-goal DAG | code / asset / scene / audio / test 子目标按依赖调度。 |
| [ ] | ToolAuthorityService | 工具可用性、schema drift、side-effect、额度动作统一治理。 |
| [ ] | Asset provenance 查询 | Butler 能回答某素材从哪来、用于哪里、能否复用。 |

---

## 5. P3：长期工作室模式

目标：把上传的 `multi-agent-game-studio` 思想变成可选的高质量完整游戏工作流。

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | Studio Mode 入口 | 只在用户明确开启“工作室模式”时使用。 |
| [ ] | 完整门禁流程 | PRE、调研、GDD、接口合同、分阶段构建、集成、交付门禁。 |
| [ ] | 三方决策正式化 | `@advocate`、`@critic`、`@wildcard` 并行，PM 拍板写 `decisions.md`。 |
| [ ] | 多部门角色 | 策划、美术、音频、工程、发行按项目规模启用。 |
| [ ] | 大型项目 progress 仪表盘 | 模块、资产、构建、P1 降级、交互验证、全局系统联通性。 |
| [ ] | L3 运行验证 | 每个核心功能必须有实际运行/预览验证，不以 build 通过替代。 |

---

## 6. 开发顺序

### 第一批：先把聊天 Agent 修改游戏闭环接稳

当前优先级调整：下一轮先做“聊天对话可以根据用户选择的项目、文件和图片上下文修改游戏”的最小闭环。Codex CLI / OpenAI-compatible / Anthropic 只是模型执行层；软件侧先把上下文选择、文件读写、图片附件、Maker MCP 调用、构建和日志证据串起来。Butler、subagent、长期记忆、Studio Mode 暂时后置。

TOKENICODE 迁移后重新验收：以下 1-14 项此前基于旧 UI / 旧对话壳的勾选全部重置；后端事实可作为迁移输入，但完成状态必须以 TOKENICODE 风格布局、ChatPanel、InputBar、消息类型渲染和右侧预览回归验证为准。

1. [ ] 先完成 P0-UX Slice 0/1：基础聊天体验审查 + 消息动作闭环。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：消息编辑后重新发送、用户消息重发、Assistant 重新生成、失败重试已形成真实发送/持久化闭环；停止生成、附件/粘贴和基础图片预览已有切片，但仍需桌面端真实验收。最新补充：已修复发送新消息时上一条已完成 assistant 回复重复触发打字机的问题；action preview 审批/执行按钮现在有“审批中/执行中/已发送”反馈，避免用户点完不知道是否生效。
2. [ ] 聊天 Agent 上下文选择入口：当前项目、用户选中文件、用户粘贴/上传图片、相关日志和当前预览状态能进入一次 turn 的上下文，且不把大文件/base64 直接塞满上下文。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：`appendUserAgentMessage` 每轮生成 Harness context/loading timeline 和 Evidence Bundle；当前项目、page activeTab/selection、工具/资产/构建日志摘要、附件引用进入 context snapshot；图片附件以 URL/元数据进入 timeline/evidence，不塞 base64；文本附件继续使用 4000 字符预览。补充实现：`AgentShellLayout` 将 `page.preview` 随消息发送，包含 `active/hidden/muted/projectId`，Harness 写入 `preview_state` evidence；预览交互本身仍单独标为未验证项。
3. [ ] Codex 基础能力接入软件：把系统指令、项目指令、模型/思考程度、工作区、工具权限和会话 ID 明确传给 Codex runtime；Codex 模式下上下文压缩继续交给 runtime 管理。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：`runAgentRuntime` payload 新增 `sessionId`；Codex/OpenAI-compatible/Anthropic prompt 均写入会话 ID、项目 root、项目 AGENTS、工具权限和 `MAKER_AGENT_ACTIONS` 动作协议；Codex 仍使用 `compressAgentContext`/`serializeCompressedAgentContext` 交给 runtime prompt 管理上下文压缩；provider 边界继续保留 `openai-compatible`、`anthropic`、`codex-cli`。
4. [ ] 文件新增/读取/修改最小 action：支持文本文件 list/read/search/create/edit/write，路径必须限制在当前 Maker 项目和允许的工作区内；修改前生成 diff/action preview。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：新增 `projectFileActions.ts`，文件路径只允许项目 root 内相对路径，排除 `.git/node_modules/dist/build/.next/target/Library/Temp` 等目录；支持 list/read/search/create/edit/write；create/edit/write 会在 action preview raw 中生成 diff，执行后以 assistant timeline file/fileChange 事件显示。
5. [ ] 图片上下文最小可用：粘贴截图、上传图片、选择资源图片后，Agent 能看到图片引用和必要的缩略/元数据；支持把图片作为 Maker MCP 参考图传入，而不是只显示文件名。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：粘贴/上传图片附件继续保存为 `/api/agent/sessions/:sessionId/attachments/:fileName` 引用，Harness timeline/evidence 会记录图片文件名、mime、大小和 URL；runtime prompt 暴露稳定附件 `id` 和 `agent-attachment://<attachmentId>` 引用写法；Maker MCP action preview 会记录 `attachmentRefs`，执行前才把图片引用解析成 data URL，不把 base64 塞入对话上下文。选择资源图片已有 `page.selection.type="asset"` 上下文；图片多模态内容理解和预览截图结构化状态仍未做。
6. [ ] Maker MCP 调用最小闭环：从真实工具列表和 `tools.json` 读取 schema，允许 Agent 受控调用 `maker_status_lite`、`maker_build_current_directory` 和生成类工具；调用前有参数预览和额度/副作用提示。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：`maker_tool_call` / `maker_build` action kind 已接入；工具调用先查项目工具表，缺失时按 UTF-16LE 读取 `tools.json`；白名单为 `maker_status_lite`、`maker_build_current_directory`、`generate_image`、`batch_generate_images`、`edit_image`、`create_video_task`、`query_video_task`、`text_to_music`、`create_3d_model_task`、`query_3d_model_task`；生成类工具 preview 显示额度/副作用提示。
7. [ ] 构建与日志验证：修改游戏后能触发 Maker build，读取 build logs/runtime logs，把成功、失败、未验证状态写入最终回复。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：新增 `maker_build` action，执行时调用 `maker_build_current_directory`，并读取 `getProjectBuildLogs(project)` 写入执行结果 data 和正式 assistant timeline；Evidence Bundle 对 build action 标记 verified，非 build 动作保留“预览交互未验证”。
8. [ ] 正式对话 timeline：thinking、读取文件、查看图片、修改文件、MCP 调用、构建、日志、diff、错误卡和最终报告都用正式对话框展示，不只输出一整段最终文本。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：后端写入 `metadata.timelineEvents`，active `Thread.tsx` 复用现有 `AgentProcessTimeline` 渲染 reasoning/file/tool/fileChange/approval/error；action 执行结果由 system message 改为 assistant message，能在正式对话中显示工具/文件变化卡。补充实现：聊天正文 composer 上方新增 action preview strip，显示待审批/待执行动作、风险、额度/耗时、影响路径、schema 摘要和 diff，可直接批准/拒绝/执行。最新补充：正式 timeline contract 增加 `validation` 与 `final_report` 事件，前端 parser/渲染已接入；`npm run verify:agent-chat` 验证 assistant / thinking / event-only 消息里的 `metadata.timelineEvents` 映射不丢失。
9. [ ] 新增 Maker Agent Harness 骨架和 Runtime Event Contract，只覆盖本轮所需的 context_loading、file_read、file_changed、tool_call、build、validation、error、final_report 事件。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：新增 `harnessTypes.ts`、`harnessActionParser.ts`，最小事件映射到 UI 可识别的 `reasoning/file/tool/fileChange/approval/error/validation/final_report`；context_loading、图片查看、action preview、diff、Maker tool/build、错误、验证和最终报告均有 timeline 入口。
10. [ ] 接入 Rule Gate / Evidence Gate / Validation Gate 的最小版：禁止猜路径/字段/schema；读不到证据就向用户要文件、日志或截图。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：runtime prompt、Harness 初始事件、文件路径解析、Maker tool schema resolver 均加入“禁止猜路径/字段/schema”约束；工具 schema 来自项目工具表或真实 `tools.json`；文件路径越界/缺失会拒绝。最新补充：Evidence Gate 会在创建 action preview 前检查当前项目和 Maker 工具 schema；缺项目或缺 schema 时不生成可执行预览，改为在正式 timeline 写入 error、validation、final_report，并在 Evidence Bundle/正文中要求用户补充项目、文件、日志或截图证据。复杂 Rule Gate 用户约束抽取仍属后续 Harness 状态机深化。
11. [ ] 最终报告统一带 Evidence Bundle 简版：列出改了哪些文件、调用了什么 MCP、构建/日志证据和未验证项。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：assistant metadata 新增 `evidenceBundle`，记录 context、attachment、preview_state、action_preview、file/tool/build evidence 和未验证项；普通 assistant 回复和 action 执行后的 assistant 消息都会把 Evidence Bundle 简版追加到正文“证据报告”，用户不需要查看 raw metadata 也能看到已验证/未执行/未验证项。专用 Evidence 卡片仍可后续优化，但最小报告已落地。
12. [ ] Agent Harness 最小闭环自动验证脚本。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：新增 `scripts/verify-agent-harness.ts` 与 `npm run verify:agent-harness`，使用临时数据目录和临时 Maker 项目验证 `MAKER_AGENT_ACTIONS` 解析、项目内路径限制、文本文件 list/read/search/create/edit/write、diff 预览、Maker build/tool action preview、`tools.json` schema 证据和生成类工具额度提示。补充实现：`agentRuntimeBridge` 支持测试专用 `TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY`，验证脚本已穿过 `appendUserAgentMessage -> action preview -> approve -> execute` 对话级链路，覆盖当前 page selection、preview state、文本/图片附件、图片附件 Maker MCP 引用解析、正式 assistant 证据报告和执行后 assistant 结果消息。
13. [ ] Agent P0 API 路由级闭环验收脚本。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：新增 `scripts/verify-agent-p0-loop.ts` 与 `npm run verify:agent-p0-loop`，通过 Fastify `app.inject` 走真实 Agent HTTP 路由，覆盖只读问答、文件修改 action preview、审批、执行、Maker build action preview、执行后读取项目 `.maker/logs/build` 和 runtime logs、资源生成前额度提示、未验证项不被写成已完成。Maker tool fixture 仅由 `TAPTAP_MAKER_TOOL_FIXTURE_JSON` 测试环境变量启用，正常 runtime 不受影响。
14. [ ] Agent chat timeline 映射验收脚本。  
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：新增 `scripts/verify-agent-chat-message-adapter.ts` 与 `npm run verify:agent-chat`，覆盖 assistant 文本消息、thinking 消息、event-only 消息三种输入，确认 `metadata.timelineEvents` 会进入正式 Agent chat 消息模型。
15. [ ] Stage Router、Butler、Asset Sidecar、subagent runner、长期记忆和 Studio Mode 后置到聊天修改游戏闭环稳定之后。

### 第二批：项目只读内省 + 构建预览

1. [ ] 做 `project.manifest`、`project.code_search`、`project.asset_search`、`project.build_state`。
2. [ ] 受控调用 `maker_status_lite`。
3. [ ] 受控调用 `maker_build_current_directory`。
4. [ ] 构建后读取 build logs。
5. [ ] 刷新预览并记录验证状态。

### 第三批：UrhoX 知识库、快捷管家与资源侧栏管家

1. [ ] `urhox-distilled-docs` L0 / L1 索引。
2. [ ] YogaUI / NanoVG / 三层架构 / 存档 / 资源生命周期知识包。
3. [ ] Butler Hub 会话入口。
4. [ ] 跨项目/跨对话摘要检索。
5. [ ] 资源侧栏 Asset Sidecar Butler。
6. [ ] 资源提示词优化。
7. [ ] 生成后 provenance 写入。
   历史实现说明（旧 UI / 后端能力证据，仅作 TOKENICODE 迁移输入，TOKENICODE 迁移后重新验收）：生成类 Maker 工具成功后，`executeToolCall` 会在扫描项目 assets 后调用 `rebuildAssetProvenance(project)`，执行结果 metadata 返回 `provenanceIndexed`；`verify-agent-p0-loop` 已覆盖 `generate_image` 执行后为 `assets/image/coin.png` 写入 task 与 generation provenance，保留 prompt 和 toolName。

### 第四批：subagent 与长期工作流

1. [ ] subagent runner。
2. [ ] subagent prompt 七要素。
3. [ ] progress / decisions / interface-contract 轻量模板。
4. [ ] Plan dependency executor。
5. [ ] Studio Mode（P3，可选入口；不属于 P1 subagent runner 的默认范围）。

---

## 7. 研发前必须复核的文件

后续真正改代码前，必须先重新读取这些文件，不能直接照本文猜实现：

```text
G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\sessionStore.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\actionExecutor.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeBridge.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\contextBuilder.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\contextCompressor.ts
G:\TapTap_Maker\MCP\apps\server\src\routes\api.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\contracts.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\api.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\assistant-ui\Thread.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\shell\AgentShellLayout.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\assets\AssetManagerPanel.tsx
G:\TapTap_Maker\MCP\apps\server\src\services\assetFileOperations.ts
G:\TapTap_Maker\MCP\tools.json
```

---

## 8. 最小验收标准

P0 通过标准：

- [ ] 基础聊天体验 P0-UX 通过：会话、消息动作、附件、粘贴、错误状态可用。
- [ ] Maker Agent Harness 有统一 turn 状态机和 runtime event contract。
- [ ] 正式对话框能展示 Harness timeline，而不是只显示最终文本。（TOKENICODE 迁移后重新验收）
- [ ] 一个项目 Agent 会话可以完成只读问答。（TOKENICODE 迁移后重新验收）
- [ ] 一个项目 Agent 会话可以先计划，再经确认修改一个小文件。（TOKENICODE 迁移后重新验收）
- [ ] 文件修改前有 action preview。（TOKENICODE 迁移后重新验收）
- [ ] Maker build 前有 action preview。（TOKENICODE 迁移后重新验收）
- [ ] build 后读取构建日志。（TOKENICODE 迁移后重新验收）
- [ ] 最终报告带 Evidence Bundle。（TOKENICODE 迁移后重新验收）
- [ ] 资源生成前有额度确认。（TOKENICODE 迁移后重新验收）
- [ ] 资源生成后写入 provenance。（TOKENICODE 迁移后重新验收）
- [ ] 快捷管家能跨项目检索摘要并回答方向问题。
- [ ] 快捷管家不会直接改项目。
- [ ] 未验证项不会被写成已完成。（TOKENICODE 迁移后重新验收）
- [ ] Project Agent 能识别至少 6 个游戏研发阶段并输出对应门禁卡。
- [ ] UI/HUD 任务能触发 YogaUI / NanoVG 基础避坑检查。
- [ ] 多人/存档任务能触发 server-authority 和 cloud/save 边界检查。

P1 通过标准：

- [ ] 至少 3 类 subagent 可用：探索、日志诊断、审查。
- [ ] subagent 回传不污染主上下文。
- [ ] progress / decisions / interface-contract 可在中型任务中稳定维护。
- [ ] Gate A-D 能阻止无证据执行和 build-only 交付。

---

## 9. 当前清单总览

```text
历史后端/旧 UI 输入：会话存储、消息存储、上下文快照、摘要、action preview 表、项目/MCP/资产 API、provider 双路径，以及旧 UI 下的 P0-UX 消息动作、附件/粘贴/停止生成基础切片，仅作为 TOKENICODE 迁移输入；当前完成状态全部以 TOKENICODE 迁移后重新验收为准。
当前最高优先级：先把聊天 Agent 的“选择项目/文件/图片上下文 -> 读证据 -> 新增/修改文件 -> 调 Maker MCP -> 构建 -> 读日志 -> 输出证据报告”接成最小闭环，让软件能通过对话修改游戏。
待 TOKENICODE 迁移后重新验收：Codex runtime 接入、P0-UX 附件/粘贴/图片上下文、停止生成/继续生成/错误态、模式、上下文压缩、action preview、资产 provenance、构建日志读取、资源管理。
未完成/待重验收：Harness Runtime Event Contract、TOKENICODE 对话控制器、文件 action、Maker tool authority、Evidence Bundle、Butler、Asset Sidecar、Stage Router、UrhoX 知识库索引、游戏架构守卫、subagent runner、记忆治理、Plan executor。
后置：Butler、Asset Sidecar、subagent、长期记忆、Studio Mode 不抢在聊天修改游戏闭环之前。
```






