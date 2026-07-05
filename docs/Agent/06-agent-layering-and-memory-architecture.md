# 06. Agent 分层架构、快捷管家与记忆管理设计补充

生成日期：2026-07-04
适用范围：TapTap Maker Plus / UrhoX 游戏开发 IDE / MCP 本地工作台

## 0. 这次补充解决什么问题

当前文档主要解决“单个游戏项目里的对话流程”。但你的 IDE 实际需要两条主线：

```text
A. 游戏开发板块
   面向单个游戏项目：写代码、读日志、构建预览、调试、资源接入、运行验证。

B. 快捷管家板块
   跨所有项目、所有 Agent 对话、全局记忆和用户喜好：帮用户找信息、解答疑问、判断方向、推荐下一步、整理资产生产策略。
```

这意味着不能只有一个 Project Agent。需要一个分层 Agent 架构：

```text
Global Butler Agent（快捷管家）
  -> Project Game Dev Agent（单项目开发）
  -> Asset Production Agent（资源生产）
  -> Research / Evidence Agent（资料与证据）
  -> Memory Curator Agent（记忆整理）
  -> Sentry / Policy Agent（权限、范围、反谄媚、验证）
```

关键原则：

1. 管家 Agent 不直接乱改项目。
2. 项目 Agent 不乱读全局私有记忆。
3. 资源生产 Agent 负责方向、合适性判断、素材生命周期，不只是调用生成工具。
4. 全局记忆、项目记忆、对话摘要、资产记忆必须分层存储和检索。
5. 记忆不能无限塞进 prompt，必须按任务检索、压缩、标记来源和时效。

---

## 1. 外部调研结论

### 1.1 记忆分层：semantic / episodic / procedural

LangChain / LangGraph 的 memory 文档把 AI 记忆分成：

- semantic memory：事实和知识，例如用户偏好、项目事实、资产规范。
- episodic memory：过去经历，例如某次任务怎么解决、某个 bug 的修复过程。
- procedural memory：规则和流程，例如“做 UrhoX Lua 前先读 AGENTS.md 和 engine docs”。

对本项目的启发：

```text
用户喜好 = semantic memory
项目规则 = procedural memory
历史对话/修 bug 过程 = episodic memory
资产生产记录 = semantic + episodic 混合
```

来源：LangChain Memory Concepts：`https://docs.langchain.com/oss/python/concepts/memory`

### 1.2 ChatGPT 记忆：saved memories 与 chat history 分离

OpenAI Memory FAQ 把记忆拆成两类：

- Reference saved memories：用户明确要求记住或系统认为长期有用的稳定信息。
- Reference chat history：从历史对话里提取相关信息用于当前回答。

这对你的 IDE 很重要：

```text
Saved memory = 用户长期喜好、项目稳定规则、默认风格
Chat history retrieval = 从所有 Agent 对话里找线索，但不一定长期保存
```

不应把所有历史对话都变成永久偏好，否则会污染后续判断。

来源：OpenAI Memory FAQ：`https://help.openai.com/articles/8590148-memory-faq`

### 1.3 Claude Code 项目记忆：项目内规则文件

Claude Code memory 文档强调 project memory，支持 `/memory` 管理，项目规则通过本地文件和设置影响后续会话。

对本项目的启发：

- 每个游戏项目要有自己的 Project Memory。
- Project Memory 应优先来自项目根目录 `AGENTS.md`、docs、当前配置、运行验证，而不是全局偏好。
- 管家 Agent 可以查询项目记忆，但不能把 A 项目的事实默认套到 B 项目。

来源：Claude Code Memory：`https://code.claude.com/docs/en/memory`

### 1.4 Letta / MemGPT：core memory、recall memory、archival memory

Letta / MemGPT 的核心启发是把记忆分层：

- core memory：当前必须常驻的少量信息。
- recall memory：可搜索的对话历史。
- archival memory：长期知识库，按需检索。

对你的 IDE：

```text
core memory：当前任务目标、当前项目、用户本轮限制
recall memory：过往 Agent 对话摘要
archival memory：项目文档、资产来源、设计决策、用户偏好库
```

来源：Letta Agent Memory：`https://www.letta.com/blog/agent-memory/`；Letta Archival Memory：`https://docs.letta.com/guides/core-concepts/memory/archival-memory/`

### 1.5 多 Agent 架构：Supervisor / Router / Handoff

Anthropic 的多 Agent research system 使用 LeadResearcher 创建多个子 Agent，子 Agent 独立搜索并回传，主 Agent 负责综合。OpenAI Agents SDK 的 handoffs 允许在专门 Agent 之间转交任务。LangChain multi-agent 文档把常见模式分为 skill、router、custom workflow。

