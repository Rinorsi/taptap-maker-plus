# 07. TTMEvolve 对标调研与可吸收架构补充

生成日期：2026-07-04
本地仓库：`C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\TTMEvolve`
远程仓库：`https://github.com/KingSystemHaiGo/TTMEvolve`
当前检出：`15c342f Maintain GitHub docs and chat surface`

## 0. 结论摘要

TTMEvolve 是一个面向 TapTap Maker 游戏开发的桌面 AI Agent 工作台。它不是普通聊天工具，也不是普通 IDE，而是：

```text
Tauri + React 桌面壳
+ Python App Server
+ TapTap Maker MCP 诊断/连接/工具审计
+ LLM provider 路由
+ Plan-first Agent
+ Runtime evidence
+ Memory / RAG / Learning
+ GoalLoop / 类型化子目标 DAG
```

它和我们当前 TapTap Maker Agent IDE 方向高度相似：都是“游戏开发 Agent IDE / 本地游戏开发驾驶舱”。

但二者侧重点不同：

```text
TTMEvolve：偏 Agent 系统工程底座，强调 runtime、证据、记忆、控制环、发布 gate。
我们这边：偏游戏开发体验产品，强调 vibecoding、对话框、游戏预览、资源生产、项目管家。
```

推荐吸收 TTMEvolve 的后台机制，但不要照搬它的前台复杂度。

---

## 1. TTMEvolve 的项目定位

从 `README.md` 读取到：

- TTMEvolve 是桌面 AI Agent workbench for TapTap Maker game development。
- 组合了 Tauri + React desktop shell、local Python App Server、Maker MCP diagnostics、API-first LLM routing、runtime evidence、memory、learning workflows。
- 声明边界很明确：source-checkpoint readiness 是 ready；signed installer evidence、authenticated Maker remote build smoke、production RAG semantic quality、full publishable release readiness 没有证据时不声明。

这点值得我们吸收：

```text
没有 runtime log，不说运行成功。
没有 schema，不说工具字段正确。
没有预览截图/日志，不说游戏表现正确。
没有构建证据，不说构建完成。
```

---

## 2. 最值得吸收的架构点

### 2.1 Session-scoped Agent Runtime

证据：`docs/architecture/adr-0002-session-scoped-agent-runtime.md`。

TTMEvolve 每个 task session 都从 cloned config 构建一个 session-scoped `TapMakerAgent`。目的是隔离：

```text
LLM provider
ReAct loop
executor
callbacks
memory budget
session state
```

但昂贵共享服务，如 Maker MCP client，不必重复启动。

对我们的建议：

```text
每个 Agent 对话/任务拥有自己的 AgentSessionRuntime。
共享 Maker MCP runtime、项目索引、工具清单、provider 设置。
```

这样可以避免多个任务之间互相污染，同时不浪费本地 runtime。

### 2.2 Modular Monolith + RuntimeEventBus

证据：`docs/architecture/adr-0003-modular-monolith-runtime-event-bus.md`。

TTMEvolve 明确保持桌面模块化单体，不上来做复杂分布式。它用 `RuntimeEventBus` 作为进程内通信主干，让 live cross-layer facts 通过事件观察流动；SQLite 负责 durable replay；SSE 是 UI transport，不是架构事实源。

对我们的建议：

```text
不要让 UI、Agent、Runtime、MCP、日志系统互相直接读状态。
做一个 AgentEventBus / RuntimeEventBus。
```

建议事件：

```text
GoalStarted
RuleDetected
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
MemoryRecalled
MemoryWritten
AssetGenerated
AssetAccepted
```

### 2.3 Evidence Bundle

证据：TTMEvolve 的 README、API 和 ADR 多处引用 runtime evidence bundle，API 里有：

```text
GET /sessions/{id}/evidence?steps=20
```

对我们的建议：

每个 Agent session 完成或阻塞时都生成证据包：

```text
读了哪些文件
用了哪些工具
执行了哪些动作
验证了哪些结果
哪些还没证明
哪些结论来自旧记忆
哪些结论来自当前日志
```

这可以直接压制 AI 谄媚和空泛“已完成”。

### 2.4 Progressive Context Loader

证据：`docs/architecture/adr-0007-progressive-context-loader.md`。

TTMEvolve 不只是“摘要上下文”，而是把上下文拆成 typed fragments：

```text
policy
task
plan
project_rules
tools
memory
trajectory
```

每个 `PromptFragment` 有：

```text
id
role
content
priority
token_estimate
source
full_ref
stub
meta
```

当预算不够时：

1. 高优先级 fragment 必须保留。
2. 低优先级 fragment 先变 stub。
3. stub 还放不下就进入 deferred。
4. 后续需要时通过 `expand_fragment(full_id)` 展开。

