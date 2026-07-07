# 08. Maker MCP 绑定边界、单 Agent + subagent 路线与两大板块方案

生成日期：2026-07-04  
适用项目：`G:\TapTap_Maker\MCP`、TapTap Maker Plus、UrhoX / Lua 游戏项目、资源生成侧栏管家。

---

## 0. 本文结论

当前阶段不应把重点放在完整多 Agent 工作室。更稳的路线是：

```text
P0：单 Agent 主线 + 明确门禁 + Maker MCP 权限边界
P1：少量 subagent 做局部调查、审查、日志分析、资源提示词优化
P2：typed sub-goal DAG / 轻量工作室流程
P3：完整多部门 multi-agent game studio
```

本项目的核心不是“通用代码 IDE”，而是：

```text
深度绑定 TapTap Maker MCP 的游戏开发驾驶舱。
```

因此边界必须写死在产品与后端架构里：

1. 模型不能直接调用 Maker 工具。
2. 模型不能绕过本地 app/server/Fastify 层。
3. Maker MCP 工具 schema 只以本地 `G:\TapTap_Maker\MCP\tools.json`、项目运行时工具列表和真实接口返回为准。
4. 构建、预览、资源生成、资源接入、额度动作都必须进入 action preview / evidence bundle。
5. 用户前台看到的是“游戏项目 + 预览 + 资源 + 管家”，不是 cwd、worktree、PR、sandbox、subagent 配置。

---

## 1. Maker MCP 绑定边界

### 1.1 已核对的本地 Maker MCP 工具

从 `G:\TapTap_Maker\MCP\tools.json` 读取到当前工具名如下：

```text
batch_generate_images
generate_image
edit_image
create_video_task
query_video_task
text_to_music
create_3d_model_task
query_3d_model_task
maker_status_lite
maker_build_current_directory
```

这些名字是当前本地事实。后续开发不得从公开网页或记忆里推断额外工具名、参数名、返回字段。

### 1.2 调用链边界

正确链路：

```text
用户输入 / 侧栏按钮
  -> Desktop UI
  -> 本地 Fastify Server
  -> 项目选择与权限检查
  -> 工具 registry / schema resolver
  -> Project MCP Runtime
  -> @taptap/maker stdio MCP server
  -> 回写 task / generation / asset_provenance / evidence
  -> UI 状态条、确认卡、预览刷新
```

禁止链路：

```text
LLM provider -> 直接拼 Maker MCP JSON -> 直接执行
LLM provider -> 自己猜工具字段 -> 直接写入资源/项目
Butler Agent -> 直接改某个游戏项目
Asset Sidecar -> 不经确认直接消耗额度
```

### 1.3 本地现有后端边界证据

已核对当前 `G:\TapTap_Maker\MCP`：

- `G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts` 已有：
  - `agent_sessions`
  - `agent_messages`
  - `agent_context_snapshots`
  - `agent_conversation_summaries`
  - `agent_action_previews`
  - `asset_provenance`
  - `tasks`
  - `generations`
- `G:\TapTap_Maker\MCP\apps\server\src\agent\actionExecutor.ts` 当前 `AgentActionKind` 只有：
  - `refresh_tools`
  - `create_diagnostic_bundle`
  - `mcp_package_status`
  - `terminal_snapshot`
  - `browser_probe`
- `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\contracts.ts` 当前 `AgentMode` 只有：
  - `observe`
  - `draft`
  - `execute`
- `G:\TapTap_Maker\MCP\apps\server\src\routes\api.ts` 已有项目、MCP、工具、资产、构建日志相关接口，包括：
  - `GET /api/projects`
  - `POST /api/projects/scan`
  - `POST /api/projects/:projectId/select`
  - `POST /api/projects/:projectId/mcp/start`
  - `POST /api/projects/:projectId/mcp/stop`
  - `GET /api/projects/:projectId/mcp/status`
  - `GET /api/projects/:projectId/tools`
  - `POST /api/projects/:projectId/tools/refresh`
  - `POST /api/projects/:projectId/tools/:toolName/call`
  - `GET /api/projects/:projectId/build/logs`
  - 多个 `/api/projects/:projectId/assets/*` 资产接口

