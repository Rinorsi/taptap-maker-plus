# 05. 成熟 Agent 产品模式、指令、上下文与权限调研补充

生成日期：2026-07-04

## 0. 本次补充回答的问题

你提到的“计划模式、询问模式、搜索模式、目标模式”更像占位名。成熟产品的方向不是把模式越分越多，而是把用户入口拆成三层：

1. **显式入口**：用户用 `/`、`@`、按钮、模式下拉来指定意图或上下文。
2. **后台路由**：系统根据任务风险、上下文、权限和证据自动选择工作流。
3. **权限与验证**：文件读写、命令、联网、MCP、构建、删除、发布都走不同审批级别。

结论：TapTap Maker Agent IDE 不建议照搬“很多模式按钮”。建议做：

```text
前台少量入口：问一下 / 先出方案 / 直接改 / 修问题 / 试玩验证 / 生成素材
后台完整状态机：Rule Gate / Context Gate / Search Gate / Permission Gate / File Gate / Verify Gate
```

---

## 1. 成熟产品共性

### 1.1 Cursor

Cursor Agent 官方文档把 Agent 拆成：Instructions、Tools、Model。工具包含代码库语义搜索、文件/目录搜索、Web、读取文件、编辑文件、运行 shell、浏览器控制、图片生成、提问。它还支持 Checkpoints 和队列消息。

可借鉴：

- Agent 不只是聊天，而是 instructions + tools + model 的组合。
- Web 搜索和代码搜索都是工具，不是模式本身。
- “Ask questions” 是工具能力：Agent 可以边做任务边问澄清问题。
- Checkpoints 用于重要修改前保存本地快照，适合做“回到上一步”。
- 队列消息与立即打断要分开：普通补充排队，紧急纠偏立即生效。

不建议照搬：

- 不要把所有工具暴露给 vibecoding 用户。
- 不要让用户管理复杂的工具调用列表。

来源：Cursor Agent Overview：`https://cursor.com/docs/agent/overview.md`

### 1.2 VS Code / GitHub Copilot

VS Code 文档明确：Agent 可以规划、跨文件编辑、运行命令、自我修正；常见任务包括 plan before code、构建新功能、生成多个变体、重构、浏览器端到端验证、调试测试。Chat 文档强调 `#` mentions 添加上下文，slash commands 作为常用任务快捷入口，并支持 Queue / Steer / Stop and Send。

GitHub Copilot 的 Ask / Edit / Agent 划分很有参考价值：

- Ask：问答，不动项目。
- Edit：用户指定范围，AI 给出或应用编辑。
- Agent：用户给目标，AI 自主找文件、改文件、运行命令、迭代修复。

可借鉴：

- 三大类足够：问答、编辑、自治执行。TapTap Maker 上再叠加“素材/预览/发布”。
- `#` 或 `@` 不是模式，而是上下文引用。
- Slash commands 是快捷任务，不应该替代自然语言路由。
- 运行中消息要有三种处理：排队、纠偏、停止并发送。

来源：

- VS Code Agents Overview：`https://code.visualstudio.com/docs/agents/overview`
- VS Code Chat Overview：`https://code.visualstudio.com/docs/chat/chat-overview`
- GitHub Copilot Chat Cheat Sheet：`https://docs.github.com/en/copilot/reference/chat-cheat-sheet`
- GitHub Copilot Ask/Edit/Agent：`https://github.blog/ai-and-ml/github-copilot/copilot-ask-edit-and-agent-modes-what-they-do-and-when-to-use-them/`

### 1.3 Claude Code

Claude Code 的 slash commands/skills 机制有两个重要点：

- `/skill-name` 可直接触发一个任务流程。
- skill 可以配置 `allowed-tools`、`disallowed-tools`、`disable-model-invocation`、`context: fork`、`paths`、`model`、`effort`。

Claude Code settings 还包含：

- `fileCheckpointingEnabled`：编辑前快照。
- `fileSuggestion`：自定义 `@` 文件补全。
- `permissions`：权限结构。
- `respectGitignore`：`@` 文件选择器是否尊重 `.gitignore`。
- `inputNeededNotifEnabled`：权限/问题等待用户时通知。

可借鉴：

- `/` 适合做“任务技能”，不是单纯切模式。
- 每个 `/` 工作流可配置工具权限。
- `@` 应该是上下文选择器，支持文件、目录、资产、任务、日志、场景、预览截图。
- 权限要可按 skill / command / workflow 收窄。
- 支持“只读技能”“构建验证技能”“素材生成技能”“调试技能”。