对你的 IDE：

- 快捷管家应是 Router + Advisor，不是所有任务都自己做。
- 单项目开发应交给 Project Game Dev Agent。
- 资源生产应交给 Asset Production Agent。
- 管家需要综合，不应该让多个 Agent 直接吵给用户看。

来源：

- Anthropic Multi-Agent Research System：`https://www.anthropic.com/engineering/multi-agent-research-system`
- OpenAI Agents SDK Handoffs：`https://openai.github.io/openai-agents-python/handoffs/`
- LangChain Multi-Agent：`https://docs.langchain.com/oss/python/langchain/multi-agent`

---

## 2. 推荐总体架构

### 2.1 两大前台板块

```text
TapTap Maker Agent IDE

1. 游戏开发板块 Game Workspace
   - 单项目为中心
   - 对话框 + 游戏预览 + 文件/日志/构建/资源
   - 目标：把一个游戏做出来、改好、跑起来

2. 快捷管家板块 Butler Hub
   - 跨项目、跨对话、跨记忆
   - 快速问答、找历史、找资产、判断方向、整理下一步
   - 目标：帮用户想清楚、找得到、少重复、少迷路
```

### 2.2 后台 Agent 分层

```mermaid
flowchart TD
    User["用户"] --> Entry["Unified Agent Entry"]

    Entry --> Butler["Global Butler Agent\n快捷管家"]
    Entry --> Game["Project Game Dev Agent\n单项目开发"]

    Butler --> Memory["Memory Retrieval Layer\n全局/项目/对话/资产记忆"]
    Butler --> Advisor["Direction Advisor Agent\n方向判断"]
    Butler --> Research["Research Agent\n外部调研"]
    Butler --> AssetAdvisor["Asset Strategy Agent\n资源方向与合适性"]
    Butler --> Game

    Game --> Evidence["Evidence Agent\n项目证据"]
    Game --> Builder["Builder Agent\n代码/文件修改"]
    Game --> Verifier["Verifier Agent\n构建/预览/日志验证"]
    Game --> AssetProd["Asset Production Agent\n素材生产落地"]

    AssetProd --> MakerMCP["Maker MCP Tools"]
    Game --> Fastify["Fastify / Project MCP Runtime"]
    Fastify --> MakerMCP

    Sentry["Sentry Agent\n权限/范围/反谄媚/验证"] --> Butler
    Sentry --> Game
    MemoryCurator["Memory Curator Agent\n记忆整理"] --> Memory
```

### 2.3 三类核心 Agent

#### A. Global Butler Agent（快捷管家）

职责：

1. 从所有 Agent 对话和记忆里找信息。
2. 回答“我之前做过什么”“哪个项目有这个问题”“上次怎么修的”。
3. 帮用户判断方向是否合适。
4. 管理用户喜好、全局规则、长期目标。
5. 把问题路由到项目 Agent 或资源 Agent。
6. 生成跨项目总结、计划、日报、交接。

禁止：

1. 默认直接改项目文件。
2. 把某个项目的事实当成全局事实。
3. 把旧记忆当当前事实。
4. 未经用户确认写入长期记忆。

#### B. Project Game Dev Agent（游戏开发 Agent）

职责：

1. 管理单个游戏项目。
2. 读 `AGENTS.md`、docs、scripts、schema、runtime log。
3. 写/改/创建文件。
4. 调 Maker MCP 构建预览。
5. 做 UrhoX/Lua/资源路径/多人/存档/UI 调试。
6. 维护项目级记忆。

禁止：

1. 读取不相关项目记忆，除非用户要求对比。
2. 绕过 Fastify/MCP runtime 调工具。
3. 无 action preview 执行高影响动作。

#### C. Asset Production Agent（资源生产 Agent）

职责：

1. 判断资源方向是否适合当前游戏。
2. 根据项目美术风格、玩法目标、性能约束建议资源生产策略。
3. 生成图片、音频、视频、3D 模型的 prompt / payload / 任务计划。
4. 通过 Maker MCP 生产资产。
5. 记录资产来源、prompt、任务 ID、结果路径、复用关系。
6. 判断生成结果是否应进入项目，还是留作草稿/废稿。

禁止：

1. 只管“生成”，不管资产是否适合游戏。
2. 不记录 provenance。
3. 不检查 `.project/resources.json` 和 asset ignores。
4. 不经确认消耗额度。

---

## 3. 记忆体系设计

### 3.1 记忆分层

