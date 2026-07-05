# 01. TapTap Maker / UrhoX 游戏开发 Agent IDE 对话体验技术报告

生成日期：2026-07-04
适用范围：`G:\TapTap_Maker\MCP`、TapTap Maker 本地工作台、UrhoX Lua 游戏项目、`G:\TapTap_Maker\Azure Mirage` 幻海航迹类项目。

## 0. 结论摘要

你要优化的不是“多几个模式按钮”，而是一套后台对话控制系统。

目标不是让用户看到更多 Agent，而是让用户只看到：

```text
一个对话框 + 一个游戏预览框 + 少量确认卡片 + 简短状态条
```

后台必须完成这些判断：

1. 用户这句话是问答、计划、调研、修改、调试、预览、发布，还是资源生成。
2. 用户准则是否清晰：是否只读、是否允许改文件、是否允许联网、是否要求先证明、是否不许猜字段。
3. 当前上下文是否足够：是否已读项目文件、schema、日志、运行状态、当前游戏预览。
4. 是否需要外部调研：涉及最新产品、SDK、API、价格、模型、框架、平台行为时必须查资料。
5. 是否可以执行：低风险可执行，高风险必须 action preview + 用户确认。
6. 执行后如何验证：游戏开发场景不能只看代码，必须看构建、预览、runtime log、截图或用户可见行为。
7. 如何节省 token：上下文分层、长日志压缩、子 Agent 最小输入、任务结束销毁临时上下文。
8. 如何防止谄媚：不把用户说法当事实，不把未验证结论说成已完成。

一句话：

```text
前台像聊天；后台像一个严谨的小型工程团队。
```

---

## 1. 外部调研结论

### 1.1 Cursor Agent 的启发

Cursor 官方文档把 Agent 拆成三部分：Instructions、Tools、Model。工具包括代码搜索、文件读取、编辑、终端、浏览器、图片生成、澄清问题等。它还支持在任务中提问，用户回答后并入任务流程；并有 Checkpoints，用于回滚 Agent 的重要修改。

对本项目的启发：

- 不能只做“聊天补全”。必须让 Agent 明确知道自己有什么工具、什么时候可以用工具、什么时候要问用户。
- 游戏 IDE 需要类似 Checkpoint 的“改动前快照/回滚点”，但前台不必叫 checkpoint，可以叫“回到上一步”。
- 用户插话需要支持队列与中断：普通补充进入队列，紧急纠偏立即打断当前任务。

### 1.2 MCP Sampling / Cancellation 的启发

MCP Sampling 强调客户端控制模型访问、权限和审阅；应用应该让用户审阅 sampling 请求、查看/编辑 prompt、审阅生成结果。MCP Cancellation 支持 `notifications/cancelled`，接收方应停止处理、释放资源，并让 UI 显示取消状态和记录 reason。

对本项目的启发：

- Maker MCP 工具调用不能让模型绕过本地 Fastify/MCP runtime。
- 高影响动作必须显示 action preview。
- 长任务必须有取消按钮；取消不等于立即成功，需要记录取消请求、清理子任务、忽略迟到结果。

### 1.3 LangGraph Interrupts 的启发

LangGraph 的 interrupt 机制支持在任意节点暂停，保存状态，等待用户输入，再用同一个线程 ID 恢复。它适合审批、编辑工具调用、验证用户输入和人工介入。

对本项目的启发：

- 对话流程应该是可暂停、可恢复的状态机，不是一次请求打到底。
- action preview 本质上就是一个 interrupt：暂停在执行前，用户批准后恢复。
- 多个后台分支同时需要确认时，前台应该合并成一张确认卡，而不是弹出一堆问题。

### 1.4 OpenAI Agents SDK Tracing / Context 的启发

OpenAI Agents SDK tracing 会记录 LLM generation、tool call、handoff、guardrail、自定义事件。OpenAI cookbook 把上下文管理拆成 trimming 和 compression：trimming 简单确定但会遗忘远期信息；compression 需要好的摘要提示词，必须保留事实、冲突、时间顺序和未验证标记。

对本项目的启发：