对我们的建议：

把当前简单 summary 升级为：

```text
Fragment Loader
- 用户目标 / 本轮限制：priority 10
- AGENTS.md / 项目规则：priority 9
- 当前计划 / action preview：priority 9
- 当前工具 schema：按需加载
- runtime log：tail + error summary
- 历史对话：summary/stub
- 外部调研：source summary
- 旧失败路线：defer 或 drop
```

### 2.5 Plan v2 + ControlLoop

证据：`docs/architecture/adr-0008-plan-v2-cybernetic-control.md`。

TTMEvolve 将 plan v1 的普通步骤升级为 plan v2，支持：

```text
kind: tool | sub_plan | branch | loop
condition
depends_on
expected_evidence
vsm_layer
```

并将 `ControlLoop.verdict == "diverging"` 作为真实控制输入，用于触发 re-plan 或 rescue。

对我们的建议：

先不要照搬 VSM 术语，但可以做更朴素的控制环：

```text
如果连续 N 次同类失败 -> 停止重复尝试
如果验证结果偏离目标 -> re-plan
如果 runtime log 出现新错误 -> 进入 debug
如果工具结果为空但 Agent 继续推进 -> Sentry 阻断
如果用户目标变化 -> 废弃旧 plan
```

### 2.6 Project Introspection Tools

证据：README 和 `docs/API.md`。

TTMEvolve 有 6 个只读项目内省工具：

```text
project.manifest
project.asset_read
project.asset_search
project.code_search
project.preview_capture
project.build_state
```

`post-v1.0.0-slice-2-report.md` 还说明这些工具注册到 executor dynamic-tool path，风险等级 `low`，都是 read-only。

对我们的建议：

第一阶段不要先让 Agent 到处写，先做一组只读工具：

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

这组工具应该成为 Project Game Dev Agent 和 Butler Agent 的共同证据来源。

### 2.7 Skill Packs

证据：README、API、post-v1.0.0 slice report。

TTMEvolve 的 GoalLoop 在 UNDERSTAND 阶段会 recall 相关 skill pack，把项目侧知识注入 context。

对我们的建议：

针对 TapTap Maker / UrhoX 做 skill packs：

```text
TapTap Maker MCP skill pack
UrhoX Lua skill pack
serverCloud / 多人 skill pack
NanoVG / UI skill pack
资源打包 skill pack
构建/预览/日志 skill pack
资产生产 skill pack
```

### 2.8 Typed sub-goal DAG

证据：README 和 post-v1.0.0 slice report。

TTMEvolve 将一个 goal 拆成 typed sub-goals：

```text
code
asset
scene
audio
test
integration
```

对我们的建议：

把“智能体集群”产品化为后台 typed goal DAG，而不是前台多 Agent 聊天室。

例如用户说“做一个 Boss”：

```text
code：Boss AI 行为
asset：Boss 贴图/模型
audio：攻击音效
scene：放入关卡
test：构建和预览验证
integration：整合检查
```

前台只显示：

```text
AI 正在并行处理：脚本 / 资源 / 场景 / 测试
```

### 2.9 Feature / Ticket 状态机

证据：README、API、post-v1.0.0 slice report。

TTMEvolve 有 append-only feature ledger：

```text
proposed -> approved -> in_progress -> blocked -> shipped -> deprecated
```

并可维护 `docs/progress.md` / `docs/sprint-board.md`。

对我们的建议：

后续可给游戏功能建立轻量状态：

```text
想法
已确认
开发中
阻塞
可试玩
已完成
废弃
```

不要第一阶段就做完整项目管理，但可以在 Agent memory 里预留字段。

### 2.10 Feature Flags + 默认关闭

证据：`docs/feature-flags.md`。

TTMEvolve 对高级能力全部 feature-flagged，例如：

```text
memory.graph.enabled=false
memory.bayes.enabled=false
loader.enabled=false
plan.v2_enabled=false
vsm.enabled=false
runtime.errors.enabled=false
homeostasis.enabled=false
thought_chain.strict=false
```

对我们的建议：

我们文档里的高级能力也应默认关闭，逐步启用：

```text
agent.memory.graph.enabled=false
agent.context.loader.enabled=false
agent.goalDag.enabled=false
agent.butler.enabled=false
agent.assetMemory.enabled=false
agent.runtimeEvents.enabled=true
agent.actionPreview.required=true
```

---

## 3. 对我们现有文档包的修正

### 3.1 之前文档里“摘要/压缩”还不够成熟

需要升级为：

```text
Context Summary -> Progressive Context Loader
```

核心不是“压缩为一段摘要”，而是：