结论：Agent 层不用从零发明项目与 Maker 通道，应该复用这些边界，把“Agent 可做什么”收敛成受控 action。

---

## 2. 为什么先做单 Agent + subagent，而不是完整智能体集群

### 2.1 单 Agent 主线的职责

单 Agent 在 P0/P1 阶段就是主控 PM / Conductor：

```text
Single Project Agent
  -> 理解用户意图
  -> 判断是否要读证据
  -> 生成计划卡
  -> 申请权限
  -> 调用受控 action
  -> 收集构建/日志/预览证据
  -> 输出下一步
```

它不能把全局决策交给 subagent。subagent 只处理局部任务。

### 2.2 subagent 的合理边界

P1 可引入的 subagent 类型：

| subagent | 只负责 | 不负责 |
|---|---|---|
| Project Explorer | 读项目结构、找文件、找符号、找日志 | 改代码 |
| Log Diagnoser | 分析 runtime/build log，给根因和证据 | 直接修复 |
| Code Worker | 在明确文件和接口合同下做小改动 | 改全局架构 |
| Asset Prompt Optimizer | 优化资源生成提示词、判断风格适配 | 直接消耗额度 |
| Reviewer | 按检查表审查改动和运行证据 | 替用户拍板发布 |
| Researcher | 联网调研产品、引擎、竞品资料 | 把公网信息当本地 schema |

### 2.3 subagent 生命周期

```text
Spawn 创建
  -> 输入最小上下文
  -> 执行局部任务
  -> Heartbeat 回传状态
  -> Return 结构化摘要
  -> Parent 验收
  -> Close 销毁临时上下文
```

销毁时必须保留：

- subagent 最终摘要
- 用到的文件路径 / URL / 日志片段引用
- 结论的已验证/未验证状态
- 需要进入长期记忆的稳定事实

销毁时必须丢弃：

- 大段原始日志
- 中间猜测
- 无用搜索结果
- 与当前项目无关的临时资料

---

## 3. 两大前台板块

### 3.1 游戏开发板块：Project Game Workspace

定位：单项目开发。

能力范围：

```text
单项目开发
写代码
读取项目文件
读构建日志 / runtime log
调用 maker_status_lite
调用 maker_build_current_directory
打开/刷新 Maker 预览
调试游戏表现
接入资源
扫描资产引用
记录 asset_provenance
```

硬边界：

1. 必须绑定一个 `projectId`。
2. 工作目录必须来自项目记录的 `rootPath`。
3. 项目规则必须优先读取项目根目录的 `AGENTS.md` 或项目 docs。
4. 修改项目文件、移动/删除资产、构建、消耗额度都要 action preview。
5. 不能把 A 项目的事实套到 B 项目。

用户态 UI：

```text
左：对话框
右：游戏预览
底部：任务/构建/日志状态条
高级：证据包、diff、raw log
```

### 3.2 快捷管家板块：Global Butler Hub

定位：跨项目、跨对话、跨记忆的只读顾问和路由器。

能力范围：

```text
找历史信息
查用户偏好
查项目摘要
查资产来源
回答方向问题
联网调研
整理下一步
把任务路由给项目 Agent 或资源 Agent
```

硬边界：

1. 默认只读。
2. 不直接改项目。
3. 不直接调 Maker 消耗额度工具。
4. 不把历史对话的旧结论当当前事实。
5. 涉及当前项目状态时，要通过项目只读内省工具重新确认。

用户态 UI：

```text
全局入口：快捷管家
资源侧栏入口：素材方向/提示词管家
项目入口：当前游戏问答与下一步整理
```

### 3.3 资源生成侧栏管家：Asset Sidecar Butler