- 后台要有 trace/span 级别的审计，但前台不要默认展示 span。
- 用户看到的是“正在理解项目 / 正在修改脚本 / 正在启动预览 / 正在检查错误”。
- 压缩摘要必须区分“已确认事实”和“未验证线索”。

---

## 2. 本地 MCP 项目约束

来自 `G:\TapTap_Maker\MCP` 的源码和文档检查。

### 2.1 已存在的会话与执行基础

`G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts` 已存在：

```text
agent_sessions
agent_messages
agent_context_snapshots
agent_conversation_summaries
agent_action_previews
```

因此不需要另建一套聊天数据库。

合理链路应是：

```text
Assistant UI
  -> useAgentWorkspace.sendMessage
  -> POST /api/agent/sessions/:sessionId/messages
  -> sessionStore
  -> buildAgentContext
  -> compressAgentContext
  -> runAgentRuntime
  -> openai-compatible 或 codex-cli
  -> 写回 agent_messages
```

### 2.2 当前 API 能支撑对话流程

`G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts` 已有接口：

```text
GET    /api/agent/context
GET    /api/agent/runtime/status
POST   /api/agent/runtime/check
GET    /api/agent/runtime/settings
PUT    /api/agent/runtime/settings
POST   /api/agent/runtime/models
POST   /api/agent/runtime/test-first-byte
POST   /api/agent/runtime/open-setup
GET    /api/agent/sessions
POST   /api/agent/sessions
GET    /api/agent/sessions/:sessionId
PATCH  /api/agent/sessions/:sessionId
DELETE /api/agent/sessions/:sessionId
GET    /api/agent/sessions/:sessionId/messages
POST   /api/agent/sessions/:sessionId/messages
GET    /api/agent/sessions/:sessionId/context-snapshots
GET    /api/agent/sessions/:sessionId/action-previews
POST   /api/agent/sessions/:sessionId/action-previews
POST   /api/agent/sessions/:sessionId/action-previews/:previewId/decision
POST   /api/agent/sessions/:sessionId/action-previews/:previewId/execute
GET    /api/agent/sessions/:sessionId/compressed-context
POST   /api/agent/terminal-snapshot
POST   /api/agent/browser/probe
GET    /api/agent/git-diff
```

这说明本项目已经具备：

- 会话；
- 消息；
- runtime 设置；
- action preview；
- 审批；
- 执行；
- 上下文快照；
- 上下文压缩；
- terminal/browser/git 诊断入口。

### 2.3 Provider 不应写死 Codex-only

`agentRuntimeTypes.ts` 精确支持：

```text
AgentRuntimeProvider = "openai-compatible" | "codex-cli"
AgentRuntimeApiProtocol = "responses" | "chat-completions"
AgentReasoningEffort = "low" | "medium" | "high" | "xhigh"
```

`agentRuntimeSettings.ts` 精确 setting key：

```text
taptap.agent.provider
taptap.agent.model.apiProtocol
taptap.agent.model.baseUrl
taptap.agent.model.modelId
taptap.agent.model.reasoningEffort
taptap.agent.model.apiKey
```

设计报告和实现都要保留 provider 可切换：

- `openai-compatible`：适合接第三方 API、Responses 或 Chat Completions。
- `codex-cli`：适合本地 Codex CLI 能力。

### 2.4 Action preview 是核心，不是附加功能

`G:\TapTap_Maker\MCP\docs\archive\super-ai-game-ide-zh-CN\GOALS.md` 已明确：

```text
Agent actions 分成 observe、draft 和 execute 模式。
任何写文件、消耗额度、启动 runtime、调用 MCP、刷新 tools、运行 workflow、build、push、clear tasks、移动资产或删除资产的动作，都需要 action preview 和用户确认。
```

`actionExecutor.ts` 也要求 `preview.status` 必须是 `approved` 后才能执行。

因此：

```text
普通解释：直接回复
草拟方案：生成计划或 payload，不执行
执行动作：生成 action preview -> 用户确认 -> 执行 -> 验证 -> 回传
```

### 2.5 不允许绕过固定调用链

本地文档约束调用链：

```text
Workbench UI
  -> Fastify Local Server
    -> Project MCP Runtime
      -> @taptap/maker stdio MCP server
        -> Maker MCP tools
          -> selected local TapTap Maker project
```

