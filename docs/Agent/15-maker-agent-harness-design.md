# 15. Maker Agent Harness 设计文档

生成日期：2026-07-05  
目标代码库：`G:\TapTap_Maker\MCP`  
定位：把旧探索期的多 Agent 游戏开发流程，收敛成 TapTap Maker Plus 可落地的 Agent 执行外壳。

---

## 0. 一句话定义

Maker Agent Harness 是 Project Game Agent 的执行外壳。

它不等于提示词，不等于 UI，不等于多 Agent 工作流。它负责把下面这些东西串成一个可控、可观察、可恢复的闭环：

```text
用户目标
  -> 规则解析
  -> 阶段判断
  -> 上下文加载
  -> 知识库检索
  -> 计划
  -> 权限确认
  -> 文件 / Maker MCP / 构建 / 预览动作
  -> 证据收集
  -> 验证
  -> UI timeline
  -> 最终报告
```

如果没有 Harness，Agent 只是“聊天模型 + 工具调用”。  
有了 Harness，Agent 才是“能稳定交付游戏开发任务的产品化 runtime”。

---

## 1. 为什么需要 Harness

### 1.1 当前问题

TapTap Maker Plus 现在已经有：

- Agent 会话和消息存储。
- Provider 设置。
- 对话 UI。
- 附件基础。
- action preview 表。
- 项目、资产、MCP、构建、日志 API。

但这些还只是零散能力。缺少一个中心层来决定：

- 当前任务属于问答、规划、制作、修复、资源生成、构建预览还是 QA。
- 什么时候必须先读项目文件。
- 什么时候必须查 `tools.json` 或 runtime tool schema。
- 什么时候能调用 Maker MCP。
- 什么时候必须给用户 action preview。
- 哪些证据能证明任务完成。
- 哪些失败可以自动重试，哪些必须停下来问用户。
- UI 里如何把“正在想、正在读、正在改、正在构建、失败原因、验证结果”展示成 timeline。

这个中心层就是 Harness。

### 1.2 对用户的价值

Harness 的目标不是炫技，而是让普通用户能把一句需求变成可验证的游戏改动。

| 用户感知 | Harness 背后做的事 |
|---|---|
| “它知道我当前项目是什么” | project manifest / context snapshot |
| “它不会乱猜字段” | evidence gate / schema resolver |
| “它改之前会问我” | action preview / permission gate |
| “我看得懂它在干嘛” | runtime event bus / timeline mapping |
| “它不会 build 过就说全好了” | evidence bundle / validation gate |
| “它知道游戏开发阶段” | stage router / phase gates |
| “它能参考经验但不瞎套” | distilled knowledge retrieval with source priority |

---

## 2. 旧 v5.1 文档如何吸收

用户提供的 `Multi-Agent Game Development Framework v5.1` 是探索期方法论。它的价值不在于固定复制 18 个 Agent，而在于里面的工程原则。

### 2.1 应保留

| v5.1 思想 | 在当前产品中的落地 |
|---|---|
| 构建前置 | P0-F 构建、预览、日志验证 |
| 增量验证 | 每个文件动作或 Maker 动作都生成 evidence |
| 文件即通信 | progress / decisions / interface-contract / evidence bundle |
| 用户可见 | UI timeline、action preview、最终报告 |
| 零门槛交付 | Stage Router + Game Agent + Butler |
| Project Brain | 项目记忆、上下文快照、阶段卡、证据包 |
| 阶段门禁 | Concept / Prototype / Vertical Slice / Production / QA / Release |
| 自动化 QA | validation gate、build logs、runtime logs、preview evidence |
| 错误恢复 | retry policy、rollback point、blocked state |

### 2.2 不应照搬

| v5.1 设计 | 当前不照搬原因 |
|---|---|
| 固定 16~20 人团队 | 当前目标是成熟可用，不是大型工作室模拟。多数任务由单 Agent + 少量 subagent 完成。 |
| 所有任务都产出 docs 树 | 小任务会过重。只在中大型任务生成 progress / decisions / interface-contract。 |
| Claude Task Tool 专属架构 | 当前要兼容 Codex CLI、OpenAI-compatible、Anthropic 等 provider。 |
| subagent 作为默认入口 | P0 先稳定单 Agent 闭环，P1 再接 subagent runner。 |
| 文档替代 runtime 状态 | 当前产品必须以项目文件、MCP schema、日志、预览证据为准。 |