来源：

- Claude Code Skills / Slash Commands：`https://code.claude.com/docs/en/slash-commands`
- Claude Code Settings：`https://code.claude.com/docs/en/settings`

---

## 2. 建议的模式体系

### 2.1 不建议保留的占位模式

| 占位名 | 问题 | 调整 |
|---|---|---|
| 询问模式 | 太泛，和普通聊天重叠 | 合并为“问一下” |
| 搜索模式 | 搜索是工具，不是最终模式 | 变成 Search Gate / `/search` 快捷任务 |
| 目标模式 | 容易和计划/执行混淆 | 改成“目标任务”，进入 plan -> execute -> verify 工作流 |
| 计划模式 | 可以保留，但不是所有任务都先计划 | 作为高风险/多步骤任务默认入口 |

### 2.2 推荐前台模式

面向 vibecoding 用户，只显示 6 个：

| 前台名称 | 内部 mode | 适用场景 | 默认权限 |
|---|---|---|---|
| 问一下 | `ask` | 概念解释、代码说明、玩法讨论 | 只读，不写文件 |
| 先出方案 | `plan` | 多步骤、大改动、架构、玩法系统 | 只读 + 可读文件/日志 |
| 直接改 | `edit` | 明确小改、低风险 | 读文件 + action preview 后写文件 |
| 修问题 | `debug` | 报错、黑屏、卡住、运行异常 | 读日志/文件 + 诊断命令 + 审批后修改 |
| 试玩验证 | `preview` | 构建、刷新、运行、看效果 | 构建/预览需确认 |
| 生成素材 | `asset` | 图片、音频、视频、3D 模型 | Maker MCP 额度动作需确认 |

高级模式只放设置里：

| 高级名称 | 内部 mode | 用途 |
|---|---|---|
| 发布 | `publish` | 打包、上传、推送、合并 |
| 调研 | `research` | 外部 SDK/API/模型/框架资料 |
| 只读检查 | `observe` | 只看项目状态、日志、schema |
| 草稿 | `draft` | 生成 payload、提示词、文档草案 |

### 2.3 后台细分状态

前台 6 个入口不够表达后台复杂度，所以后台继续保留：

```text
RuleGate
ModeRouter
MentionResolver
ContextAssembler
EvidenceGate
SearchGate
PermissionGate
FileOperationGate
ActionPreviewGate
ExecutionGate
ValidationGate
SummaryGate
CleanupGate
```

---

## 3. `/` 指令设计

### 3.1 `/` 的定位

`/` 不是“切换人格”，而是“启动一个预设工作流”。

推荐规则：

1. `/` 指令必须有固定输入、固定输出、固定权限。
2. `/` 指令默认比自然语言更强约束。
3. `/` 指令可以指定是否允许模型自动触发。
4. 高风险 `/` 指令必须手动触发，不能自动触发。
5. `/` 指令执行后仍要经过 Evidence Gate 和 Permission Gate。

### 3.2 推荐内置 `/` 指令

| 指令 | 前台名称 | 工作流 | 默认权限 |
|---|---|---|---|
| `/ask` | 问一下 | 只回答，不动项目 | read-only |
| `/plan` | 先出方案 | 读取证据后生成计划 | read-only |
| `/edit` | 直接改 | 明确范围的小改 | approval-write |
| `/debug` | 修问题 | 读取日志、定位、修复、验证 | approval-write + diagnostics |
| `/preview` | 试玩验证 | 构建/刷新/检查 runtime log | approval-build |
| `/asset` | 生成素材 | Maker 资源生成链 | approval-credit |
| `/search` | 搜一下 | 联网或项目搜索 | approval-network when external |
| `/summarize` | 总结当前任务 | 生成结构化摘要 | read-only |
| `/checkpoint` | 保存回退点 | 保存修改前快照 | local-write metadata |
| `/rollback` | 回到上一步 | 回滚 Agent 修改 | approval-write |
| `/stop` | 停止 | 取消当前 run | control |
| `/verify` | 验证 | 按项目规则验证 | approval-command |
| `/handoff` | 交接 | 生成下一线程上下文 | read-only |

### 3.3 不建议第一版提供的 `/` 指令

