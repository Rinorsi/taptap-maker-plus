# 10. 深度质检、搜索提纯与定制目标

生成日期：2026-07-04  
目标：对前面所有方向做一次反向审视，避免“看起来高级但研发失败率高”的设计。

---

## 0. 最终定制目标

本项目第一阶段应定义为：

```text
Maker-bound Chat-first Stage-aware Single Agent Game IDE
```

中文描述：

```text
深度绑定 TapTap Maker MCP 的单项目游戏开发 Agent IDE，
带一个跨项目快捷管家，
带一个资源生成侧栏管家，
后台允许 subagent 做局部任务，
但不把完整多 Agent 工作室作为第一阶段目标。
```

这比“智能体集群 IDE”更适合当前阶段。

---

## 1. 方向审视结论

### 1.1 “多 Agent”不是当前最优先

外部产品和本地资料都证明 subagent 有价值，但也有成本：

- 它会消耗更多 token。
- 它会引入上下文同步和结果验收问题。
- 多个写任务并行会增加冲突。
- 游戏项目还需要构建、预览、资源接入，不只是代码 diff。

因此当前策略：

```text
只在“读多、噪声多、可并行、可验收”的任务上用 subagent。
```

P0 不做完整多部门常驻 Agent。

### 1.2 “模式”不应变成用户负担

用户提出的计划模式、询问模式、搜索模式、目标模式都可以作为后台状态，但不适合全部暴露给 vibecoding 用户。

最终提纯：

```text
用户态：问一下 / 先规划 / 开始制作 / 修问题 / 构建预览 / 生成素材
后台态：route / gate / evidence / action / validate / report
```

搜索不是模式，是工具门禁；目标不是模式，是任务状态；询问不是模式，是 clarity gate 的结果。

### 1.3 Maker MCP 是架构中心，不是工具附属

如果 Maker MCP 只是“Agent 可用工具之一”，架构会变成通用 IDE。  
正确做法是把 Maker MCP 作为游戏开发链路的权威执行层：

```text
创建/扫描项目
启动项目 MCP runtime
读取工具 schema
生成资源
查询生成任务
构建当前目录
读取状态
刷新预览
资产 provenance
```

Agent 只是决策和编排层，不能绕开 Maker runtime。

### 1.4 快捷管家与项目 Agent 必须分权

如果 Butler 可以直接改项目，跨项目记忆会污染当前项目。  
如果 Project Agent 可以随便读全局记忆，用户隐私和上下文质量会变差。

最终边界：

```text
Butler：跨项目只读、方向判断、资料检索、任务路由。
Project Agent：绑定单项目、可修改、可构建、可预览。
Asset Sidecar：资源方向与提示词，生成前确认，接入时转项目 Agent。
```

### 1.5 资源侧栏管家是高价值 P0/P1

资源生成是 Maker IDE 的核心差异点。普通 coding agent 没有这个业务重心。

资源侧栏管家的价值：

1. 避免用户写不出好 prompt。
2. 避免生成不适合游戏风格的素材。
3. 避免重复生成已有资产。
4. 让生成结果自动变成可追踪资产。
5. 把“资源生产”和“项目接入”分成两个可控阶段。

---

## 2. 风险审计

| 风险 | 触发方式 | 处理方式 |
|---|---|---|
| Agent 谄媚 | 用户说“应该是这样”，Agent 不核对文件就照做 | Rule Gate 强制读证据；无法验证就问用户 |
| schema 漂移 | 工具字段从记忆或网页推断 | Tool schema resolver 只读本地 `tools.json` 和运行时工具列表 |
| build-only 误判 | 构建成功就说功能完成 | Validation Gate 要求日志/预览/玩家视角证据 |
| 记忆污染 | 把旧项目经验写成全局真理 | Memory Curator 分层、来源、时效、撤销 |
| Token 浪费 | 把所有日志、搜索结果、历史对话塞给主 Agent | Progressive Context Loader + subagent 摘要回传 |
| 权限绕过 | 模型直接拼 API 或 Maker tool JSON | 所有副作用都走 action preview |
| 资源浪费 | 资源生成侧栏直接调用付费工具 | 额度动作确认卡 |
| 用户认知负担 | 暴露 cwd、worktree、PR、subagent | 默认 UI 翻译为项目、恢复点、后台检查、任务进度 |
| 并行写冲突 | 多个 subagent 同时改相同文件 | P1 只允许 disjoint write scope；主 Agent 合并验收 |
| 管家越权 | Butler 直接修改项目或消耗额度 | Butler 默认只读，必须转交 Project Agent |

---

## 3. 质量门禁

### Gate A：事实读取完成

进入计划前必须证明：

- 当前项目已绑定。
- 相关项目文件已读。
- 相关工具 schema 已读。
- 相关日志/构建状态已读。
- 如果需要联网，来源链接已记录。

不通过：只能问用户或继续读取，不能执行。

### Gate B：计划和接口合同完成

进入修改前必须证明：