### 2.3 重新命名

旧文档里的 Orchestrator 在当前产品中拆成：

```text
Dialogue Orchestrator
  -> Rule Gate
  -> Stage Router
  -> Context Loader
  -> Knowledge Retriever
  -> Planner
  -> Action Executor
  -> Validation Gate
  -> Reporter
```

这些模块共同组成 Maker Agent Harness。

---

## 3. Harness 总体架构

```text
apps/desktop assistant-ui
  -> AssistantUiChatSurface
  -> Thread
  -> runtime event stream
  -> timeline / cards / diff / artifacts

apps/server Agent Harness
  -> Dialogue Orchestrator
  -> Rule Gate
  -> Stage Router
  -> Context Loader
  -> Distilled Knowledge Retriever
  -> Planner
  -> Tool Authority
  -> Action Preview
  -> Action Executor
  -> Evidence Bundle
  -> Validation Gate
  -> Reporter

Project Adapter
  -> current project files
  -> assets
  -> tools.json / MCP tool schema
  -> Maker MCP runtime
  -> build logs
  -> preview state
```

关键边界：

```text
Agent 不直接绕过 Fastify / MCP runtime。
Agent 不直接猜 Maker tool 参数。
Agent 不直接写项目文件。
Agent 不把蒸馏文档当当前项目事实。
```

---

## 4. 核心模块

### 4.1 Dialogue Orchestrator

职责：

- 接收用户消息、附件、当前项目、当前会话、当前模式。
- 串联 Rule Gate、Stage Router、Context Loader、Planner、Action Executor、Validation Gate。
- 维护一次 turn 的状态机。
- 把运行过程转换成 UI event。
- 决定本轮是直接回答、先计划、请求确认、执行动作、还是停在 blocked。

输入：

```text
sessionId
projectId
message
attachments
agentMode
runtimeSettings
currentPage
```

输出：

```text
assistantMessage
runtimeEvents
actionPreviews
evidenceBundle
updatedSessionState
```

### 4.2 Rule Gate

职责：

- 解析用户硬约束。
- 识别只读、允许写、允许联网、允许构建、允许调用 Maker MCP、禁止提交、禁止推送、不要猜字段等规则。
- 把规则转成后续模块可读的结构。

规则来源：

- 当前用户消息。
- 会话模式。
- 项目 AGENTS / 指令文档。
- 全局用户偏好。
- 当前工具权限。

输出示例：

```json
{
  "readOnly": false,
  "allowFileWrite": true,
  "allowMakerToolCall": true,
  "allowNetwork": false,
  "mustReadEvidenceFirst": true,
  "requiresUserApprovalForSideEffects": true,
  "forbiddenActions": ["git push", "publish"]
}
```

具体字段名研发时必须从当前类型文件中确定，本文只定义语义。

### 4.3 Stage Router

职责：

- 判断任务处于游戏开发哪个阶段。
- 为不同阶段启用不同门禁和输出格式。

阶段：

| 阶段 | 典型意图 | Harness 行为 |
|---|---|---|
| Concept | 想法、玩法方向 | 先问关键问题或给轻量方案 |
| Pre-production | GDD、系统设计 | 生成设计文档、接口草案、风险表 |
| Prototype | 快速可玩 | 压缩美术范围，优先核心循环 |
| Vertical Slice | 完整小片段 | 同时检查玩法、UI、资源、音频、构建 |
| Production | 大量内容制作 | 模板化、批量化、命名和资源治理 |
| Alpha / Beta | 测试修复 | 日志、构建、QA、回归验证 |
| Release | 发布准备 | 构建、配置、资源、已知问题清单 |
| Live Ops | 运营迭代 | 更新风险、兼容、数据迁移 |

### 4.4 Context Loader

职责：

- 按任务类型加载最小必要上下文。
- 避免把整个项目、整库知识、全部历史一次塞给模型。
- 支持 progressive context。

上下文优先级：

1. 当前用户消息和附件。
2. 当前项目 manifest。
3. 当前会话近期消息。
4. 当前任务相关文件。
5. 当前 MCP tool schema。
6. 当前构建 / runtime / preview 日志。
7. 项目记忆和历史摘要。
8. 蒸馏知识库检索结果。