Agent 可以帮助用户，但不能绕过 Fastify/MCP runtime 直接调 Maker 工具。

---

## 3. 幻海航迹 / UrhoX 项目约束

来自 `G:\TapTap_Maker\Azure Mirage`。

### 3.1 关键事实

项目是 UrhoX Lua 游戏，用户代码集中在：

```text
G:\TapTap_Maker\Azure Mirage\scripts\
```

引擎知识目录包括：

```text
engine-docs/
examples/
templates/
urhox-libs/
schemas/
```

分析用户代码时默认聚焦 `scripts/` 和用户自建目录。需要 API 用法时再读 `engine-docs/`、`examples/`、`urhox-libs/`。

### 3.2 Agent 每次处理该项目必须先收集的上下文

通用：

```text
用户目标：只读 / 改代码 / 构建预览 / 素材生成 / 多人调试 / UI 调整 / 性能排查
是否允许写文件：是 / 否
是否允许构建：是 / 否
是否允许 Maker MCP：是 / 否
当前仓库状态：git status -sb
git log -1 --oneline
当前 Maker MCP 工具状态：maker_status_lite 或实际工具列表
当前日志新鲜度：.maker\logs\runtime\state.json 与 runtime.log
```

多人/存档问题必须查：

```text
scripts\main.lua
scripts\SaveSystem.lua
scripts\Server.lua
scripts\server\ServerSaveManager.lua
scripts\shared\net\NetEvents.lua
scripts\client\ClientNet.lua
```

资源问题必须查：

```text
.project\settings.json
.project\resources.json
assets\...
```

UI/NanoVG 问题必须查：

```text
engine-docs\lua-scripting-guide.md
engine-docs\recipes\ui.md
scripts\ui\...
scripts\territory\...
```

### 3.3 运行验证不能只看构建返回值

已读 runtime 证据路径：

```text
G:\TapTap_Maker\Azure Mirage\.maker\logs\runtime\runtime.log
G:\TapTap_Maker\Azure Mirage\.maker\logs\runtime\state.json
G:\TapTap_Maker\Azure Mirage\.maker\logs\runtime\watcher.out.log
G:\TapTap_Maker\Azure Mirage\.maker\logs\runtime\watcher.err.log
G:\TapTap_Maker\Azure Mirage\.maker\logs\runtime\watcher.pid
```

构建或预览后必须交叉验证：

```text
maker_status_lite
git status -sb
git log -1 --oneline
.maker\logs\runtime\state.json
.maker\logs\runtime\runtime.log
.maker\logs\runtime\watcher.out.log
```

Lua 静态验证：

```powershell
luac -p scripts/main.lua scripts/SaveSystem.lua
maker-lua-lsp --mode check --path scripts --quiet
git diff --check
```

---

## 4. 推荐对话状态机

```mermaid
stateDiagram-v2
    [*] --> Intake
    Intake --> RuleGate
    RuleGate --> ClarifyRule: 用户准则不清或冲突
    RuleGate --> ModeRouter: 准则清晰
    ClarifyRule --> Intake

    ModeRouter --> ContextGate
    ContextGate --> EvidenceRead: 需要项目证据
    ContextGate --> ExternalResearch: 需要外部调研
    ContextGate --> PlanDraft: 上下文足够

    EvidenceRead --> EvidenceGate
    ExternalResearch --> EvidenceGate
    EvidenceGate --> AskForMissingEvidence: 证据不足且无法自行获取
    EvidenceGate --> PlanDraft: 证据足够
    AskForMissingEvidence --> Intake

    PlanDraft --> RiskGate
    RiskGate --> ActionPreview: 高影响动作
    RiskGate --> Execute: 低风险且用户已授权
    ActionPreview --> Execute: 用户批准
    ActionPreview --> Intake: 用户拒绝或调整

    Execute --> Verify
    Verify --> RepairLoop: 验证失败且可自修
    Verify --> AskForBlocker: 验证失败且缺用户输入
    Verify --> Report: 验证通过或已说明未验证
    RepairLoop --> Execute
    AskForBlocker --> Intake
    Report --> Cleanup
    Cleanup --> [*]
```

---

## 5. 模式路由

内部模式不一定要暴露给用户。前台名称应简单。