| 层级 | 名称 | 范围 | 内容 | 默认注入 prompt |
|---|---|---|---|---|
| M0 | Hot Task Context | 当前 run | 当前目标、限制、步骤、验证 | 是 |
| M1 | Session Summary | 当前会话 | 最近对话摘要、决策、阻塞 | 是，压缩后 |
| M2 | Project Memory | 单个游戏项目 | 项目规则、架构、常用命令、已验证事实 | 按项目注入 |
| M3 | User Preference Memory | 全局用户 | 喜好、禁忌、常用工作方式 | 相关时注入 |
| M4 | Asset Memory | 项目或全局 | 资产来源、prompt、风格、路径、任务 ID | 资源任务注入 |
| M5 | Cross-Agent Recall | 全部对话 | 历史问题、解决方案、交接摘要 | 检索命中才注入 |
| M6 | Research Memory | 全局/项目 | 外部资料、URL、版本、适用范围 | 调研任务注入 |
| M7 | Procedural Memory | 系统/项目 | 工作流、门禁、验证规则 | 常驻或按场景注入 |

### 3.2 记忆类型

```text
semantic：稳定事实，如用户偏好、项目名、资源风格。
episodic：历史事件，如上次构建 504 后如何验证。
procedural：流程规则，如改 Lua 后先 luac -p 和 maker-lua-lsp。
provenance：资产和结果来源，如 prompt、task_id、raw result、路径。
```

### 3.3 记忆写入策略

不建议所有信息自动写入长期记忆。推荐三种写入模式：

| 写入模式 | 触发 | 例子 |
|---|---|---|
| explicit | 用户明确说“记住” | “记住我不喜欢过度夸赞” |
| proposed | 系统建议保存，用户确认 | “是否把这个项目的美术方向保存为项目记忆？” |
| automatic-short | 自动写短期摘要 | 当前任务摘要、验证结果 |

长期记忆写入前必须经过 Memory Curator：

```text
候选记忆 -> 去重 -> 判断范围 -> 判断稳定性 -> 标记来源 -> 写入 -> 可编辑/可删除
```

### 3.4 记忆范围

| 范围 | 示例 | 说明 |
|---|---|---|
| global_user | 用户不喜欢猜字段、喜欢证据链 | 所有项目可用 |
| workspace | TapTap Maker MCP 产品方向 | 当前 IDE 工作区可用 |
| project | Azure Mirage 的 serverCloud 路线 | 只用于该游戏项目 |
| asset | 某个角色模型生成 prompt 和 task_id | 资源生产任务用 |
| thread | 当前 Agent 对话阶段决策 | 当前会话用 |
| temporary | 用户说“这次先这样” | 不入长期记忆 |

---

## 4. 数据模型建议

现有 `G:\TapTap_Maker\MCP` 已有：

```text
agent_sessions
agent_messages
agent_context_snapshots
agent_conversation_summaries
agent_action_previews
```

这些适合做会话级记忆，但还不够做全局管家和跨对话记忆。

### 4.1 建议新增表

#### `agent_memory_items`

```text
id
scope_type: global_user | workspace | project | asset | thread | temporary
scope_id
memory_type: semantic | episodic | procedural | provenance
title
content
source_type: user_explicit | agent_summary | file_evidence | tool_result | research | asset_generation
source_ref
confidence: high | medium | low
stability: stable | evolving | stale | temporary
visibility: default | private | hidden | archived
tags_json
created_at
updated_at
last_used_at
expires_at
```

#### `agent_memory_embeddings`

```text
id
memory_id
embedding_model
embedding_vector
content_hash
created_at
```

如果第一阶段不接向量库，可以先用 SQLite FTS 或关键词索引。

#### `agent_memory_events`

```text
id
memory_id
event_type: created | updated | merged | archived | deleted | used | rejected
actor: user | butler | project_agent | memory_curator
reason
raw_json
created_at
```

#### `agent_asset_provenance_memory`

```text
id
project_id
asset_path
asset_kind: image | audio | video | model | script | material | scene
prompt
negative_prompt
tool_name
task_id
raw_result_ref
source_assets_json
style_tags_json
accepted_status: draft | accepted | rejected | archived
created_at
updated_at
```

### 4.2 第一阶段可不做向量库

P0 可以这样做：

```text
agent_conversation_summaries + agent_memory_items + SQLite FTS / tags / keywords
```

等跨对话检索不够用了，再加 embedding。

---

## 5. 管家型 Agent 设计

### 5.1 管家入口

前台可以叫：

```text
快捷管家
全局助手
找一找
项目管家
```

默认问题：