### 4.5 Distilled Knowledge Retriever

职责：

- 按需检索 `urhox-distilled-docs`。
- 返回经验、避坑、模式、相关文档路径。
- 每条结果必须带 source 和 reference-only 标记。
- 与当前项目事实冲突时，当前项目事实优先。

知识源优先级沿用 `12-urhox-distilled-knowledge-base-plan.md`：

```text
当前项目文件
  > 当前 MCP schema / tools.json
  > 当前日志和预览证据
  > 当前引擎定义 / LSP / 示例
  > urhox-distilled-docs
  > 外部官方资料
```

### 4.6 Planner

职责：

- 把目标拆成可执行步骤。
- 判断哪些步骤只读、哪些有副作用。
- 为副作用步骤生成 action preview。
- 为中大型任务生成 progress / decisions / interface-contract。

计划不能只给自然语言，还要输出 Harness 可执行的结构。

示例语义：

```json
{
  "goal": "修复 UI 按钮点击无响应",
  "steps": [
    { "kind": "read", "target": "search click handler" },
    { "kind": "read", "target": "read runtime log" },
    { "kind": "edit", "target": "specific file", "requiresApproval": true },
    { "kind": "validate", "target": "typecheck/build/log" }
  ]
}
```

### 4.7 Tool Authority

职责：

- 统一管理工具可用性、schema、权限、额度、副作用。
- Agent 调 Maker MCP 前必须通过 Tool Authority。
- Tool Authority 不从 prompt 猜字段，必须读取当前 schema。

覆盖：

- 项目只读工具。
- 文件工具。
- Maker MCP 工具。
- 构建和预览工具。
- 资源生成工具。
- 网络搜索工具。

### 4.8 Action Preview

职责：

- 所有有副作用动作先生成预览。
- UI 显示影响范围、风险、参数、diff、预计成本。
- 用户确认后才执行。

需要覆盖的动作：

| 动作 | 预览内容 |
---|---|
| 文件修改 | 路径、diff、摘要、回滚点 |
| 文件创建 | 路径、内容摘要、是否覆盖 |
| 文件删除 | 路径、影响范围、高风险提示 |
| Maker tool call | 工具名、参数、额度/耗时、输出位置 |
| 构建 | 项目、命令、预计耗时、日志位置 |
| 资产操作 | 文件、引用扫描、provenance |

### 4.9 Action Executor

职责：

- 执行已批准动作。
- 写 runtime events。
- 写 evidence bundle。
- 失败时生成可恢复状态。

执行器必须小而明确，避免模型直接拼 shell 或 API。

### 4.10 Evidence Bundle

职责：

- 记录本轮所有证据。
- 最终回答必须引用证据状态。
- 没有证据时必须标记未验证。

证据类型：

- 文件读取。
- 文件 diff。
- Maker tool schema。
- Maker tool result。
- 构建结果。
- runtime log。
- preview 状态。
- 图片 / 视频 / 音频 / 模型输出路径。
- 用户确认记录。

### 4.11 Validation Gate

职责：

- 判断任务完成前需要什么验证。
- 防止“代码写了 = 完成”。
- 防止“build 过了 = 功能验证完成”。

验证层级：

| 层级 | 含义 |
---|---|
| L0 静态 | typecheck、lint、schema 校验 |
| L1 构建 | Maker build 或相关构建命令通过 |
| L2 日志 | runtime / build log 无关键错误 |
| L3 预览 | 用户可见页面或游戏预览可观察 |
| L4 交互 | 点击、输入、流程、资源加载等真实交互通过 |

P0 不要求所有任务都达到 L4，但必须明确当前达到哪一级。

### 4.12 Reporter

职责：

- 输出用户能看懂的结论。
- 区分已完成、已验证、未验证、需要用户确认。
- 给下一步建议。
- 不隐藏失败。

最终报告最低包含：

```text
做了什么
改了哪些文件 / 调了哪些工具
验证了什么
哪些没验证
下一步是什么
```

---

## 5. Harness 状态机

```text
idle
  -> receiving_user_input
  -> rule_gate
  -> stage_routing
  -> context_loading
  -> knowledge_retrieval
  -> planning
  -> awaiting_approval
  -> executing
  -> validating
  -> reporting
  -> done
```