| 内部模式 | 前台名称 | 触发条件 | 默认动作 |
|---|---|---|---|
| `chat` | 问一下 | 概念问答、解释、无需项目动作 | 不动项目 |
| `plan` | 先出方案 | 大改动、多系统、多步骤、不明确 | 读上下文、生成计划 |
| `research` | 先查资料 | 涉及最新 SDK/API/模型/框架/平台行为 | 外部搜索，保留来源 |
| `observe` | 看看现状 | 用户问当前项目状态、日志、工具 | 只读读取证据 |
| `draft` | 生成草稿 | 生成 payload、方案、文案、设计，不执行 | 产出可审阅 artifact |
| `edit` | 直接修改 | 明确小改、低风险、已授权 | 最小范围编辑 + 验证 |
| `asset` | 生成素材 | 图片、音频、视频、模型 | 走 Maker 资产工作流 |
| `debug` | 修问题 | 报错、黑屏、卡住、不符合预期 | 复现/日志/定位/修复/验证 |
| `preview` | 试玩验证 | 用户要看效果或改动影响画面 | 构建/刷新预览/看日志 |
| `publish` | 打包发布 | 导出、发布、上传、合并 | 强审批、强验证 |

---

## 6. 准则清晰度判断

每轮用户输入进入 Rule Gate 后，必须提取：

```text
目标：
范围：
是否只读：
是否允许改文件：
是否允许执行命令：
是否允许联网：
是否允许调用 Maker MCP：
是否涉及额度消耗：
是否涉及删除/移动/发布/推送：
是否要求先调研：
是否要求先证明路线：
是否要求不要猜字段/路径/schema：
输出物：方案 / 报告 / 代码 / 文档 / 直接实现 / 验证结果
```

清晰度分级：

| 等级 | 条件 | 行为 |
|---|---|---|
| 清晰 | 目标、权限、范围、输出都明确 | 继续 |
| 部分清晰 | 目标明确，但权限或范围缺失 | 能只读调查则先调查；执行前问一次 |
| 不清晰 | 不知道用户要方案、调研还是修改 | 停下问一个问题 |
| 冲突 | 例如“只读”和“直接改”同时存在 | 停下澄清 |

前台提问必须少：

```text
我需要确认一件事：这次是只出方案，还是允许我直接改项目文件并验证？
```

---

## 7. 证据门禁

### 7.1 证据分级

| 等级 | 来源 | 是否能作为项目事实 |
|---|---|---|
| A | 当前文件、日志、schema、命令输出、工具返回 | 可以 |
| B | 官方文档、一手资料 | 可以，但不能替代本地 schema |
| C | 用户截图、用户文本 | 可以，但需说明来源 |
| D | 记忆、历史摘要、旧报告 | 只能作为线索，关键结论要复核 |
| E | 模型常识 | 不能用于当前项目事实 |

### 7.2 必须读证据的情况

1. 用户要求修改现有项目。
2. 用户问某字段、路径、配置、schema、工具是否存在。
3. 用户要求修 bug。
4. 用户要求判断构建/预览/运行是否成功。
5. 用户提到“现在”“当前”“最新”。
6. 用户要求对接 API/SDK/模型。
7. 用户明确说不要猜。

### 7.3 无证据时的正确行为

```text
我现在不能确认这个字段/路径/状态。
需要先读取：<文件/日志/schema/工具返回>。
如果当前环境无法读取，需要你提供：<最小证据>。
```

---

## 8. 哨兵机制

哨兵不是一个对用户说话的 Agent，而是后台检查器。

### 8.1 检查点

| 哨兵 | 时机 | 检查内容 | 失败动作 |
|---|---|---|---|
| Rule Sentry | 收到输入后 | 是否违反用户规则 | 停下澄清 |
| Evidence Sentry | 计划前 | 是否缺项目证据 | 读证据或询问 |
| Scope Sentry | 执行中 | 是否扩范围 | 停止扩范围 |
| Action Sentry | 执行前 | 是否需要 action preview | 生成确认卡 |
| Validation Sentry | 回传前 | 是否验证充分 | 补验证或说明未验证 |
| Anti-Flattery Sentry | 回传前 | 是否过度迎合 | 删除空泛夸赞 |
| Token Sentry | 任意阶段 | 是否上下文膨胀 | 压缩/销毁/检索化 |
| Runtime Sentry | 构建/预览后 | runtime log 是否新鲜 | 重读或要求用户操作 |

