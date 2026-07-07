# 03. TapTap Maker / UrhoX Agent IDE 接入计划

生成日期：2026-07-04
目标代码库：`G:\TapTap_Maker\MCP`
目标游戏项目样例：`G:\TapTap_Maker\Azure Mirage`

---

## 1. 接入原则

1. 复用现有 Agent session/message/context/action preview 表。
2. 复用现有 `/api/agent/*` API。
3. 工作目录来自当前选中项目 `rootPath`。
4. 项目规则来自选中项目根目录的 `AGENTS.md`。
5. Maker 工具调用必须经过 Fastify Local Server -> Project MCP Runtime -> @taptap/maker stdio MCP server。
6. provider 保持 `openai-compatible` 与 `codex-cli` 双路径。
7. 前台保持 vibecoding：对话框 + 游戏预览 + 状态条 + 确认卡。
8. 后台增加门禁和事件，不先做复杂 UI。

---

## 2. 当前可复用文件

### 后端

```text
G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\sessionStore.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\sessionRepository.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeTypes.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeBridge.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeSettings.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\agentRuntimeStatus.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\openaiCompatibleProvider.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\codexRuntimeBridge.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\contextBuilder.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\contextCompressor.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\agentInstructionLoader.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\actionExecutor.ts
```

### 前端

```text
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\contracts.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\api.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\hooks\useAgentWorkspace.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AssistantUiChatSurface.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\assistant-ui\Thread.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AgentChatPanel.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\shell\AgentShellLayout.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\settings\sections\AgentRuntimeSettingsCard.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\remoteMakerPreview.ts
```

---

## 3. P0 实现：四个门禁

### 3.1 新增内部模块建议

```text
apps/server/src/agent/dialogue/ruleGate.ts
apps/server/src/agent/dialogue/modeRouter.ts
apps/server/src/agent/dialogue/evidenceGate.ts
apps/server/src/agent/dialogue/actionGate.ts
apps/server/src/agent/dialogue/validationGate.ts
apps/server/src/agent/dialogue/dialogueOrchestrator.ts
apps/server/src/agent/dialogue/dialogueTypes.ts
```

这些模块先不需要新的数据库表，可以把结构化结果写入：

```text
agent_context_snapshots
agent_conversation_summaries
agent_messages.metadata
```

如果当前 `agent_messages` 没有 metadata 字段，需要先读真实表结构再决定是否新增字段；不要猜。

### 3.2 Rule Gate

输入：

```text
user message
session mode
selected project
latest conversation summary
```

输出：

```ts
type RuleGateResult = {
  goal: string;
  readOnly: boolean | null;
  mayWriteFiles: boolean | null;
  mayRunCommands: boolean | null;
  mayUseNetwork: boolean | null;
  mayUseMakerMcp: boolean | null;
  requiresEvidenceFirst: boolean;
  requiresResearchFirst: boolean;
  forbidsGuessing: boolean;
  clarity: "clear" | "partial" | "unclear" | "conflict";
  minimalQuestion?: string;
};
```

### 3.3 Mode Router

输出：

```ts
type DialogueMode =
  | "chat"
  | "plan"
  | "research"
  | "observe"
  | "draft"
  | "edit"
  | "asset"
  | "debug"
  | "preview"
  | "publish";
```

前台不要直接暴露内部 mode；映射成：

```text
问一下
先出方案
先查资料
看看现状
生成草稿
直接修改
生成素材
修问题
试玩验证
打包发布
```

### 3.4 Evidence Gate

必须读取本地已有上下文：

```text
buildAgentContext(...)
compressAgentContext(...)
selectedProject.rootPath
AGENTS.md
runtime summary
tools list snapshot
build logs
runtime log tail
```

当用户问具体工具字段、Maker MCP schema、路径、配置时：

- 先读 `tools.json` 或实时 `tools/list`。
- 不允许从公开文档或记忆直接推字段。

### 3.5 Action Gate

高影响动作必须生成 action preview：

```text
写文件
消耗额度
启动 runtime
停止 runtime
重启 runtime
调用 MCP
刷新 tools
运行 workflow
build
push
clear tasks
移动资产
删除资产
发布/上传
```

现有 action preview 类型较少：

```text
refresh_tools
create_diagnostic_bundle
mcp_package_status
terminal_snapshot
browser_probe
```

后续需要逐步扩展，但每次扩展必须对应真实执行器和验证。

### 3.6 Validation Gate

输出标准：

