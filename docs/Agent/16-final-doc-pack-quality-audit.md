# 16. Agent 文档包最终质检、方向整合与下一步执行口径

生成日期：2026-07-05  
目标代码库：`G:\TapTap_Maker\MCP`

---

## 0. 本轮质检范围

本轮不是继续扩展方案，而是做收口审查：

1. 搜索并复核 `docs/Agent/*.md` 与 `docs/archive/super-ai-game-ide-zh-CN/*.md`。
2. 用本机 skill 做三轮视角审查：
   - `grill-with-docs`：查术语、路线、阶段是否互相打架。
   - `ui-ux-pro-max`：查交互是否符合 Agent IDE / 聊天产品常识。
   - `improve-codebase-architecture`：查 Harness、provider、UI、工具权限是否形成清晰 Module / Interface / Seam / Adapter。
3. 对照本地参考：
   - `.agents/references/assistant-ui`
   - `.agents/references/pi`
   - `.agents/references/open-canvas`
   - `urhox-distilled-docs`
4. 做了一轮外部资料复核：
   - assistant-ui ExternalStoreRuntime
   - Claude Code subagents
   - Codex AGENTS.md / MCP / Subagents / Customization
5. 开了两个只读子审查：
   - 文档一致性 / 路线漂移审查。
   - UI/Agent IDE 交互逻辑审查。
6. 子审查结论已并入：Pi-only 历史路线标记、目标名统一、模型显示名规则、timeline 降噪、滚动 rail、历史消息不重播打字机、`14` 旧快照说明。

本轮没有改业务代码，只修正文档漂移并新增本审计文档。

---

## 1. 最终判断

方向是正确的，但必须按下面这个顺序执行：

```text
P0-UX Chat Foundation
  -> P0-L Maker Agent Harness / Runtime Event Contract
  -> P0-A Dialogue Orchestrator
  -> P0-B Project Introspection
  -> P0-C Action Preview 与权限
  -> P0-D Maker MCP Tool Authority
  -> P0-E 文件服务
  -> P0-F 构建、预览、日志验证
  -> P0-G Evidence Bundle
  -> P0-J Game Stage Router
  -> P0-K UrhoX Knowledge Base Index
  -> P0-M Game Architecture Guard
  -> P1 subagent runner
  -> P3 Studio Mode
```

第一阶段目标统一为：

```text
Maker-bound Chat-first Stage-aware Single Agent + Butler P0
```

含义：

- Chat-first：先把正式对话框做到能用、顺手、可恢复，不先堆复杂工作室。
- Maker-bound：围绕当前 TapTap Maker 项目、预览、构建、日志、资源工作流。
- Stage-aware：知道 Concept / Prototype / Vertical Slice / Production / QA / Release 等游戏研发阶段。
- Single Agent：默认前台是一个 Project Game Agent，不把多 Agent 工作室作为默认 UI。
- Butler P0：快捷管家和资源侧栏管家是入口，但默认不直接写项目。

---

## 2. 已发现并修正的文档漂移

### 2.1 Pi-only 旧路线已标为历史

发现：

- `docs/archive/super-ai-game-ide-zh-CN/agent-architecture-plan.md` 仍把 `PiRuntimeBridge` 写成当前主线。
- `docs/archive/super-ai-game-ide-zh-CN/open-questions.md` 仍写“Pi 作为唯一 Agent runtime 主线”。

处理：

- 已在 `agent-architecture-plan.md` 顶部标注为历史路线文档。
- 已在 `open-questions.md` 顶部标注旧答案已过期。
- 当前主线改为：Chat-first P0-UX、Maker Agent Harness、provider 解耦，Codex CLI / OpenAI-compatible / Anthropic 只作为模型执行层。

结论：

Pi 仍可作为 harness、provider 抽象、coding-agent 测试方式的参考，但不再作为唯一 runtime 主线。

### 2.2 第一阶段目标名已统一

发现：

- 部分文档仍写 `Maker-bound Single Agent + Butler P0` 或 `Maker-bound Stage-aware Single Agent + Butler P0`。
- 这些表达会削弱 P0-UX 的前置优先级。

处理：

- `README-agent-dialogue-doc-pack.md`
- `01-agent-dialogue-workflow-report.md`
- `10-quality-audit-and-customized-target.md`

已统一到：