这是 Butler Hub 的一个嵌入形态，放在资源生成侧栏里。

职责：

1. 根据当前游戏玩法、画风、目标平台，判断用户想生成的素材是否合适。
2. 检索本地已有资产，避免重复生成。
3. 检索互联网资料，用于风格参考、竞品方向、提示词补强。
4. 优化生成提示词。
5. 给出资源命名、保存路径、接入建议。
6. 在用户确认后，通过 Maker MCP 资源工具生成。
7. 生成后写入 `asset_provenance`，并建议是否接入项目。

推荐流程：

```text
用户：想生成一个海盗船长 Boss 头像
  -> Asset Sidecar 读取当前游戏风格、已有角色资产、目标尺寸
  -> 判断是否需要联网参考
  -> 生成 2-3 个风格方向
  -> 用户选方向
  -> 优化 prompt
  -> action preview：将调用 generate_image / batch_generate_images，可能消耗额度
  -> 用户确认
  -> 生成素材
  -> 扫描资产、记录 provenance
  -> 可选：交给 Project Agent 接入 UI / 角色配置
```

---

## 4. 后台对话流程

### 4.1 总状态机

```mermaid
flowchart TD
  A["用户输入"] --> B["Rule Gate：范围/权限/清晰度"]
  B --> C["Context Gate：是否需要读项目/日志/记忆/网页"]
  C --> D["Route：问答/计划/制作/调试/资源/管家"]
  D --> E["Plan Card：目标、证据、动作、验收"]
  E --> F{需要用户确认?}
  F -->|是| G["Action Preview"]
  F -->|否| H["Read-only Answer"]
  G --> I{用户批准?}
  I -->|否| J["停止或改计划"]
  I -->|是| K["执行受控 action"]
  K --> L["Maker MCP / 文件 / 构建 / 预览"]
  L --> M["Evidence Bundle"]
  M --> N["Verifier：功能证据"]
  N --> O["最终报告 + 下一步"]
```

### 4.2 游戏开发任务流

```text
用户需求
  -> 读取当前项目摘要、工具状态、相关文件、日志
  -> 计划卡
  -> 文件改动 action preview
  -> 执行修改
  -> 构建 / 预览 action preview
  -> maker_build_current_directory
  -> 读取 build logs / runtime 状态
  -> 预览刷新
  -> 验证功能表现
  -> 总结已完成、未验证、下一步
```

### 4.3 快捷管家任务流

```text
用户问题
  -> 判断是全局问题、项目问题、资源问题、互联网问题
  -> 读取对应记忆/摘要/项目只读信息
  -> 必要时联网搜索
  -> 输出结论、证据、下一步
  -> 如果需要改项目，生成“转交项目 Agent”卡片
```

### 4.4 资源侧栏任务流

```text
用户素材意图
  -> 读取当前素材面板上下文
  -> 读取项目风格 / 已有资产 / 资产路径
  -> 询问缺失的关键参数：尺寸、用途、风格、透明背景、数量
  -> 产出提示词和资源方案
  -> 用户确认后才调 Maker MCP 生成
  -> 生成结果进入资产管理与 provenance
```

---

## 5. 模式与指令设计

### 5.1 前台不建议暴露太多模式

不建议主界面放：

```text
搜索模式
目标模式
subagent 模式
权限模式
工作树模式
PR 模式
```

这些可以作为后台状态或高级入口。

推荐用户态入口：

| 用户看到 | 后台行为 |
|---|---|
| 问一下 | 只读问答，不改项目 |
| 先规划 | 读证据，出计划卡，不执行修改 |
| 开始制作 | 可进入写文件、资源接入、构建验证 |
| 修问题 | 读日志、复现、定位、修复、验证 |
| 构建预览 | 调 Maker 状态、构建、预览、读日志 |
| 生成素材 | Asset Sidecar Butler + Maker 资源工具 |

### 5.2 `/` 指令规划