- 要改什么文件/资产。
- 为什么要改。
- 如何验证。
- 风险是什么。
- 回滚点是什么。
- 涉及多模块时有 interface-contract。

不通过：只能出计划卡，不能写文件。

### Gate C：执行有证据

执行后必须证明：

- 文件 diff 或资产变更存在。
- Maker tool call 有输入输出记录。
- 资源生成结果有路径和 provenance。
- 构建/预览动作有时间和结果。

不通过：不能说完成。

### Gate D：功能验证通过

交付前必须证明：

- 构建通过或明确说明构建未验证。
- 日志无目标相关错误，或错误已列出。
- 预览刷新或截图/用户可见证据存在。
- 核心功能验收点逐条检查。

不通过：只能说“已实现但未验证”或“阻塞”。

---

## 4. 对现有文档包的修正

### 修正 1：把 “P1 后台多 Agent” 改成 “P1 subagent runner”

原方向容易让研发直接做完整 Agent 集群。现在应改成：

```text
P1 只做 subagent runner，且只做局部任务。
```

### 修正 2：把 “目标模式” 改成 “任务目标状态”

目标应由 orchestrator 管理：

```text
goal -> plan -> action -> evidence -> validation -> next
```

不需要给普通用户一个单独“目标模式”概念。

### 修正 3：把 “搜索模式” 改成 “Research Gate”

搜索是条件触发：

- 最新产品/官方文档/价格/SDK/政策：联网。
- 本地 schema/路径/日志：读本地。
- 两者冲突：本地 Maker schema 优先。

### 修正 4：资源管家提升优先级

资源侧栏管家不是 P3。它应该进入 P0/P1，因为资源生成是本项目区别于通用 coding IDE 的核心能力。

### 修正 5：Maker MCP 绑定写入所有 action

文件、构建、资源、预览都要体现 Maker 边界，不要写成通用 IDE action。

---

## 5. 外部资料提纯

| 来源 | 可吸收 | 不直接照搬 |
|---|---|---|
| Cursor Agent / Plan Mode | 计划先行、工具调用、checkpoints、subagent 隔离上下文 | 不把开发者术语全暴露给游戏用户 |
| Claude Code | `/` 命令、permissions、CLAUDE.md/auto memory、subagent 独立上下文 | 不让用户配置复杂权限规则 |
| Codex | AGENTS.md、MCP、subagent、permissions、memories、slash commands | 不把 cwd/worktree/fork/PR 当主 UI |
| Windsurf / Devin Cascade | Write/Chat 两种心智、Memories/Rules/Workflows/Skills 分层 | 不让“自动执行”绕过 Maker 额度确认 |
| VS Code / Copilot | checkpoints / restore 工作区状态 | 不以代码 diff 替代游戏预览验收 |
| TTMEvolve | Session-scoped runtime、RuntimeEventBus、Evidence Bundle、Progressive Context Loader、Project Introspection | 不第一阶段做完整 graph memory / VSM / full Plan v2 |
| multi-agent-game-studio | progress、interface-contract、decisions、Gate 4 运行验证、subagent prompt 七要素 | 不第一阶段强制完整多部门门禁流程 |



---

## 6. P0-UX 基础聊天体验质检

本轮补充 `14-p0-ux-chat-foundation-and-attachment-roadmap.md` 后，第一阶段必须再前移一步：

```text
先做基础聊天体验，再做 Agent Orchestrator 和 Maker MCP 能力。
```

原因：

- 用户每天最高频使用的是输入框、消息、附件、会话切换，而不是后端架构名词。
- 如果消息不能编辑、重发、复制、上传、粘贴图片和文档，Agent 能力越强，用户越难稳定使用。
- 资源侧栏管家和游戏开发 Agent 都依赖附件：截图、日志、资源图、策划文档、PDF、zip 都要进入上下文或证据链。

当前代码证据显示：

- 会话、新建、重命名、归档、文本发送已有基础。
- `Thread.tsx` 有复制、编辑、重新生成、停止生成等 UI 原语。
- 但单条消息编辑持久化、重试、附件表、附件上传 API、粘贴图片/文件、附件进入上下文仍需补齐。

因此第一阶段目标从：

```text
Maker-bound Chat-first Stage-aware Single Agent + Butler P0
```

进一步修订为：

```text
Maker-bound Chat-first Stage-aware Single Agent + Butler P0
```

Chat-first 的含义：

```text
先把聊天壳做顺：会话、消息动作、附件、粘贴、错误状态、项目身份。
再做 Agent 决策、Maker 工具、知识库和 subagent。
```

---

## 7. 游戏研发方向补充质检

### 6.1 研发帮助必须覆盖“阶段”，不是只覆盖“工具”

新增文档 `11-game-development-stage-assistance-and-product-knowledge.md` 后，第一阶段目标应从“会写代码的 Agent”收紧为：

```text
能判断当前处于 Concept / Prototype / Vertical Slice / Production / QA / Release 中的哪一类任务，
并按阶段要求读取证据、给出门禁、执行动作、验证结果。
```

如果没有阶段判断，Agent 会出现两种错误：