| 指令 | 原因 |
|---|---|
| `/publish` | 高风险，建议高级入口，不默认展示 |
| `/delete` | 高风险，必须通过资产管理 UI 和引用扫描 |
| `/terminal` | 不应开放任意 shell，先用白名单诊断命令 |
| `/mcp` | 对 vibecoding 用户太底层，转译为生成素材/构建/刷新工具 |

---

## 4. `@` 引用设计

### 4.1 `@` 的定位

`@` 是“上下文选择器”，不是模式。

推荐支持：

| 类型 | 示例 | 解析来源 |
|---|---|---|
| 文件 | `@scripts/main.lua` | 当前项目 rootPath |
| 目录 | `@scripts/ui/` | 当前项目 rootPath |
| 资产 | `@assets/image/foo.png` | asset index / project files |
| 日志 | `@runtime.log` | `.maker/logs/runtime/runtime.log` |
| 构建状态 | `@build` | build log summary |
| 工具 | `@generate_image` | tools list snapshot |
| 任务 | `@task:xxx` | tasks/generations |
| 预览 | `@preview` | 当前 WebView / screenshot / runtime state |
| 规则 | `@AGENTS.md` | project instruction loader |
| 画布节点 | `@node:xxx` | canvas/workflow graph |

### 4.2 `@` 解析顺序

```text
用户输入
  -> MentionResolver
  -> 精确匹配项目索引
  -> 多结果时展示选择器
  -> 不存在时提示创建/搜索/取消
  -> 解析成 typed references
  -> ContextAssembler 按预算加载内容
```

### 4.3 `@` 权限

- `@` 文件默认只读加载。
- `@` 目录默认只列目录和摘要，不直接塞全量内容。
- `@` 图片/视频默认加载缩略图/metadata，必要时再加载原文件。
- `@runtime.log` 默认提取 tail、错误、关键 pattern，不加载全文。
- 被 `.gitignore` 或项目 ignore 排除的文件，默认不出现在普通用户选择器；高级模式可开关。

---

## 5. 文件能力分层

成熟 Agent 产品普遍把文件能力拆成多个层级。TapTap Maker 应明确区分：

| 能力 | 描述 | 默认权限 |
|---|---|---|
| list | 列目录、找文件 | 允许 |
| read | 读取文件片段 | 允许，但受 rootPath 限制 |
| search | 关键词/语义搜索 | 允许 |
| create | 创建新文件 | action preview |
| edit | 修改已有文件 | action preview |
| rename | 重命名 | 高风险确认 |
| move | 移动 | 高风险确认 + 引用扫描 |
| delete | 删除 | 高风险确认 + 引用扫描 + 可回退 |
| binary write | 写图片/模型/音频 | Maker 资产流程 + 额度确认 |
| generated patch | 只生成补丁不应用 | draft，无需写权限 |

### 5.1 当前 MCP 项目缺口

从 `G:\TapTap_Maker\MCP\apps\server\src\agent\actionExecutor.ts` 读取到当前 `AgentActionKind` 只有：

```text
refresh_tools
create_diagnostic_bundle
mcp_package_status
terminal_snapshot
browser_probe
```

也就是说，当前 action preview 基础存在，但还没有真正的通用文件读写/创建/删除 action kind。

`AgentFilesTab.tsx` 中也有“打开编辑器、文件 diff 和写入动作仍需 approval”的待接入提示。

因此后续要补：

```text
read_file
search_files
create_file
edit_file
write_file
rename_file
move_file
delete_file
apply_patch
```

注意：这些名字只是本报告建议的新 action kind；真正落地前必须在代码中新增精确类型、schema、执行器和测试，不能当成当前已存在事实。

---

## 6. 权限模型

### 6.1 推荐权限等级

| 等级 | 名称 | 能力 |
|---|---|---|
| L0 | chat-only | 不读项目，只回答通用问题 |
| L1 | read-project | 读当前项目文件、日志、schema |
| L2 | draft-changes | 生成计划、diff、payload，不落盘 |
| L3 | write-with-approval | 用户确认后创建/修改文件 |
| L4 | run-diagnostics | 白名单命令、LSP、测试、构建检查 |
| L5 | maker-credit | 可能消耗额度的 Maker MCP 工具 |
| L6 | destructive | 删除、移动、覆盖、发布、推送 |

### 6.2 默认授权矩阵