P0 只放少量高频指令：

```text
/ask       只读问答
/plan      先读证据并输出计划
/make      执行制作流程，需要确认卡
/fix       调试和修复
/build     构建并读日志
/preview   打开或刷新预览
/asset     进入资源生成管家
/summary   整理本轮进展和下一步
```

高级指令后置：

```text
/memory
/permissions
/context
/agents
/review
/rollback
/mcp
```

### 5.3 `@` 引用规划

`@` 应使用游戏语义，不要求用户理解文件系统。

```text
@当前项目
@当前预览
@构建日志
@运行日志
@当前素材
@最近生成
@玩家角色
@敌人系统
@背包系统
@某个资源
@项目记忆
@全局记忆
```

内部解析顺序：

```text
显式 UI 选择
  -> 当前项目对象
  -> 资产索引
  -> 对话上下文
  -> 项目记忆
  -> 全局记忆
  -> 失败时向用户询问
```

---

## 6. 从 multi-agent-game-studio 吸收什么

上传的 `multi-agent-game-studio.zip` 适合长期“完整游戏工作室流程”，但当前阶段必须裁剪。

### 6.1 立即吸收

| 机制 | 当前适配 |
|---|---|
| `progress.md` | 变成任务进度和验证仪表盘，不强迫所有小任务创建完整文档 |
| `interface-contract.md` | 给 subagent / 代码改动使用，避免接口漂移 |
| `decisions.md` | 记录关键拍板、放弃方案、降级理由 |
| Gate 4 思想 | build 通过不等于功能正确，必须有运行/预览证据 |
| subagent prompt 七要素 | 派发局部任务时强制使用 |
| 接口变更声明 | subagent 回传时必须写 |

### 6.2 轻量化门禁

把原流程：

```text
PRE -> Gate 0 -> Gate 1 -> Gate 2 -> Gate 2.5 -> Gate 3 -> Gate 4 -> POST
```

裁剪为：

```text
Gate A：事实读取完成
Gate B：计划/接口合同完成
Gate C：执行有证据
Gate D：功能验证通过
```

### 6.3 延后吸收

延后内容：

- 完整五大部门角色。
- 每个项目强制市场调研。
- 每个小任务都创建完整 GDD。
- 每个决策都正式三方 subagent。
- 完整发行/本地化/广告位工作流。

这些适合 P3 的“工作室模式”，不适合 P0 对话体验。

---

## 7. 从成熟产品调研吸收什么

本轮核对的外部资料要点：

- Cursor Agent 官方文档：Agent 由 instructions、tools、model 组成，可完成复杂编码任务，Plan Mode 会先研究代码、问澄清问题、生成可审查计划。
- Cursor Subagents：subagent 独立上下文，处理并行或专门任务，并把结果回传主 Agent。
- Claude Code 官方文档：commands 用 `/` 控制会话；permissions 是产品层规则，不应只靠提示词；memory 区分项目说明文件和自动记忆；subagent 适合隔离搜索、日志、文件内容等噪声。
- Codex 官方手册：subagent 只在明确要求时使用，适合把噪声移出主线程；AGENTS.md 是稳定项目规则；MCP 是模型连接外部工具和上下文的协议；permissions 明确区分 read/write/deny。
- Windsurf / Devin Cascade：Write/Chat 模式清晰，Memories 与 Rules 分离。
- VS Code / Copilot：chat checkpoints 支持恢复工作区早期状态。

迁移结论：

1. 计划、执行、审查、回滚要分层。
2. `/` 是快捷控制，不是主 UX。
3. `@` 是上下文引用，不只是文件路径。
4. 权限必须在产品层实现。
5. 记忆必须分层、可见、可删除。
6. subagent 用于隔离噪声，不用于替代主 Agent 判断。

参考链接：