- 原型阶段过度工程化，浪费 token 和时间。
- 垂直切片或发布阶段只改代码，不检查 UI、资源、音频、构建、预览和发布材料。

### 6.2 `urhox-distilled-docs` 是初始知识库，不是当前项目事实

新增文档 `12-urhox-distilled-knowledge-base-plan.md` 明确了知识源优先级。质检结论：

```text
当前项目文件 / tools.json / runtime 日志 / LSP 或引擎定义
  > urhox-distilled-docs
  > 外部通用资料
```

因此后续实现知识库检索时，必须在检索结果中带来源与 reference-only 标记。不能因为蒸馏文档写过某个 API 或某种架构，就直接生成当前项目代码。

### 6.3 游戏架构应先做守卫，不先做大框架生成器

新增文档 `13-game-architecture-patterns-for-maker-agent.md` 的质检结论：

```text
P0 做架构守卫：game loop、资源、事件、存档、UI、server-authority。
不做完整 ECS、rollback netcode、热更新平台、可视化行为树、完整多 Agent studio。
```

这更符合当前项目：先提高成功率和稳定性，再提高自动化程度。

### 6.4 幻海航迹证明 Agent 需要同时理解玩法、UI、资源、性能和发布

本轮读取 `G:\TapTap_Maker\Azure Mirage` 的项目配置、架构文档、路线图、TideClaim 模块文档，并查看本地截图。质检结论：

- 真实 Maker 游戏的核心工作不是单一代码任务。
- `幻海航迹` 同时涉及竖屏 UI、3D 船只展示、NanoVG HUD、TideClaim 规则、资源生命周期、多人迁移、发布材料。
- Agent IDE 必须围绕“项目可玩、可构建、可预览、可发布”设计，而不是围绕“模型能改文件”设计。

### 6.5 本轮新增后的第一阶段目标修订

第一阶段目标应更新为：

```text
Maker-bound Chat-first Stage-aware Single Agent + Butler P0
```

比原来的 `Maker-bound Single Agent + Butler P0` 多两个关键要求：

```text
Chat-first：先把会话、消息动作、附件、错误态和项目身份做顺。
Stage-aware：对话、计划、执行、验证都要知道当前游戏研发阶段。
```

---

## 8. 第一阶段研发目标

```text
目标名：Maker-bound Chat-first Stage-aware Single Agent + Butler P0

交付结果：
1. 基础聊天体验先可用：会话切换/重命名/归档、消息复制/编辑/重发/重试、上传/拖拽/粘贴附件、项目身份显示。
2. 项目 Agent 能绑定单个 Maker 项目完成问答、阶段判断、计划、受控文件修改、构建、预览、日志读取、验证报告。
3. 快捷管家能跨项目、跨对话、跨记忆找信息和判断方向，但默认不改项目。
4. 资源侧栏管家能判断素材方向、优化 prompt、检索本地资产/互联网信息，并在确认后走 Maker MCP 生成资源。
5. UrhoX / YogaUI / NanoVG / 游戏架构知识库能作为参考资料进入计划和审查，但不覆盖当前项目事实。
6. 所有副作用动作都有 action preview。
7. 所有交付回答都有 Evidence Bundle。
```

不属于第一阶段：

```text
完整多部门游戏工作室
自动多 Agent 集群
完整 graph memory
完整 VSM 自动控制
复杂云端 PR/分支工作流
插件市场
```

---

## 9. 研发启动检查表

开始写代码前，必须满足：

- 待复核： 重新读取本轮列出的真实文件。
- 待复核： 确认当前分支和未提交改动，不覆盖他人修改。
- 待复核： 确认 `tools.json` 当前工具 schema。
- 待复核： 确认 `AgentActionKind` 当前列表。
- 待复核： 确认 `AgentMode` 当前列表。
- 待复核： 确认 `agent_messages.metadata_json` 当前结构与使用方式。
- 待复核： 确认资产接口和文件服务路径安全逻辑。
- 待复核： 先做 P0-UX 与 P0-L Harness Runtime Event Contract，再做 P0-A 到 P0-G、P0-J/P0-K/P0-M，不跳到 Studio Mode。
- 待复核： 每完成一个 P0 任务，只更新 `task.md` 的勾选状态。

---

## 10. 最后判断

可以着手研发，但研发范围必须收窄为：

```text
P0：P0-UX 基础聊天体验 + P0-L Harness Runtime Event Contract + 对话控制器 + Stage Router + Project Introspection + Action Preview 扩展 + Maker Tool Authority + Evidence Bundle + 游戏架构守卫
P0/P1：快捷管家 + 资源侧栏管家
P1：subagent runner
P3：完整工作室模式
```

如果研发一开始就做完整 multi-agent game studio，会导致：

1. UI 复杂度过高。
2. token 成本过高。
3. 用户理解成本过高。
4. Maker MCP 权限边界被稀释。
5. 构建/预览/资源接入验证被多 Agent 编排复杂度掩盖。

因此第一阶段应以“成功率、证据链、节省 token、低用户负担”为核心。