失败状态：

```text
blocked_need_user_input
blocked_missing_evidence
blocked_permission_denied
blocked_tool_unavailable
failed_recoverable
failed_terminal
canceled
```

状态必须进入 UI timeline，而不是只写在日志里。

---

## 6. UI 事件流

Harness 应输出结构化 runtime event，供正式对话框渲染。

### 6.1 事件类型

| 事件 | UI 表现 |
---|---|
| thinking_started | 用户选择的模型显示名 + 思考动画；内部 provider 名不进主 UI |
| context_loading | “正在读取项目上下文” |
| file_read | 文件读取卡 / timeline item |
| knowledge_search | 知识库检索卡 |
| plan_created | 计划卡 |
| approval_requested | action preview 卡 |
| tool_call_started | 工具调用卡 |
| tool_call_completed | 工具结果卡 |
| file_changed | diff / created / deleted 通知卡 |
| build_started | 构建卡 |
| build_completed | 构建结果卡 |
| validation_completed | 验证结果卡 |
| blocked | 阻塞卡 |
| error | 错误卡 |
| final_report | 最终 assistant 消息 |

### 6.2 UI 设计要求

- 用户消息和 Agent 回复保持聊天气泡结构。
- Agent 过程用折叠 timeline，不把过程正文平铺成聊天内容。
- thinking 行显示用户选择的模型显示名；`codex_cli`、provider、精确 model id、reasoning effort、raw event 进入高级详情。
- 文件变化必须能展开 diff。
- 工具调用必须显示工具名、状态、耗时、关键参数摘要。
- 错误必须是错误卡，带短错误和展开详情。
- 已完成的回复不能重复触发打字机。
- 当前滚动位置和 conversation index rail 必须准确。


### 6.3 Timeline 降噪规则

- 主气泡只放用户输入和 Agent 最终回复。
- timeline 默认显示 3-5 个关键节点；长过程按阶段聚合。
- file_read、knowledge_search、tool args、raw result 默认折叠，只显示摘要。
- error、blocked、approval_requested、file_changed / diff 默认展开为卡片。
- raw JSON、trace id、provider、token、reasoning effort 只进入高级详情。
- 同类连续事件要合并，例如“读取 12 个文件”显示为一组，而不是刷 12 条噪声。

### 6.4 打字机约束

- 只有当前 streaming assistant message 可以触发打字机。
- 历史消息、已完成消息、重载消息、切换会话后的消息必须静态渲染。
- regenerate 应追加新的 assistant message，不重播旧 assistant message。
- canceled / failed / blocked 消息不伪装成正常流式输出，必须走对应状态卡。

### 6.5 滚动与 conversation index rail 约束

- 用户在底部时，新消息和 streaming 自动跟随底部。
- 用户向上查看历史时，不强制抢滚动到底部。
- streaming 期间 timeline 增长不能造成视窗抖动。
- 点击 index rail 第 N 条必须定位到第 N 条真实消息；如果前序消息尚未加载，必须先加载再定位，不能跳到中间消息。
- 当前视窗所在消息只需要亮灯定位，不需要夸张拉长。

---

## 7. 与现有代码的落点

研发前必须重新读取真实文件，以下只是当前落点建议。

### 7.1 Server

| 模块 | 作用 |
---|---|
| `apps/server/src/agent/routes.ts` | Agent API 入口 |
| `apps/server/src/agent/sessionStore.ts` | 会话读取和消息追加 |
| `apps/server/src/agent/agentRuntimeBridge.ts` | provider 调用层 |
| `apps/server/src/agent/actionExecutor.ts` | action preview 执行基础 |
| `apps/server/src/agent/contextBuilder.ts` | 上下文构建基础 |
| `apps/server/src/agent/contextCompressor.ts` | 上下文压缩基础 |
| `apps/server/src/lib/db.ts` | 当前数据表 |
| `apps/server/src/routes/api.ts` | 项目、资产、MCP、构建 API |

建议新增：

```text
apps/server/src/agent/harness/
  orchestrator.ts
  ruleGate.ts
  stageRouter.ts
  contextLoader.ts
  knowledgeRetriever.ts
  planner.ts
  toolAuthority.ts
  actionPlanner.ts
  evidenceBundle.ts
  validationGate.ts
  reporter.ts
  runtimeEvents.ts
```