```text
我上次修 Azure Mirage 卡存档的问题做到哪了？
这个资源适不适合幻海航迹？
我有哪些项目还没构建验证？
帮我找之前说过的 Agent 架构方向。
我想做一个海上竞速游戏，先做素材还是玩法？
总结最近所有 Agent 对话里的待办。
```

### 5.2 管家工作流

```mermaid
stateDiagram-v2
    [*] --> ButlerIntake
    ButlerIntake --> ScopeDetect
    ScopeDetect --> GlobalMemorySearch: 跨项目/历史问题
    ScopeDetect --> ProjectRoute: 指定项目问题
    ScopeDetect --> AssetAdvice: 资源方向问题
    ScopeDetect --> ResearchRoute: 外部资料问题

    GlobalMemorySearch --> EvidenceRank
    ProjectRoute --> ProjectAgentHandoff
    AssetAdvice --> AssetStrategy
    ResearchRoute --> ResearchAgent

    EvidenceRank --> AnswerOrAsk
    ProjectAgentHandoff --> AnswerOrAsk
    AssetStrategy --> AnswerOrAsk
    ResearchAgent --> AnswerOrAsk

    AnswerOrAsk --> MemoryUpdateProposal
    MemoryUpdateProposal --> [*]
```

### 5.3 管家回答格式

```text
我找到的相关信息：
- 来源 1：...
- 来源 2：...

我的判断：
- 适合：...
- 不适合：...
- 还不能确认：...

建议下一步：
1. ...
2. ...

是否要我把这个结论保存为：全局记忆 / 项目记忆 / 不保存？
```

### 5.4 管家不能做什么

1. 不直接执行项目写入。
2. 不直接调用额度工具。
3. 不把跨项目历史当当前项目证据。
4. 不在用户没确认时写长期全局偏好。
5. 不用模糊“我记得”回答，必须给来源。

---

## 6. 资源生产与资产记忆

### 6.1 资源生产不是单纯生成

资源生产 Agent 要回答三类问题：

```text
方向：这个素材该不该做？做成什么风格？
生产：用哪个 Maker 工具？prompt 怎么写？参数怎么选？
接入：保存在哪？是否进入 resources.json？是否被 asset_ignores 排除？怎么预览？
```

### 6.2 资产生命周期

```text
idea -> prompt draft -> generation task -> raw result -> review -> accepted/rejected -> project import -> reference scan -> build include -> preview validation -> asset memory
```

### 6.3 资产记忆必须保存

```text
asset_path
asset_kind
tool_name
task_id
prompt
reference_assets
raw_result
accepted/rejected
why accepted/rejected
where used
preview evidence
```

这样管家才能回答：

```text
这个角色图是怎么来的？
上次那个海上 UI 风格 prompt 在哪？
哪些资源是废稿？
哪些素材已经进运行包？
```

---

## 7. 检索策略

### 7.1 管家检索顺序

```text
1. 用户本轮明确 @ 引用
2. 当前活动项目记忆
3. 全局用户喜好
4. 最近会话摘要
5. 跨 Agent 对话摘要
6. 资产 provenance
7. 外部研究资料
8. 必要时再读原始文件/日志
```

### 7.2 检索结果必须打分

每条检索结果返回：

```text
source
scope
recency
confidence
stability
relevance
risk_of_staleness
```

### 7.3 回答必须区分

```text
已确认事实：来自当前文件/日志/工具返回。
历史线索：来自旧对话/记忆，需要复核。
用户偏好：来自全局记忆，可用于风格和交互，不可证明项目事实。
外部资料：来自 URL，需要关注日期和版本。
```

---

## 8. 记忆治理

### 8.1 用户可控

必须提供：

```text
查看记忆
搜索记忆
编辑记忆
删除记忆
关闭全局记忆
关闭项目记忆
临时对话不写记忆
导出记忆
```

### 8.2 记忆冲突处理

冲突例子：

```text
旧记忆：用户不要 Codex，只要 Pi。
新记忆：用户要 Codex，也要第三方 API。
```

处理：

1. 不直接覆盖。
2. 标记旧记忆为 stale 或 evolving。
3. 保存新记忆来源和日期。
4. 回答时优先新记忆，但提示可能存在历史变更。

### 8.3 记忆污染防护

不写入长期记忆：

```text
一次性情绪
未经验证的猜测
模型自我评价
用户临时尝试
失败路线
未确认工具字段
敏感凭据
```

---

## 9. 接入现有 MCP 的实施路径

### P0：快捷管家最小版

1. 新增 Butler Hub 页面或入口。
2. 读取现有 `agent_conversation_summaries`。
3. 建立 `agent_memory_items` 表。
4. 支持 `/remember`、`/forget`、`/recall`。
5. 支持跨会话关键词检索。
6. 管家回答必须带来源。
7. 不允许管家直接写项目文件。