### 8.2 反谄媚输出规则

禁止：

```text
这个想法太棒了。
完全没问题。
我已经搞定了。
肯定是这个原因。
```

推荐：

```text
我能确认的是：
还不能确认的是：
证据来自：
下一步建议：
```

---

## 9. 回传机制

长任务必须回传，不要沉默。

| 回传类型 | 触发 | 前台展示 |
|---|---|---|
| Progress | 读文件、构建、验证中 | 状态条 |
| Evidence | 找到关键文件/日志 | 可折叠证据卡 |
| Decision | 需要用户确认 | 确认卡 |
| Blocker | 缺权限/缺日志/工具不可用 | 阻塞卡 |
| Validation | 构建/预览/测试结果 | 通过/失败标记 |
| Result | 完成 | 简短总结 + 下一步 |

标准完成回传：

```text
结果：
验证：
改动范围：
未验证/剩余风险：
下一步建议：
```

---

## 10. 销毁与压缩机制

### 10.1 必须销毁的对象

| 对象 | 销毁时机 |
|---|---|
| 子 Agent 原始上下文 | 子任务完成后 |
| 长日志全文 | 提取关键错误后 |
| 外部网页全文 | 提取结论和链接后 |
| 被用户否定的计划 | 用户改目标后 |
| 过期预览状态 | 新构建完成后 |
| 临时构建/截图/诊断中间件 | 任务完成或取消后 |

### 10.2 必须保留的摘要

```text
用户目标：
用户限制：
已确认事实：
关键文件/日志/schema路径：
执行过的动作：
验证结果：
当前阻塞：
下一步：
```

不得把未验证猜测写入“已确认事实”。

### 10.3 Token 策略

1. 主线程只保留热上下文。
2. 历史决策进入结构化摘要。
3. 长日志只保留第一处错误、最后一处错误、堆栈顶部、退出码、相关路径。
4. 子 Agent 只收到最小任务输入，不接收全量对话。
5. 外部调研只保留结论、适用范围、链接。
6. 新任务开始前清除旧任务的失败路线。

---

## 11. 游戏开发专用验证闭环

### 11.1 通用闭环

```text
读项目现状
  -> 生成最小计划
  -> action preview
  -> 用户确认
  -> 执行
  -> 静态验证
  -> 构建/预览
  -> runtime log 检查
  -> 用户可见结果回传
```

### 11.2 幻海航迹最小验证链

只读阶段：

```powershell
Set-Location 'G:\TapTap_Maker\Azure Mirage'
git status -sb
git log -1 --oneline
Get-Content '.project\settings.json' -Raw
Get-Content '.project\resources.json' -Raw
Get-ChildItem '.maker\logs\runtime' -Force
Get-Content '.maker\logs\runtime\state.json' -Raw
Select-String -Path '.maker\logs\runtime\runtime.log' -Pattern 'serverCloud available|ClientReady|ServerReady|Save_LoadReq|Save_Sync|ApplyServerSave|PERF|ERROR|WARNING'
```

Lua 静态验证：

```powershell
luac -p scripts/main.lua scripts/SaveSystem.lua
maker-lua-lsp --mode check --path scripts --quiet
git diff --check
```

构建/运行阶段：

```text
maker_status_lite
maker_build_current_directory
读取 .maker\logs\runtime\state.json
读取 .maker\logs\runtime\runtime.log
读取 .maker\logs\runtime\watcher.out.log
```

---

## 12. 最小落地版本

### P0：单 Agent + 四个门禁

不先做复杂多 Agent。先做：

1. Rule Gate：抽取用户准则。
2. Evidence Gate：判断是否需要读项目证据/外部资料。
3. Action Preview Gate：高影响动作必须确认。
4. Validation Gate：执行后必须验证或说明未验证。

### P1：后台分工

加入：

1. Evidence Agent。
2. Planner Agent。
3. Builder Agent。
4. Verifier Agent。
5. Sentry Agent。
6. Reporter Agent。