具体文件名以研发时现有目录和命名风格为准。

### 7.2 Desktop UI

| 模块 | 作用 |
---|---|
| `apps/desktop/src/features/agent/assistant-ui/Thread.tsx` | 对话渲染 |
| `apps/desktop/src/features/agent/components/AgentProcessTimeline.tsx` | 过程 timeline |
| `apps/desktop/src/features/agent/components/AgentRichParts.tsx` | rich output |
| `apps/desktop/src/features/agent/components/AgentChatUiComponents.tsx` | 通用聊天组件 |
| `apps/desktop/src/features/agent/contracts.ts` | 前后端事件和消息类型 |
| `apps/desktop/src/features/agent/api.ts` | Agent API client |

需要补的 UI：

- runtime event timeline。
- action preview cards。
- diff cards。
- evidence cards。
- blocked / error cards。
- validation result cards。

---

## 8. 数据模型语义

当前已有表：

- `agent_sessions`
- `agent_messages`
- `agent_context_snapshots`
- `agent_conversation_summaries`
- `agent_action_previews`
- `asset_provenance`
- `tasks`
- `generations`

Harness P0 可以先复用这些表，不急着新建大量表。

优先策略：

1. `agent_messages.metadata_json` 暂存 runtime parts / attachments / evidence refs。
2. `agent_action_previews` 承载待确认动作。
3. `agent_context_snapshots` 承载上下文快照。
4. `asset_provenance` 承载资源生成来源。
5. Evidence Bundle 先可存在 metadata 或轻量 JSON 文件，稳定后再考虑专表。

不得在本文档中猜最终字段名。实现前必须读取 `db.ts`、`contracts.ts`、`sessionRepository.ts`。

---

## 9. P0 落地切片

### Slice H0：Harness 文档和边界

验收：

- 有本文档。
- `README-agent-dialogue-doc-pack.md` 收录本文档。
- `task.md` 加入 Harness P0 切片。

### Slice H1：Runtime Event Contract

目标：

- 定义 server -> desktop UI 的事件语义。
- 不先做复杂执行，只让 UI 能稳定展示过程。

验收：

- pending、file_read、tool_call、diff、build、validation、error、final_report 至少有类型定义。
- Debug UI 和正式 Thread 使用同一组件渲染。

### Slice H2：Rule Gate + Stage Router

目标：

- 用户输入先过门禁。
- 输出本轮任务卡。

验收：

- 只读任务不会触发写操作。
- “别改文件”“先看看”“帮我规划”能被正确识别。
- “做原型”“修 bug”“构建预览”“资源生成”能路由到不同阶段。

### Slice H3：Context Loader + Evidence Gate

目标：

- 需要路径、字段、schema、日志时必须先读证据。

验收：

- 提到工具字段时读取当前 tool schema。
- 提到具体文件时读取真实文件。
- 读不到证据时向用户要文件/日志，不继续猜。

### Slice H4：Tool Authority + Action Preview

目标：

- 文件写入、Maker MCP、构建动作先预览。

验收：

- 文件改动显示 diff。
- Maker tool call 显示工具名和参数摘要。
- 用户拒绝后不执行。

### Slice H5：Evidence Bundle + Validation Gate

目标：

- 最终报告带证据。

验收：

- 构建任务必须记录 build evidence。
- 日志任务必须记录 log evidence。
- 没有预览证据时明确写未验证。

### Slice H6：Distilled Knowledge Retrieval

目标：

- 接入 `urhox-distilled-docs` L0 / L1 索引。

验收：

- 知识库结果带路径、标题、reference-only。
- 与当前项目事实冲突时采用当前项目事实。

### Slice H7：Subagent Runner

目标：

- P1 才做。
- 支持探索、日志诊断、审查三类轻量 subagent。

验收：

- subagent 输出结构化 result。
- 主 Agent 只保留摘要和证据引用。
- subagent 不能直接执行副作用动作。

---

## 10. 多 Agent 使用原则

当前产品不应默认启动“完整多 Agent 工作室”。

### 10.1 默认模式

```text
单 Project Game Agent
  + 可选只读 subagent
  + 可选 Reviewer subagent
  + Butler / Asset Sidecar 作为独立入口
```