```ts
type ValidationResult = {
  status: "passed" | "failed" | "inconclusive";
  checks: Array<{
    name: string;
    result: "passed" | "failed" | "skipped";
    evidence: string;
  }>;
  firstFailure?: string;
  needsUserAction?: string;
};
```

---

## 4. P1 实现：后台多 Agent

先不要在前台显示多 Agent。后台可以拆分：

```text
Orchestrator
  -> Rule Gate
  -> Mode Router
  -> Evidence Agent
  -> Planner Agent
  -> Builder Agent
  -> Verifier Agent
  -> Sentry Agent
  -> Reporter Agent
```

### 4.1 子 Agent 输入最小化

不要把整个对话和全项目塞给子 Agent。

子 Agent 输入只包含：

```text
任务目标
用户限制
相关文件路径或片段
已确认事实
明确输出格式
停止条件
```

### 4.2 子 Agent 生命周期

```text
spawn -> run -> extract structured output -> persist summary -> destroy context
```

保留：

```text
结论
证据路径
验证结果
阻塞点
```

销毁：

```text
原始长上下文
长日志全文
网页全文
失败路线
重复输出
```

---

## 5. P2 实现：事件流、取消、回传、销毁

### 5.1 后台事件

```ts
type AgentWorkflowEvent =
  | { type: "UserMessageReceived"; sessionId: string }
  | { type: "UserRuleDetected"; sessionId: string; summary: string }
  | { type: "ContextInsufficient"; sessionId: string; missing: string[] }
  | { type: "EvidenceCollected"; sessionId: string; sources: string[] }
  | { type: "PlanReady"; sessionId: string; planId: string }
  | { type: "UserConfirmationRequired"; sessionId: string; previewId: string }
  | { type: "ExecutionStarted"; sessionId: string; previewId: string }
  | { type: "ExecutionFinished"; sessionId: string; previewId: string }
  | { type: "ValidationStarted"; sessionId: string }
  | { type: "ValidationPassed"; sessionId: string }
  | { type: "ValidationFailed"; sessionId: string; reason: string }
  | { type: "BlockerDetected"; sessionId: string; blocker: string }
  | { type: "CleanupRequested"; sessionId: string };
```

### 5.2 取消协议

每个长任务要有：

```text
runId
sessionId
status: queued | running | cancelling | cancelled | completed | failed
cancelReason
startedAt
endedAt
```

取消后：

1. 标记 `cancelling`。
2. 向可取消工具发送取消信号。
3. 停止派发新的子任务。
4. 忽略迟到结果或标记为 stale。
5. 清理临时上下文。
6. 前台显示“已请求停止；正在收尾”。

---

## 6. 幻海航迹接入规则包

当选中项目是 `G:\TapTap_Maker\Azure Mirage` 或同类 UrhoX 项目时，Evidence Gate 自动优先读取：

```text
AGENTS.md
docs\README.md
.project\settings.json
.project\resources.json
```

按任务再读取：

### 多人/存档

```text
scripts\main.lua
scripts\SaveSystem.lua
scripts\Server.lua
scripts\server\ServerSaveManager.lua
scripts\shared\net\NetEvents.lua
scripts\client\ClientNet.lua
```

### 性能/日志

```text
scripts\dbg\PerfProfiler.lua
scripts\LogViewer\LogCapture.lua
scripts\LogViewer\LogBroadcast.lua
.maker\logs\runtime\runtime.log
.maker\logs\runtime\state.json
.maker\logs\runtime\watcher.out.log
```

### UI/NanoVG

```text
engine-docs\lua-scripting-guide.md
engine-docs\recipes\ui.md
scripts\ui\
scripts\territory\
```

### 资源

```text
.project\settings.json
.project\resources.json
assets\
```

---

## 7. 开发顺序

### 第一步：只做门禁，不改大 UI

1. 在 `sessionStore.ts` 的消息处理路径前加入 `dialogueOrchestrator`。
2. 先返回结构化 mode/rule/evidence/action/validation 摘要。
3. 前端只显示一条小状态：
   - “我在理解需求”
   - “我需要先看项目现状”
   - “这个动作需要你确认”
   - “我在验证”

### 第二步：把 action preview 卡片产品化

前台卡片显示：

```text
将要做什么
为什么需要做
影响范围
是否消耗额度/构建/写文件
如何验证
按钮：执行 / 取消 / 先给方案
```

### 第三步：接预览验证

复用：

```text
remoteMakerPreview.ts
maker_preview_open
maker_preview_reload
maker_preview_confirm_logged_in
```

并明确区分：

```text
桌面 WebView 可用
浏览器环境不可用
登录窗口状态
预览刷新状态
runtime log 新鲜度
```