```text
Maker-bound Chat-first Stage-aware Single Agent + Butler P0
```

### 2.3 P0-L / P0-M 编号已同步

发现：

- 新增 Harness 后，原 `P0-L 游戏架构 P0 守卫` 被顺延。

处理：

- `task.md` 已把 Harness 定为 `P0-L`。
- 游戏架构守卫顺延为 `P0-M`。
- `README` 与 `10` 中的下一步顺序已同步。

### 2.4 Studio Mode 边界已补清

发现：

- `09` 的长期工作流段落里有 `Studio Mode`，容易被误解为 P1 的默认范围。

处理：

- 已补充：Studio Mode 是 P3 可选入口，不属于 P1 subagent runner 默认范围。

---

## 3. 文档架构是否正确

### 3.1 正确点

文档包现在有一个可执行主入口：

```text
README-agent-dialogue-doc-pack.md
  -> task.md
  -> 14-p0-ux-chat-foundation-and-attachment-roadmap.md
  -> 15-maker-agent-harness-design.md
  -> 本文件 16-final-doc-pack-quality-audit.md
```

这个结构比“每次读 15 份长文”更合理。

推荐后续新线程只读：

```text
README -> 09 -> 14 -> 15 -> 16
```

只有涉及具体领域时再补读：

```text
游戏阶段 / 产品知识：11
UrhoX 蒸馏知识库：12
游戏架构守卫：13
旧路线与背景：01 / 03 / 04 / 05 / 06 / 07 / 08 / 10
```

### 3.2 仍然偏厚的地方

文档数量多，风险不是方向错，而是新线程被文档量拖慢。

处理口径：

- `README` 是路由页。
- `09` 是任务真相。
- `14` 是聊天基础体验路线图；当前实现状态以 `09` 为准。
- `15` 是 Harness 语义。
- `16` 是最终质检和纠偏。

其他文档是背景资料，不要求每个开发切片全读。

---

## 4. 架构审查：Harness 是否把事情复杂化

结论：Harness 必须做，但 P0 只能先做最小闭环。

### 4.1 Harness 是深 Module

按 `improve-codebase-architecture` 的语言：

- Module：Maker Agent Harness。
- Interface：单轮 turn 输入、runtime events、assistant message、action previews、evidence bundle、session update。
- Implementation：Rule Gate、Stage Router、Context Loader、Tool Authority、Action Preview、Validation Gate、Reporter。
- Seam：server agent runtime 和 desktop UI timeline 之间的 Runtime Event Contract。
- Adapter：Codex CLI、OpenAI-compatible、Anthropic、后续 Pi 或其他 provider。

这个 Module 有深度，因为它把很多复杂行为收在一个小 Interface 后面：

```text
用户消息 + 当前项目 + 附件 + runtime 设置
  -> Harness turn
  -> 消息 / timeline / action preview / evidence / 状态
```

如果删掉 Harness，复杂度不会消失，只会散落到：

- `Thread.tsx`
- `sessionStore.ts`
- provider bridge
- action executor
- Maker tool call
- build/log API
- 文案 prompt

所以 Harness 不是过度设计，是真正需要的中心执行外壳。

### 4.2 P0 不能一次做完整 Harness

P0 只做：

```text
Runtime Event Contract
turn 状态机
error taxonomy
timeline 映射
Action Preview 最小文件/Maker tool/build 三类
Evidence Bundle 最小证据引用
```

先不要做：

- 全量多 Agent 工作室。
- 自动项目大脑全索引。
- 完整 Plan dependency executor。
- 所有知识库 embedding。
- 所有文件/资源操作类型。
- Agent 自己决定发布、推送、删除高风险资源。

---

## 5. UI/UX 交互逻辑审查

### 5.1 正确交互层级

正式聊天页应该是：

```text
用户气泡：用户说了什么
Agent 气泡：最终回答
Agent 过程：折叠 timeline / cards
```

不能把过程平铺成一坨 assistant 文本。

正确结构：

```text
你：帮我修这个报错
Agent：
  [模型显示名 + 思考中动画]
  [读取文件 card]
  [工具调用 card]
  [文件修改 diff card]
  [构建 / 日志 / 验证 card]
  最终回复气泡：已修复什么、验证到哪、未验证什么
```

### 5.2 必须保留的正式 UI 类型