| mode | L0 | L1 | L2 | L3 | L4 | L5 | L6 |
|---|---|---|---|---|---|---|---|
| ask | yes | optional | no | no | no | no | no |
| plan | yes | yes | yes | no | no | no | no |
| edit | yes | yes | yes | approval | optional approval | no | no |
| debug | yes | yes | yes | approval | approval | no | no |
| preview | yes | yes | no | no | approval | no | no |
| asset | yes | yes | yes | approval for local save | no | approval | no |
| publish | yes | yes | yes | approval | approval | approval | approval |

### 6.3 权限卡片必须显示

```text
动作：
原因：
影响范围：
精确路径：
是否消耗额度：
是否可回退：
验证方式：
按钮：允许一次 / 本任务允许 / 拒绝 / 先给方案
```

不建议第一版做“永久允许所有写入”。最多做“本任务允许同类低风险写入”。

---

## 7. 联网搜索与项目搜索

### 7.1 搜索不是模式

“搜索模式”不建议作为主模式。建议拆成两个工具门禁：

```text
ProjectSearchGate：搜本地项目、文件、日志、schema
ExternalSearchGate：联网搜索官方资料和当前版本
```

### 7.2 必须联网的情况

1. 用户说“最新”“当前版本”“现在”。
2. 第三方 SDK/API/模型/价格/限制。
3. 平台政策、浏览器行为、系统权限。
4. 外部产品能力对比。
5. 成熟产品调研。

### 7.3 不应联网的情况

1. 当前项目字段、路径、schema、工具是否存在。
2. 本地 bug 的第一轮诊断。
3. 用户明确只读本地或不联网。
4. 已有本地官方文档可确认。

### 7.4 搜索结果摘要

联网搜索结果不要全量进入主上下文。保留：

```text
source_url
publisher
date_or_version
claim
applicability
risk_of_drift
```

---

## 8. 摘要 / 压缩 / 记忆

### 8.1 摘要类型

| 类型 | 触发 | 内容 |
|---|---|---|
| turn summary | 每轮后 | 用户目标、行动、结论 |
| task summary | 任务完成/取消 | 已确认事实、改动、验证、阻塞 |
| evidence summary | 读完文件/日志后 | 精确路径、关键片段、结论边界 |
| research summary | 外部调研后 | URL、结论、适用范围、更新风险 |
| handoff summary | 新线程/长任务交接 | 背景、下一步、验收标准 |
| project memory | 用户明确要求记录时 | 稳定偏好/项目规则 |

### 8.2 摘要不能丢的东西

```text
精确文件路径
精确字段名
精确工具名
精确命令
用户本轮限制
已验证结果
未验证标记
失败原因
下一步
```

### 8.3 摘要必须丢的东西

```text
重复日志
已被否定的方案
网页全文
大段构建成功输出
无关寒暄
模型自我评价
没有证据的猜测
```

---

## 9. TapTap Maker 第一阶段功能缺口清单

结合本地 `G:\TapTap_Maker\MCP` 当前代码，第一阶段还需要补：

1. Command Router：解析 `/` 指令。
2. Mention Resolver：解析 `@` 文件/资产/日志/工具/任务/预览。
3. Permission Gate：统一权限等级与确认卡。
4. File Operation Service：安全文件 list/read/search/create/edit/write/rename/move/delete。
5. Patch/Diff Review：修改前预览，修改后可回退。
6. Checkpoint：Agent 修改前快照。
7. Network Search Service：联网搜索与来源摘要。
8. Search Policy：本地搜索优先、外部搜索必须标来源。
9. Summary Service：turn/task/evidence/research/handoff 多级摘要。
10. Run Cancellation：运行中 queue / steer / stop-and-send。
11. Runtime Event Stream：把后台阶段映射到前台状态条。
12. Mode/Command/Permission Telemetry：记录每轮选择了什么模式、为什么、耗费多少 token。

---

## 10. 建议实现优先级

### P0：必须先做

1. `/` Command Router。
2. `@` Mention Resolver。
3. `ask / plan / edit / debug / preview / asset` 六个前台入口。
4. `L0-L6` 权限等级。
5. `read_file / search_files / create_file / edit_file / apply_patch` 的 action preview 版本。
6. Summary Service：至少 turn summary 和 task summary。

### P1：增强成功率

1. Checkpoint / rollback。
2. ExternalSearchGate。
3. ValidationGate 与 preview/runtime log 联动。
4. queue / steer / stop-and-send。
5. 文件 diff 审阅面板。

### P2：高级能力

1. 子 Agent 并行调研/验证。
2. skill/workflow marketplace。
3. Project memory。
4. 成本/token 可视化。
5. 发布/上传高级流程。