### 第四步：加入子 Agent

先只用于只读调研和验证，不先让多个 Agent 同时改文件。

---

## 8. 验收标准

### 用户体验

- 用户不需要知道 cwd、branch、PR、worktree。
- 用户能看懂当前阶段。
- 卡住时只问一个最小问题。
- 修改后能看到预览或明确未验证原因。

### 准确性

- 不猜字段、路径、schema。
- 项目事实有文件/日志/工具证据。
- 高影响动作有 action preview。
- 执行后有验证记录。

### Token

- 子 Agent 不吃全量上下文。
- 长日志被压缩。
- 旧失败方案被销毁。
- 摘要保留精确路径、字段、验证结果。


---

## 9. 第二轮补充：功能缺口与实现计划

### 9.1 当前已确认的缺口

当前 `G:\TapTap_Maker\MCP\apps\server\src\agent\actionExecutor.ts` 中 `AgentActionKind` 只有：

```text
refresh_tools
create_diagnostic_bundle
mcp_package_status
terminal_snapshot
browser_probe
```

因此以下能力还没有完整产品化：

```text
/ 指令路由
@ 上下文引用
通用读取文件
通用搜索文件
创建文件
修改文件
应用 patch
重命名/移动/删除文件
联网搜索服务
权限等级 L0-L6
checkpoint / rollback
turn/task/evidence/research 摘要服务
queue / steer / stop-and-send
```

### 9.2 新增模块建议

```text
apps/server/src/agent/commands/commandRouter.ts
apps/server/src/agent/mentions/mentionResolver.ts
apps/server/src/agent/permissions/permissionGate.ts
apps/server/src/agent/files/fileActionService.ts
apps/server/src/agent/search/searchGate.ts
apps/server/src/agent/search/externalSearchService.ts
apps/server/src/agent/summaries/summaryService.ts
apps/server/src/agent/checkpoints/checkpointService.ts
apps/server/src/agent/runs/agentRunController.ts
```

### 9.3 新增 action kind 建议

落地前必须在源码类型、zod schema、执行器和测试中逐项实现。建议扩展为：

```text
read_file
search_files
create_file
edit_file
apply_patch
rename_file
move_file
delete_file
web_search
create_checkpoint
restore_checkpoint
run_validation
open_preview
refresh_preview
```

### 9.4 文件服务安全边界

1. 所有路径必须 resolve 到选中项目 `rootPath` 或显式授权目录。
2. 默认尊重 `.gitignore` 和项目 ignore；高级模式可显示被忽略文件。
3. `read_file` 支持 range，避免大文件全量进上下文。
4. `search_files` 默认排除 `node_modules`、`dist`、`target`、`desktop-dist`、`output`。
5. `create_file` 不覆盖已有文件，除非用户确认。
6. `edit_file` 必须显示 diff。
7. `delete_file` 必须引用扫描 + checkpoint + 二次确认。
8. 二进制资源写入走资产流程，不走普通文本写入。

### 9.5 `/` 和 `@` 前端接入

前端建议改造：

```text
AgentComposer
  -> SlashCommandMenu
  -> MentionPicker
  -> PermissionCard
  -> ContextChips
  -> PendingQueue
```

SlashCommandMenu 展示：

```text
/ask
/plan
/edit
/debug
/preview
/asset
/search
/summarize
/verify
/checkpoint
/rollback
/stop
/handoff
```

MentionPicker 展示：

```text
files
folders
assets
tools
tasks
logs
preview
AGENTS.md
canvas nodes
```

### 9.6 实施优先级

P0：

1. Command Router。
2. Mention Resolver。
3. Permission Gate。
4. `read_file`、`search_files`、`create_file`、`edit_file`、`apply_patch`。
5. turn summary / task summary。

P1：

1. `web_search`。
2. checkpoint / rollback。
3. queue / steer / stop-and-send。
4. diff review UI。
5. preview/runtime log validation。

P2：

1. 子 Agent 并行。
2. skill/workflow 包。
3. Project memory。
4. 发布流程。


---

## 10. 第三轮补充：快捷管家与记忆系统接入计划

### 10.1 新增前台入口

```text
Game Workspace：单项目游戏开发。
Butler Hub：快捷管家，跨项目/跨对话/跨记忆。
Asset Studio：资源生产与资产 provenance。
```

### 10.2 新增服务模块建议

```text
apps/server/src/agent/memory/memoryRepository.ts
apps/server/src/agent/memory/memoryRetrieval.ts
apps/server/src/agent/memory/memoryCurator.ts
apps/server/src/agent/butler/butlerRouter.ts
apps/server/src/agent/butler/butlerRuntime.ts
apps/server/src/agent/assets/assetStrategy.ts
apps/server/src/agent/assets/assetProvenanceMemory.ts
```