### 10.2 何时启用 subagent

| 场景 | subagent 类型 |
---|---|
| 大量文件需要盘点 | Explorer |
| 构建日志很长 | Log Diagnoser |
| 修改后需要审查 | Reviewer |
| 资源提示词优化 | Asset Prompt Specialist |
| 知识库资料很多 | Knowledge Scout |

### 10.3 subagent 禁止事项

- 不直接写文件。
- 不直接调用 Maker MCP。
- 不直接提交、发布、推送。
- 不把蒸馏文档当当前项目事实。
- 不把未验证结论写成完成。

---

## 11. 与 Butler 的关系

Harness 是底层执行框架。  
Project Game Agent、Global Butler、Asset Sidecar Butler 都可以复用 Harness 的部分能力。

```text
Project Game Agent
  -> 完整 Harness

Global Butler
  -> Rule Gate
  -> Context Loader
  -> Memory Retriever
  -> Reporter
  -> 默认无项目写权限

Asset Sidecar Butler
  -> Context Loader
  -> Distilled Knowledge Retriever
  -> Tool Authority
  -> Action Preview
  -> Asset provenance
```

---

## 12. 成熟标准

Harness 成熟不是看模型多强，而是看失败时是否可控。

P0 成熟标准：

- 能完成只读问答。
- 能先读证据再计划。
- 能经确认修改一个小文件。
- 能显示 diff。
- 能受控调用 Maker build。
- 能读取日志。
- 能在最终报告里区分已验证和未验证。
- 能把错误显示为错误卡。
- 能取消本轮生成。
- 不重复触发已完成回复的打字机。

P1 成熟标准：

- subagent 可用于探索、日志诊断、审查。
- subagent 不污染主上下文。
- 知识库检索可用。
- action preview 覆盖文件、Maker MCP、构建、资源生成。

P2 成熟标准：

- Progressive Context Loader 稳定。
- Evidence Bundle 可跨会话检索。
- Memory Curator 可治理记忆。
- Plan dependency executor 可执行中型任务。

P3 成熟标准：

- Studio Mode 可选启用。
- 多角色流程、GDD、接口合同、QA、交付门禁可跑完整项目。
- 用户仍能随时看懂和干预。

---

## 13. 风险与反模式

| 反模式 | 风险 | 修正 |
---|---|---|
| 先做 18 个 Agent | UI 和 runtime 都没稳，复杂度爆炸 | P0 单 Agent，P1 subagent |
| 只写提示词 | 无权限、无证据、无验证 | 做 Harness 状态机 |
| 让模型直接拼工具参数 | schema drift 和错误调用 | Tool Authority 读当前 schema |
| 把蒸馏文档当事实 | 生成不适配当前项目的代码 | reference-only + 当前事实优先 |
| build 过了就报告完成 | 功能可能不可玩 | Validation Gate 标明验证等级 |
| 过程平铺到聊天正文 | 用户看不懂对话 | timeline / cards / fold |
| 失败只显示一行 toast | 用户无法恢复 | 错误卡 + 详情 + retry / ask user |

---

## 14. 研发入口

后续开发顺序：

```text
P0-UX Chat Foundation
  -> Harness H1 Runtime Event Contract
  -> H2 Rule Gate + Stage Router
  -> H3 Context Loader + Evidence Gate
  -> H4 Tool Authority + Action Preview
  -> H5 Evidence Bundle + Validation Gate
  -> H6 Distilled Knowledge Retrieval
  -> P1 Subagent Runner
```

研发前必须重新读取：

```text
apps/server/src/lib/db.ts
apps/server/src/agent/routes.ts
apps/server/src/agent/sessionStore.ts
apps/server/src/agent/sessionRepository.ts
apps/server/src/agent/agentRuntimeBridge.ts
apps/server/src/agent/actionExecutor.ts
apps/server/src/agent/contextBuilder.ts
apps/server/src/agent/contextCompressor.ts
apps/server/src/routes/api.ts
apps/desktop/src/features/agent/contracts.ts
apps/desktop/src/features/agent/api.ts
apps/desktop/src/features/agent/assistant-ui/Thread.tsx
apps/desktop/src/features/agent/components/AgentProcessTimeline.tsx
tools.json
```

本文档只定义产品化 Harness 语义，不替真实源码命名字段。