前台仍然只有一个助手。

### P2：长任务与销毁

加入：

1. 任务取消。
2. 子 Agent 生命周期管理。
3. 回传事件流。
4. trace/audit 本地化。
5. token 预算与压缩摘要质量检查。

---

## 13. 不建议路线

1. 不要把 UI 做成多 Agent 聊天室。
2. 不要默认暴露 cwd、branch、worktree、PR、raw trace。
3. 不要让模型直接调用 Maker MCP，必须经过 Fastify/MCP runtime。
4. 不要把 action preview 当可选项。
5. 不要只做 Codex CLI，现有代码已支持 `openai-compatible` 和 `codex-cli`。
6. 不要用普通浏览器预览替代桌面 WebView 判断。
7. 不要把本地 `tools.json` 之外的公开资料当 Maker MCP schema 事实。
8. 不要让“我说啥 AI 做啥”成为默认；默认应是“理解、取证、计划、确认、执行、验证”。

---

## 14. 外部来源

- Cursor Agent Overview: https://cursor.com/docs/agent/overview.md
- Cursor Plan Mode: https://cursor.com/docs/agent/plan-mode
- MCP Sampling: https://modelcontextprotocol.io/specification/2025-06-18/client/sampling
- MCP Cancellation: https://modelcontextprotocol.io/specification/2025-03-26/basic/utilities/cancellation
- LangGraph Interrupts: https://docs.langchain.com/oss/python/langgraph/interrupts
- OpenAI Agents SDK Tracing: https://openai.github.io/openai-agents-python/tracing/
- OpenAI Context Engineering / Session Memory: https://developers.openai.com/cookbook/examples/agents_sdk/session_memory


---

## 15. 第二轮补充：模式、指令、上下文、文件权限

详细调研见 `05-mature-agent-product-patterns.md`。

### 15.1 修正后的模式结论

原先提到的“询问模式、搜索模式、目标模式”不建议直接作为正式模式：

- 询问模式与普通问答重叠，合并为“问一下”。
- 搜索模式应拆成本地搜索和联网搜索工具门禁，不作为主模式。
- 目标模式应进入目标任务工作流：plan -> action preview -> execute -> verify。
- 计划模式保留，但只在高风险、多步骤、信息不足、用户明确要求时优先触发。

前台推荐 6 个入口：

```text
问一下
先出方案
直接改
修问题
试玩验证
生成素材
```

后台继续保留更细状态：

```text
RuleGate / ModeRouter / MentionResolver / ContextAssembler / EvidenceGate / SearchGate / PermissionGate / FileOperationGate / ActionPreviewGate / ExecutionGate / ValidationGate / SummaryGate / CleanupGate
```

### 15.2 `/` 与 `@`

- `/` 是工作流快捷入口，例如 `/plan`、`/debug`、`/preview`、`/asset`、`/verify`、`/summarize`。
- `@` 是上下文引用，例如 `@scripts/main.lua`、`@runtime.log`、`@preview`、`@generate_image`、`@task:xxx`。
- `/` 不绕过门禁；`@` 不自动授权写入。

### 15.3 文件能力必须补齐

当前文档里的“修改文件、创建文件、读取文件”不能只靠模型自由发挥，必须产品化为权限受控的 action：

```text
list
read
search
create
edit
write
rename
move
delete
apply_patch
```

每类 action 都要有：

```text
schema
权限等级
路径限制
预览
执行器
审计记录
验证方式
回退方式
```

### 15.4 权限等级

推荐 L0-L6：

```text
L0 chat-only
L1 read-project
L2 draft-changes
L3 write-with-approval
L4 run-diagnostics
L5 maker-credit
L6 destructive
```

### 15.5 当前本地缺口

从当前 `G:\TapTap_Maker\MCP\apps\server\src\agent\actionExecutor.ts` 看，`AgentActionKind` 目前只有：

```text
refresh_tools
create_diagnostic_bundle
mcp_package_status
terminal_snapshot
browser_probe
```

这说明 action preview 基础存在，但通用文件读写、创建、删除、联网搜索、摘要服务还需要补。


---

## 16. 第三轮补充：快捷管家、全局记忆与 Agent 分层

详细设计见 `06-agent-layering-and-memory-architecture.md`。