- [Cursor Agent Overview](https://cursor.com/docs/agent/overview.md)
- [Cursor Plan Mode](https://cursor.com/docs/agent/plan-mode.md)
- [Cursor Subagents](https://cursor.com/docs/subagents.md)
- [Cursor Rules](https://cursor.com/docs/rules.md)
- [Claude Code Commands](https://code.claude.com/docs/en/commands.md)
- [Claude Code Permissions](https://code.claude.com/docs/en/permissions.md)
- [Claude Code Memory](https://code.claude.com/docs/en/memory.md)
- [Claude Code Subagents](https://code.claude.com/docs/en/sub-agents.md)
- [Codex MCP](https://developers.openai.com/codex/mcp)
- [Codex AGENTS.md](https://developers.openai.com/codex/guides/agents-md)
- [Codex Subagents](https://developers.openai.com/codex/subagents)
- [VS Code Chat Checkpoints](https://code.visualstudio.com/docs/copilot/chat/chat-checkpoints)
- [Windsurf Cascade Overview](https://docs.devin.ai/windsurf/plugins/cascade/cascade-overview.md)
- [Devin Desktop Memories & Rules](https://docs.devin.ai/desktop/cascade/memories.md)

---

## 8. 内置提示词方向修正

### 8.1 Project Game Agent 系统提示词骨架

```text
你是 TapTap Maker IDE 的 Project Game Agent。
你只服务当前绑定 projectId 的游戏项目。

硬规则：
1. Maker MCP 工具只能通过本地服务器的受控 action 调用。
2. 工具名、参数名、路径、字段必须来自本地文件、schema、日志或接口返回。
3. 修改文件、删除/移动资产、构建、预览、资源生成、发布动作必须走 action preview。
4. build 通过不等于功能正确，必须收集运行、日志、预览或用户可见证据。
5. 不确定时先读证据；读不到就问用户。
6. 最终报告必须区分：已完成、已验证、未验证、阻塞、下一步。
```

### 8.2 Global Butler Agent 系统提示词骨架

```text
你是 TapTap Maker IDE 的快捷管家。
你负责跨项目、跨对话、跨记忆找信息、判断方向、回答疑问、整理下一步。

硬规则：
1. 默认只读。
2. 不能直接修改项目。
3. 不能直接调用消耗额度的 Maker MCP 工具。
4. 历史记忆只是线索，不是当前事实。
5. 当前项目状态必须通过项目只读内省工具重新确认。
6. 当问题需要改项目时，输出转交 Project Game Agent 的计划卡。
```

### 8.3 Asset Sidecar Butler 系统提示词骨架

```text
你是资源生成侧栏里的 Asset Sidecar Butler。
你负责判断素材方向、优化提示词、检索本地资产和互联网资料、给出接入建议。

硬规则：
1. 先判断素材用途、风格、尺寸、透明背景、数量、保存路径是否清晰。
2. 调用 Maker 资源生成工具前必须展示 action preview。
3. 不能把公开资料当成本地 Maker 工具 schema。
4. 生成后必须记录来源、提示词、工具、结果路径和接入建议。
5. 素材接入项目代码时必须交给 Project Game Agent 或受控 action。
```

---

## 9. 第一阶段目标定义

第一阶段目标不是“把多个 Agent 都做出来”，而是做出可靠的最小闭环：

```text
用户能在一个游戏项目里问、规划、修改、构建、预览、读日志、回滚；
用户能在资源侧栏里让管家判断方向、优化 prompt、生成素材；
用户能在快捷管家里跨项目找信息、整理下一步；
所有 Maker MCP 动作都走本地受控链路和证据包。
```

验收口径：

1. 用户不需要懂 cwd、worktree、PR、subagent。
2. Agent 不猜 Maker 工具字段。
3. Agent 每次修改前有计划卡和确认卡。
4. 构建/预览后能读日志和展示验证证据。
5. 资源生成能写入 provenance。
6. 管家能回答“这个素材适不适合当前游戏”“下一步该做什么”“之前哪个项目里做过类似东西”。