### P1：项目记忆与资产记忆

1. 每个项目独立 Project Memory。
2. 资产 provenance 进入 Asset Memory。
3. 管家可检索项目和资产，但执行交给 Project Agent / Asset Agent。
4. 记忆管理 UI：查看、编辑、删除、归档。

### P2：智能记忆整理

1. Memory Curator Agent 自动提出记忆候选。
2. 用户确认后写入长期记忆。
3. 自动 stale 检测。
4. 语义检索/embedding。
5. 跨项目相似问题推荐。

---

## 10. 推荐最终 Agent 分层

```text
Layer 0: UI Entry
- Game Workspace
- Butler Hub
- Asset Studio

Layer 1: Router / Orchestrator
- 判断进入管家、项目、资源、调研、发布

Layer 2: Domain Agents
- Global Butler Agent
- Project Game Dev Agent
- Asset Production Agent
- Research Agent

Layer 3: Worker Agents
- Evidence Agent
- Builder Agent
- Verifier Agent
- Memory Curator Agent
- Sentry Agent

Layer 4: Tools / Services
- File service
- Maker MCP adapter
- Runtime log service
- Web search service
- Summary service
- Memory store
- Asset provenance store

Layer 5: Storage
- SQLite tables
- FTS / embedding index
- project files
- logs
- raw tool results
```

---

## 11. 关键产品判断

1. 你的 IDE 不应该只有“项目 Agent”。
2. 需要一个“管家 Agent”作为跨项目、跨记忆、跨对话的信息入口。
3. 管家不应直接执行高影响动作，它负责找、想、判断、路由。
4. 单项目开发 Agent 负责做、改、测、预览。
5. 资源生产 Agent 负责方向 + 生成 + 接入 + provenance。
6. 记忆要分全局、项目、资产、会话、临时；不能混在一个摘要里。
7. 最小可落地版不要先上复杂向量库，先用现有 conversation summaries + memory_items + FTS/keywords。
8. 所有记忆都必须可查看、可编辑、可删除、可关闭。


---

## 12. 第四轮补充：TTMEvolve 对记忆架构的启发

TTMEvolve 的 `adr-0004-profile-aware-graph-memory.md`、`adr-0007-progressive-context-loader.md`、`feature-flags.md` 提醒本项目：记忆系统不应一步到位做复杂 graph RAG。

建议：

```text
P0：agent_memory_items + conversation_summaries + keywords/FTS。
P1：Progressive Context Loader，支持 memory fragment stub/deferred。
P2：Asset provenance memory + project memory quality audit。
P3：再考虑 graph memory / embedding / Bayesian scoring。
```

记忆检索也要进入 Evidence Bundle：

```text
memory_sources
memory_scope
memory_stability
memory_confidence
memory_staleness_risk
```

这样管家回答“我记得”时必须带来源，而不是凭空输出。

---

## 13. 第五轮补充：Butler / Project / Asset 三权分立

### 13.1 三权分立

```text
Global Butler Agent：跨项目只读顾问与路由器。
Project Game Agent：绑定单项目的开发执行者。
Asset Sidecar Butler：资源方向、prompt、生成前确认与 provenance 顾问。
```

### 13.2 记忆读取边界

| Agent | 可读 | 默认不可做 |
|---|---|---|
| Global Butler | 全局偏好、项目摘要、对话摘要、资产 provenance、互联网资料 | 直接改项目、消耗 Maker 额度 |
| Project Game Agent | 当前项目规则、当前项目记忆、当前会话、必要的用户偏好 | 读取无关项目私有细节、套用旧项目事实 |
| Asset Sidecar Butler | 当前资源上下文、当前项目风格摘要、已有资产、资源生成历史 | 直接改代码接入资源、无确认生成 |

### 13.3 记忆写入规则

任何长期记忆写入都必须记录：

```text
scope：global_user / workspace / project / asset / thread
source：用户显式说明 / 文件证据 / 工具结果 / 对话摘要
stability：稳定 / 可能变化 / 临时
createdAt：写入时间
lastVerifiedAt：最近验证时间
rawRef：原始来源引用
```

资源侧栏生成的记忆优先写 asset provenance，不直接升级为全局偏好。

### 13.4 Butler 回答约束

Butler 回答必须区分：

```text
我从当前项目读到的事实
我从历史对话检索到的线索
我从互联网查到的资料
我推导出的建议
需要项目 Agent 验证的内容
```

这样可以减少“记忆幻觉”和跨项目污染。