P0 正式 UI 至少要覆盖：

- 用户消息气泡。
- Agent 最终消息气泡。
- thinking 状态，显示用户选择的模型显示名，不显示 `codex_cli` 这类内部 provider 名。
- runtime status row。
- timeline item。
- 文件读取卡。
- 工具调用卡。
- 命令执行卡。
- 文件创建 / 修改 / 删除卡。
- diff 展开卡。
- 构建结果卡。
- 验证结果卡。
- 错误卡：短错误 + 展开详情 + retry / ask user。
- 阻塞卡：缺证据、缺权限、工具不可用。
- 附件卡：图片缩略图、文本预览、二进制文件名/大小/类型。
- 最终 Evidence Summary。

### 5.3 已明确的 UI 反模式

不要做：

- 已完成消息重新播放打字机。
- Agent 过程直接混进正文。
- 把错误当普通 assistant 文本。
- 只显示转圈，不显示正在读什么、调用什么、卡在哪。
- 把 cwd、worktree、PR、subagent、token 等开发者概念直接暴露给普通游戏用户。
- 多 Agent 名单常驻在前台。
- 图片附件做过度设计；P0 只要像聊天软件一样可见缩略图，点开查看。

### 5.4 Timeline 降噪规则

必须避免把 timeline 做成日志流。正式 UI 规则：

- 主气泡只放最终回复。
- timeline 默认露 3-5 个关键节点。
- 读文件、检索、工具参数默认折叠。
- error / approval / diff 默认展开。
- raw JSON 只进高级详情。

### 5.5 滚动与索引 rail

文档方向正确：conversation index rail 必须准确。

验收要求应继续保持：

- 点击第 1 条就跳第 1 条，不能因虚拟列表加载缺口跳到第 37 条。
- 当前视窗所在消息要亮灯。
- 不需要把当前项拉长到影响视觉，只要明确定位。
- 新消息出现时，时间线预览跟随最新消息，除非用户手动停留在历史位置。

### 5.6 历史消息打字机约束

只有当前 streaming message 可以打字机。历史消息、已完成消息、会话切换后重载出的消息都必须静态渲染；重新生成应追加新 assistant message，不重播旧消息。

---

## 6. 外部资料复核结论

### 6.1 assistant-ui

assistant-ui 的 ExternalStoreRuntime 适合当前项目，因为本项目已经有自己的 session/message/persistence。外部文档说明它让应用自己持有 messages 和 callbacks，UI 能力根据 callbacks 开启。

落地判断：

- 当前方向使用 assistant-ui 做 GUI baseline 是正确的。
- 但正式消息状态、持久化、runtime events 仍应由本项目 store / API 管，不应让 UI runtime 接管业务真相。

参考：`https://www.assistant-ui.com/docs/runtimes/custom/external-store`

### 6.2 Claude Code subagents

Claude Code 官方文档把 subagent 定位为：当搜索结果、日志、文件内容会污染主对话时，用独立上下文执行并返回摘要。

落地判断：

- 我们把 subagent 放到 P1，而不是 P0 默认入口，是正确的。
- P1 subagent 适合 Explorer、Log Diagnoser、Reviewer、Knowledge Scout。
- subagent 不应直接写文件、调用 Maker MCP、提交、发布。

参考：`https://docs.anthropic.com/en/docs/claude-code/sub-agents`

### 6.3 Codex

Codex 文档方向与当前计划一致：

- AGENTS.md 用于项目规则。
- MCP 连接外部工具和上下文。
- Subagents 只在明确要求时生成，并消耗更多 token。
- 自定义能力由 AGENTS.md、memories、skills、MCP、subagents 组合，不是互相替代。

落地判断：

- `AGENTS.md` / 项目规则应进入 Context Loader。
- MCP 工具必须经过 Tool Authority。
- subagent 只作为并行局部任务，不作为默认 UI。

参考：

- `https://developers.openai.com/codex/guides/agents-md`
- `https://developers.openai.com/codex/mcp`
- `https://developers.openai.com/codex/subagents`
- `https://developers.openai.com/codex/concepts/customization`

### 6.4 Pi 本地参考

本地 `.agents/references/pi/AGENTS.md` 里明确：coding-agent 测试套件使用 `test/suite/harness.ts` 和 faux provider，不使用真实 provider API、key、付费 token。

落地判断：