### 10.3 新增表建议

```text
agent_memory_items
agent_memory_events
agent_asset_provenance_memory
```

第一阶段可以暂不做 embedding 表，先用 SQLite FTS / keywords / tags。

### 10.4 快捷管家 P0

1. 读取现有 `agent_conversation_summaries`。
2. 新增 `agent_memory_items`。
3. 支持 `/remember`、`/forget`、`/recall`。
4. 支持跨会话关键词检索。
5. 管家回答带来源。
6. 管家不直接写项目文件。

### 10.5 资产记忆 P1

1. 保存 asset_path、asset_kind、tool_name、task_id、prompt、raw_result_ref。
2. 保存 accepted/rejected 状态和原因。
3. 关联 `.project/resources.json`、asset_ignores、运行验证。
4. 管家可回答“这个资产怎么来的、是否进包、是否废稿”。

---

## 11. 第四轮补充：吸收 TTMEvolve 的落地计划

### 11.1 新增 Project Introspection Tools

建议优先补一组只读 action/service：

```text
project.manifest
project.file_read
project.code_search
project.asset_search
project.asset_read
project.preview_capture
project.build_state
project.runtime_logs
project.tool_schema
project.agent_rules
```

这些应为低风险只读工具，供 Project Agent、Butler Agent、Evidence Gate 共同使用。

### 11.2 新增 Evidence Bundle

每个 Agent session 输出：

```text
files_read
tools_called
actions_executed
approvals_requested
validation_checks
runtime_logs_used
preview_evidence
unverified_claims
memory_sources
```

对应 API 可参考：

```text
GET /api/agent/sessions/:sessionId/evidence
```

### 11.3 新增 Progressive Context Loader

把当前 `contextCompressor.ts` 后续升级成：

```text
PromptFragment
LoadedContext
ContextBudgetStats
fragment priority
stub/deferred
expand_fragment
```

第一阶段可以只实现 deterministic stub，不调用额外模型。

### 11.4 新增 AgentEventBus

事件写入 SQLite，可推给前端：

```text
GoalStarted
EvidenceRead
PlanReady
ApprovalRequired
ActionStarted
ActionFinished
ValidationStarted
ValidationFailed
PreviewUpdated
RuntimeLogReceived
GoalBlocked
GoalShipped
```

### 11.5 Goal typed decomposition

资源/游戏功能型任务可拆：

```text
code
asset
scene
audio
test
integration
```

第一阶段只做结构化计划，不并行执行。

---

## 12. 第五轮补充：研发路线收窄

详细 task 清单见 `task.md`。

本轮把研发路线从“后台多 Agent”收窄为：

```text
P0：P0-UX Chat Foundation
P0：Maker Agent Harness / Runtime Event Contract
P0：单 Agent 对话控制器
P0：Project Introspection 只读工具
P0：Action Preview 扩展
P0：Maker Tool Authority
P0：Evidence Bundle
P0/P1：快捷管家 + 资源侧栏管家
P1：subagent runner
P3：完整 Studio Mode
```

### 12.1 不先做完整 multiple agent

`multi-agent-game-studio` 的 PRE/Gate0/Gate1/Gate2/Gate2.5/Gate3/Gate4/POST 适合完整游戏交付，但对第一阶段过重。当前只吸收：

```text
progress.md
decisions.md
interface-contract.md
Gate 4 运行验证思想
subagent prompt 七要素
接口变更声明
```

### 12.2 Maker Tool Authority 必须先做

Agent 调用 Maker MCP 前必须经过：

```text
project binding check
runtime status check
tool availability check
schema resolve
argument validation
action preview
tool call
evidence write
asset/task/generation sync
```

不能让 provider 直接拼 JSON 调 `/api/projects/:projectId/tools/:toolName/call`。

### 12.3 资源侧栏管家进入 P0/P1

资源侧栏管家不是长期愿景，而是第一阶段差异点：

```text
读取当前资源上下文
判断素材方向
搜索已有资产
优化 prompt
联网查参考
确认 Maker 额度动作
生成资源
记录 provenance
建议接入
```

### 12.4 快捷管家默认只读

快捷管家在 P0 只做：

```text
跨项目摘要检索
跨对话摘要检索
用户偏好读取
本地文件只读搜索
互联网检索
整理下一步
转交项目 Agent 计划卡
```

不得直接写项目、删资源、构建、发布或消耗额度。