### 16.1 两个前台板块

```text
游戏开发板块：专注单个项目，负责写代码、读日志、构建预览、调试和接入资源。
快捷管家板块：跨所有 Agent 对话和记忆，负责找信息、判断方向、回答疑问、整理下一步。
```

### 16.2 三个核心 Agent

```text
Global Butler Agent：跨项目管家，找信息、答疑、判断方向、路由任务。
Project Game Dev Agent：单项目开发，负责读写、构建、预览、调试。
Asset Production Agent：资源生产，负责方向、生成、接入、provenance。
```

### 16.3 记忆必须分层

```text
M0 Hot Task Context：当前任务。
M1 Session Summary：当前会话摘要。
M2 Project Memory：单项目规则和事实。
M3 User Preference Memory：全局用户喜好。
M4 Asset Memory：资产来源、prompt、task_id、路径、采纳状态。
M5 Cross-Agent Recall：所有 Agent 对话摘要检索。
M6 Research Memory：外部资料和 URL。
M7 Procedural Memory：工作流和验证规则。
```

### 16.4 管家 Agent 的边界

管家可以：

```text
查所有对话摘要
查全局记忆
查项目记忆
查资产 provenance
回答方向问题
建议下一步
把任务交给项目 Agent 或资源 Agent
```

管家不应：

```text
默认直接改项目文件
默认消耗 Maker 额度
把旧记忆当当前事实
把 A 项目事实套到 B 项目
未经确认写长期记忆
```


---

## 17. 第四轮补充：TTMEvolve 对标后的架构修正

详细见 `07-ttmevolve-benchmark-and-architecture-lessons.md`。

从 TTMEvolve docs/ADR 里确认到几个应纳入本项目的后台机制：

```text
Session-scoped Agent Runtime
RuntimeEventBus
Evidence Bundle
Progressive Context Loader
Plan-first + Action Approval
Project Introspection Tools
Skill Packs
Typed Sub-goal DAG
Feature / Ticket State Machine
Feature Flags 默认关闭
```

对本项目的直接修正：

1. “摘要/压缩”升级为 Progressive Context Loader：上下文拆成 typed fragments，按 priority/token_estimate/stub/deferred 管理。
2. “智能体集群”升级为 typed sub-goal DAG：code / asset / scene / audio / test / integration。
3. “快捷管家”默认使用只读项目内省工具，不直接改项目。
4. “最终报告”必须带 Evidence Bundle，明确已证明/未证明。
5. 所有高级能力应 feature-flagged，默认关闭或逐步启用。

---

## 18. 第五轮补充：Maker MCP 绑定、单 Agent 优先与资源侧栏管家

本轮新增文档见：

```text
08-maker-mcp-boundary-single-agent-subagent-roadmap.md
task.md
10-quality-audit-and-customized-target.md
```

核心修正：

1. 第一阶段不做完整 multiple agent studio。
2. 第一阶段目标收窄为 Maker-bound Chat-first Stage-aware Single Agent + Butler P0。
3. Maker MCP 是游戏开发执行权威，不是普通可选工具。
4. 快捷管家默认只读，跨项目找信息和判断方向，不直接改项目。
5. 资源侧栏管家进入 P0/P1，不延后，因为资源生成是本项目区别于通用 coding IDE 的核心。
6. subagent 只做局部可验收任务：探索、日志诊断、审查、资源 prompt 优化、受限代码小改。
7. 完整 `multi-agent-game-studio` 门禁流程作为 P3 工作室模式，不进入第一阶段默认 UX。

新的第一阶段成功标准：

```text
用户能在一个绑定 Maker 项目的对话里：
问答 -> 计划 -> 确认 -> 修改 -> 构建 -> 预览 -> 读日志 -> 得到证据报告。

用户能在资源侧栏里：
描述素材需求 -> 得到方向判断和 prompt 优化 -> 确认 Maker 额度动作 -> 生成素材 -> 记录 provenance。

用户能在快捷管家里：
跨项目/跨对话/跨记忆找信息 -> 判断方向 -> 整理下一步 -> 必要时转交项目 Agent。
```

这比直接做“智能体集群”成功率更高、token 更省、用户负担更低。