```text
typed fragments
priority
token_estimate
stub
deferred
expand on demand
```

### 3.2 “智能体集群”应转成 typed sub-goal DAG

不要在前台显示多个 Agent 角色争论。后台可以拆：

```text
code / asset / scene / audio / test / integration
```

这比“程序 Agent、美术 Agent、QA Agent”更贴近游戏开发任务。

### 3.3 “快捷管家”应有只读项目内省工具

快捷管家默认不改项目，但可以通过只读工具回答：

```text
这个项目有哪些脚本？
上次构建状态是什么？
这个资源是否存在？
上次预览截图是什么？
哪个 Agent 对话提过这个功能？
```

### 3.4 “证据包”应成为最终报告的一等对象

每次完成时不只说“完成了”，而是输出：

```text
结果
证据包
验证状态
未证明项
下一步
```

---

## 4. 不建议照搬的部分

1. 不建议把 VSM / cybernetic / posterior / graph recall 等术语展示给普通用户。
2. 不建议第一版就做 Bayesian memory scoring。
3. 不建议第一版做完整 graph RAG。
4. 不建议把 feature/ticket 系统前置到 vibecoding 主流程。
5. 不建议让 docs/progress.md 和 sprint-board 自动污染真实项目，必须有 artifact root 隔离。
6. 不建议把复杂 release gates 当成普通用户必须理解的内容。

---

## 5. 推荐吸收优先级

### P0：立即吸收

```text
Evidence Bundle
Project Introspection Tools
RuntimeEventBus / AgentEventBus
Session-scoped runtime
Action Preview + Approval
声明边界：未验证/部分验证/已验证
```

### P1：很快吸收

```text
Progressive Context Loader
Skill Packs
Goal typed decomposition
Runtime error structured log
Homeostasis stuck detection
```

### P2：后续吸收

```text
Graph memory
Bayesian memory scoring
Plan v2 branch/loop/sub_plan
Feature / Ticket ledger
Release gates
```

---

## 6. 对我们架构的更新建议

最终后台架构建议改成：

```text
UI Layer
  - Game Workspace
  - Butler Hub
  - Asset Studio

Conversation Layer
  - Rule Gate
  - Mode Router
  - Command Router
  - Mention Resolver

Context Layer
  - Progressive Context Loader
  - Project Introspection Tools
  - Memory Retrieval
  - Skill Pack Recall

Planning Layer
  - Plan First
  - Typed Sub-goal DAG
  - Action Preview

Execution Layer
  - File Service
  - Maker MCP Adapter
  - Build / Preview / Runtime Logs

Control Layer
  - Sentry
  - Homeostasis / Stuck Detection
  - Re-plan / Rescue

Evidence Layer
  - RuntimeEventBus
  - Evidence Bundle
  - Session Replay
  - Validation Records

Memory Layer
  - User Preference Memory
  - Project Memory
  - Asset Provenance Memory
  - Cross-Agent Recall
```

---

## 7. 结论

TTMEvolve 证明了一个方向：游戏开发 Agent IDE 不能只是聊天框，必须有 runtime evidence、事件总线、项目内省、计划审批、上下文加载、记忆治理和目标拆分。

但我们的前台仍应坚持更轻：

```text
一个对话框
一个游戏预览框
少量状态条
必要确认卡
快捷管家入口
```

真正复杂的 TTMEvolve 机制应作为后台能力，而不是直接暴露给 vibecoding 用户。

---

## 8. 第五轮补充：TTMEvolve 与本项目边界再裁剪

TTMEvolve 提供的是系统工程底座，本项目第一阶段要裁剪成更贴近 Maker Plus 的产品闭环。

### 8.1 立即吸收

```text
Session-scoped runtime：每个对话/任务隔离状态。
RuntimeEventBus：工具、日志、验证、预览状态事件化。
Evidence Bundle：最终报告必须带证据。
Project Introspection：先只读看项目，再计划和行动。
Progressive Context Loader：长上下文 fragment 化，按需展开。
Feature flags：高级能力默认关闭。
```

### 8.2 暂不吸收

```text
完整 graph memory
Bayesian scoring
完整 VSM 自动控制
Plan v2 branch/loop/sub_plan 全量执行
成熟隔离式 multi-agent scheduling
```

### 8.3 本项目自己的强化点

TTMEvolve 的重点是 Agent runtime；本项目必须额外强化：

```text
Maker MCP tool authority
Maker 构建/预览闭环
资源生成侧栏管家
asset provenance 到项目接入
vibecoding 低术语 UI
```

这部分不能照搬通用 coding agent，需要按 TapTap Maker 的项目、资源、构建、预览链路定制。