- Pi 适合作为 Harness / faux provider / coding-agent 测试理念参考。
- 不适合作为当前唯一 runtime 主线。

---

## 7. 是否存在左右脑互搏

修正后，核心路线已统一：

```text
默认前台：单 Project Game Agent + 聊天气泡 + 过程 timeline
默认后端：Harness 执行外壳 + provider 解耦 + Tool Authority + Evidence / Validation
知识库：reference-only
subagent：P1 局部任务
Studio Mode：P3 可选入口
```

仍需注意的残留风险：

1. 旧文档中仍保留大量 Pi / Mastra / Hermes 历史内容。已加历史标记，但不要让新线程把它们当当前任务入口。
2. `02-built-in-prompts.md` 里还有很多 prompt 级模块名，研发时不能直接照搬成文件名或字段名。
3. `03`、`04` 是接入设想，不是当前代码事实。具体字段必须重新读源码。
4. `14` 的验收表是目标表，不等于每项已经完成。当前进度以 `09` 为准。

---

## 8. 是否把简单事情复杂化

目前最容易过度复杂化的是三件事：

### 8.1 多 Agent 工作室

结论：不要先做。

原因：

- 用户真正需要先看到聊天页顺、错误清晰、文件改动能看懂、构建验证有证据。
- 多 Agent 常驻只会放大 UI 噪声和状态管理复杂度。

### 8.2 知识库 / RAG / 项目大脑

结论：P0 只做 reference-only 检索和来源标记。

不要先做全量 embedding、长期记忆治理、跨项目自动归因。

### 8.3 完整 Harness

结论：做 Harness 的最小 runtime event contract，不先做所有 gate。

第一刀只要让正式聊天框能稳定显示：

```text
thinking -> read file -> tool call -> diff -> build -> validation -> final / error
```

---

## 9. 下一步执行顺序

### Step 1：锁定文档入口

新线程提示词只要求先读：

```text
docs/Agent/README-agent-dialogue-doc-pack.md
docs/Agent/task.md
docs/Agent/14-p0-ux-chat-foundation-and-attachment-roadmap.md
docs/Agent/15-maker-agent-harness-design.md
docs/Agent/16-final-doc-pack-quality-audit.md
```

### Step 2：做 Runtime Event Contract

最小类型语义：

```text
thinking_started
context_loading
file_read
tool_call_started
tool_call_completed
file_changed
build_started
build_completed
validation_completed
blocked
error
final_report
```

验收：

- Debug UI 和正式 Thread 共用组件。
- 已完成消息不重播打字机。
- 错误走错误卡。
- 文件变化能显示 diff / created / deleted。

### Step 3：正式聊天页接 timeline

优先文件需研发前复核：

```text
apps/desktop/src/features/agent/assistant-ui/Thread.tsx
apps/desktop/src/features/agent/components/AgentProcessTimeline.tsx
apps/desktop/src/features/agent/components/AgentRichParts.tsx
apps/desktop/src/features/agent/components/AgentChatUiComponents.tsx
apps/desktop/src/features/agent/contracts.ts
apps/desktop/src/features/agent/api.ts
```

### Step 4：Server 侧 Harness 骨架

优先文件需研发前复核：

```text
apps/server/src/agent/routes.ts
apps/server/src/agent/sessionStore.ts
apps/server/src/agent/sessionRepository.ts
apps/server/src/agent/agentRuntimeBridge.ts
apps/server/src/agent/actionExecutor.ts
apps/server/src/agent/contextBuilder.ts
apps/server/src/lib/db.ts
apps/server/src/routes/api.ts
tools.json
```

### Step 5：做最小证据闭环

先支持：

```text
文件读取 evidence
工具调用 evidence
文件 diff evidence
构建日志 evidence
未验证项标记
```

---

## 10. 最终结论

当前方向可继续推进，但执行时必须遵守三条硬规则：

1. 不从 Studio Mode、subagent、全量知识库开始。
2. 不让 provider 承担权限、证据和验证职责；这些属于 Harness。
3. 不让 UI 只显示最终文本；正式聊天页必须显示可折叠过程、错误、工具、diff、验证证据。

下一刀就是：

```text
P0-L Harness Runtime Event Contract + 正式 Thread timeline 接入
```

这是当前文档包里最清晰、风险最低、收益最高的连接点。
