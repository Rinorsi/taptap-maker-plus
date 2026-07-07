# 14. P0-UX 基础聊天体验补齐路线图

生成日期：2026-07-04  
目标代码库：`G:\TapTap_Maker\MCP`  
定位：进入 Agent 能力、Maker MCP、知识库和 Butler 前，先补齐最基本的对话产品体验。

---

## 0. 核心结论

现有 `task.md` 已覆盖 Agent 能力、Maker MCP、构建预览、证据链、知识库和 Butler，但还缺一个前置阶段：

```text
P0-UX：基础聊天体验
```

这块必须排在 P0-A Dialogue Orchestrator 之前，原因很直接：

```text
如果用户连切换对话、重命名、复制、编辑、重发、上传、粘贴图片/文档这些基础动作都不顺，
后面的 Agent 架构再完整，使用体验也会像半成品。
```

因此后续新对话执行时，第一目标不应直接写 Agent Orchestrator 或 Maker Tool Authority，而应先完成：

```text
聊天壳稳定 -> 消息动作稳定 -> 附件/粘贴稳定 -> 附件进入上下文 -> 再接 Agent 能力
```

---

## 1. 当前本地代码证据

本轮只读核对了当前 `G:\TapTap_Maker\MCP` 相关文件，没有修改主项目源码。

### 1.1 已具备的基础

| 能力 | 当前证据 | 判断 |
|---|---|---|
| 会话存储 | `apps\server\src\lib\db.ts` 有 `agent_sessions`、`agent_messages`、`agent_context_snapshots`、`agent_conversation_summaries`、`agent_action_previews` 表 | 有基础 |
| 会话 API | `apps\server\src\agent\routes.ts` 有 `/api/agent/sessions`、`/api/agent/sessions/:sessionId`、`PATCH /api/agent/sessions/:sessionId`、`DELETE /api/agent/sessions/:sessionId` | 有基础 |
| 消息读取/发送 | `routes.ts` 有 `GET /api/agent/sessions/:sessionId/messages`、`POST /api/agent/sessions/:sessionId/messages` | 有基础 |
| 前端会话 API | `apps\desktop\src\features\agent\api.ts` 有 `listAgentSessions`、`createAgentSession`、`getAgentSession`、`updateAgentSession`、`archiveAgentSession`、`getAgentMessages`、`sendAgentMessage` | 有基础 |
| 会话侧栏 | `AgentSessionSidebar.tsx` 有新建、按项目分组、重命名、归档、活跃预览状态点 | 有基础 |
| assistant-ui 接入 | `AssistantUiChatSurface.tsx` 使用 `useExternalStoreRuntime` 接入 `Thread` | 有基础 |
| 消息复制 UI | `Thread.tsx` 中有 `copyMessage` 和 `ActionBarPrimitive.Copy` | 有基础 |
| 编辑/重新生成 UI 原语 | `Thread.tsx` 中有 `ActionBarPrimitive.Edit`、`ActionBarPrimitive.Reload`、`EditComposer` | UI 原语存在，持久化链路需要复核和补齐 |
| 停止生成 UI | `Thread.tsx` 中有 `ComposerPrimitive.Cancel` 和“停止生成”按钮 | UI 原语存在，运行时取消链路需要复核和补齐 |

### 1.2 当前缺口

> 状态说明：本节是 2026-07-04 形成路线图时的代码快照。后续 P0-UX 已有部分实现，当前完成度以 `task.md` 的 P0-UX 表为准；本文件继续作为验收项和路线图参考，不再作为“当前缺口”的唯一事实源。

| 缺口 | 当前证据 |
|---|---|
| 消息编辑持久化 | 已读 `api.ts` 未看到面向单条消息的 update API；已读 `routes.ts` 未看到 `PATCH /messages/:messageId` 之类端点 |
| 消息删除 | 已读 `api.ts`、`routes.ts` 未看到单条消息 delete API |
| 消息重发/失败重试 | 已读 `api.ts` 只有 `sendAgentMessage`；未看到单独 retry API |
| 附件表 | 已读 `db.ts` 建表段未看到 `agent_message_attachments` 或等价附件表 |
| 附件上传 API | 已读 `api.ts`、`routes.ts` 未看到 agent message attachment upload API |
| 粘贴图片/文件 | 已读 `AssistantUiChatSurface.tsx` 的 `readAppendMessageText` 只读取 text part；未处理 image/file part |
| 上传按钮实际链路 | `Thread.tsx` 的“上传文件”按钮当前打开 workspace 的 `files` tab，不是对话附件上传 |
| 附件进入上下文 | `AgentMessageRecord` 只有 `content` 和 `metadata`；当前 `toAssistantUiMessages` 把消息转为纯文本 `content: [{ type: "text" }]` |

结论：

```text
会话和文本消息已有基础。
后续已补入部分消息动作、附件上传、拖拽、粘贴和上下文链路；当前状态以 `task.md` 为准。剩余附件、多模态、删除、继续生成、错误体验仍需按 P0-UX 验收表补齐。
```

---

## 2. P0-UX 产品目标

P0-UX 的目标不是做复杂 Agent，而是让对话像成熟产品一样可用。

### 2.1 用户应获得的体验

```text
1. 我能创建、切换、重命名、归档对话。
2. 我能看清当前对话绑定的是哪个游戏项目。
3. 我能复制任意消息。
4. 我能编辑自己的上一条或任意一条用户消息并重新发送。
5. 发送失败后，我能一键重试。
6. Assistant 回答失败后，我能重新生成。
7. 我能停止生成，必要时继续生成。
8. 我能把图片、文档、日志、压缩包拖进对话框。
9. 我能直接粘贴截图、图片、文档或一段长文本。
10. 附件有预览、有大小/类型提示、有失败状态。
11. Agent 能知道附件是什么，并把可读摘要纳入上下文。
12. 不支持的附件类型不会静默失败，而是明确提示。
```

### 2.2 前台不暴露的工程概念

普通用户不需要看到：

```text
cwd
worktree
PR
subagent
token
raw metadata
raw file id
raw JSON schema
```

前台应该显示：

```text
当前游戏项目
已上传 3 个文件
图片已加入上下文
文档已提取摘要
消息发送失败，可重试
这次修改会影响 2 个文件，请确认
```

---

## 3. P0-UX 功能分层

### P0-UX-A：会话基础

| 状态 | Task | 验收 |
|---|---|---|
| [~] | 会话列表 | 当前已有 `AgentSessionSidebar.tsx`；需要跑 UI 验证切换、加载、空状态。 |
| [~] | 新建会话 | 当前有 `onNewSession` 和侧栏加号；需要确认选中项目归属是否正确。 |
| [~] | 重命名会话 | 当前侧栏有重命名 UI，后端有 session PATCH；需要验证失败状态和空标题处理。 |
| [~] | 归档会话 | 当前侧栏有归档 UI，后端用 DELETE 归档；需要确认归档后 active session 行为。 |
| [ ] | 删除/恢复策略 | 明确“归档”与“永久删除”的产品区别；P0 只做归档，不做永久删除。 |
| [ ] | 对话绑定项目显示 | 每个会话卡片显示项目名、项目头像或项目标识；未绑定时显示“未绑定项目”。 |
| [ ] | 用户头像 / Agent 头像 | 用户、Agent、系统消息有稳定视觉区分；项目 Agent 和 Butler 不混淆。 |

### P0-UX-B：消息基础动作

| 状态 | Task | 验收 |
|---|---|---|
| [~] | 复制消息 | `Thread.tsx` 已有复制 UI；需要运行验证 markdown、代码块、长文本复制效果。 |
| [ ] | 编辑用户消息 | 单条用户消息可进入编辑态；保存后创建新分支或新一轮发送，不能静默覆盖历史。 |
| [ ] | 重新发送用户消息 | 用户消息可一键复制到输入框或直接重发；重发前显示将创建新回复。 |
| [ ] | 重新生成 Assistant 回复 | Assistant 消息可重新生成；新回复要保留旧回复分支或替换策略明确。 |
| [ ] | 删除/隐藏消息 | P0 不做永久删除；先做“隐藏/归档消息”或暂不做，避免破坏上下文链。 |
| [ ] | 发送失败重试 | 失败消息显示错误原因和“重试”按钮；重试复用原始输入和附件引用。 |
| [ ] | 停止生成 | 停止生成后状态落库；最终报告区分“用户停止”和“运行失败”。 |
| [ ] | 继续生成 | 回答被截断或用户停止后，可继续生成；继续时保留已有上下文。 |

### P0-UX-C：输入框与快捷体验

| 状态 | Task | 验收 |
|---|---|---|
| [~] | 基础文本输入 | 当前 `ComposerPrimitive.Input` 已有；需要验证中文输入法、换行、快捷键。 |
| [ ] | Enter / Shift+Enter | 明确发送与换行规则，并在 tooltip 中提示。 |
| [ ] | 粘贴长文本 | 长文本粘贴后能正常滚动，不撑坏布局；超过阈值时提示转为附件或摘要。 |
| [ ] | `/` 指令入口 | 先支持少量高频指令：`/想法`、`/原型`、`/样板`、`/体检`、`/发布`、`/管家`。 |
| [ ] | `@` 引用入口 | 先支持：`@当前项目`、`@日志`、`@资源`、`@预览`、`@知识库`。 |
| [ ] | 输入草稿保存 | 切换会话或页面后草稿不丢；P0 可先存在前端本地。 |

### P0-UX-D：附件上传

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 对话附件数据模型 | 先读现有上传/资产 API，再决定表结构或 metadata 扩展；不得直接猜字段。 |
| [ ] | 上传文件按钮 | 输入框内上传按钮真正选择文件并挂到当前待发送消息，不只是打开 Files tab。 |
| [ ] | 拖拽上传 | 文件拖进对话框后出现附件卡片。 |
| [ ] | 上传进度 | 大文件有进度、失败、取消状态。 |
| [ ] | 附件大小限制 | 前端和后端都有大小限制提示；限制值从配置或实现中读取。 |
| [ ] | 附件类型识别 | 图片、文本、Markdown、JSON、日志、PDF、docx、zip 分类型展示。 |
| [ ] | 附件预览 | 图片显示缩略图；文本/日志显示摘要；二进制显示文件名、大小、类型。 |
| [ ] | 附件删除 | 发送前可移除附件；发送后按策略保留引用。 |

### P0-UX-E：粘贴图片 / 文档 / 截图

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 粘贴图片 | 从剪贴板粘贴图片时生成附件卡片和预览。 |
| [ ] | 粘贴截图 | Windows 截图粘贴后可发送，并进入上下文。 |
| [ ] | 粘贴文件 | 从文件管理器复制文件后粘贴到输入框，走同一附件流程。 |
| [ ] | 粘贴富文本 | 粘贴网页/文档片段时保留纯文本，同时可记录来源格式。 |
| [ ] | 粘贴失败提示 | 剪贴板内容无法读取时明确提示，不静默失败。 |

### P0-UX-F：附件进入 Agent 上下文

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 附件保存引用 | 每个附件有稳定引用，能和 message/session/project 关联。 |
| [ ] | 文本提取 | txt、md、json、log 等可提取文本并限制长度。 |
| [ ] | 图片上下文 | 图片不直接塞大 base64；保存文件引用、尺寸、缩略图、必要时多模态摘要。 |
| [ ] | PDF / docx 摘要 | P0 可先保存文件引用和基础元信息；摘要提取作为 P1。 |
| [ ] | zip 处理 | P0 不自动解压执行；只列文件名或提示需用户确认。 |
| [ ] | 上下文预算 | 附件摘要进入 `contextSnapshot` 或消息 metadata 时有长度限制和来源引用。 |
| [ ] | Evidence 绑定 | 附件被 Agent 用作证据时，最终回答能引用附件名和消息。 |

### P0-UX-G：状态与错误体验

| 状态 | Task | 验收 |
|---|---|---|
| [ ] | 发送中状态 | 用户消息发送中有 loading，不重复点击导致重复发送。 |
| [ ] | Agent 运行中状态 | 显示“正在思考/读取项目/调用工具/生成回复”等阶段，不只转圈。 |
| [ ] | 失败原因 | 网络失败、模型失败、工具失败、附件失败区分显示。 |
| [ ] | 重试入口 | 失败卡片有重试按钮。 |
| [ ] | 离线/运行时未就绪 | runtime 未就绪时输入框不假装可用，给设置入口。 |
| [ ] | 空状态 | 新会话给 3-5 个游戏开发入口：做原型、修 bug、生成素材、看日志、准备发布。 |

---

## 4. 建议实施顺序

不要一次性全做。按以下切片推进：

### Slice 0：UX 现状审查，不改代码

目标：让新 Agent 先基于真实代码列出现状，不重复本文猜实现。

必读文件：

```text
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AssistantUiChatSurface.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\assistant-ui\Thread.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AgentSessionSidebar.tsx
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\api.ts
G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\contracts.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\sessionStore.ts
G:\TapTap_Maker\MCP\apps\server\src\agent\sessionRepository.ts
G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts
```

交付：

```text
当前已具备 / 半完成 / 未实现 / 第一代码切片建议
```

### Slice 1：消息动作闭环

目标：先让纯文本消息体验稳定。

范围：

```text
复制
编辑后重新发送
失败重试
重新生成
停止生成状态
```

验收：

```text
1. 不破坏现有会话列表和消息分页。
2. 编辑/重发不会静默覆盖历史消息。
3. 失败重试能复用原始输入。
4. typecheck/build 通过。
```

### Slice 2：附件数据与上传入口

目标：建立附件最小闭环。

范围：

```text
选择文件 -> 附件卡片 -> 上传/保存引用 -> 随消息发送 -> 消息中展示附件
```

验收：

```text
1. 图片、txt、md、json、log 至少能作为附件发送。
2. 附件有文件名、大小、类型、状态。
3. 失败有错误提示。
4. 后端有持久化或稳定文件引用。
5. 不把大文件内容直接塞进消息 content。
```

### Slice 3：粘贴与拖拽

目标：把用户最常用的截图/文件拖拽接上。

范围：

```text
粘贴图片
粘贴截图
拖拽文件
粘贴长文本
```

验收：

```text
1. 截图粘贴后出现图片附件预览。
2. 文件拖拽后出现附件卡片。
3. 长文本不撑坏输入框。
4. 不支持的剪贴板内容有提示。
```

### Slice 4：附件进入上下文

目标：Agent 真正知道用户发了什么附件。

范围：

```text
文本提取
图片引用
附件摘要
context snapshot
最终回答引用附件
```

验收：

```text
1. 文本/日志附件能生成受限长度摘要。
2. 图片附件能被作为图片引用进入多模态或后续处理链路。
3. Agent 最终回答能说清使用了哪个附件。
4. 附件不会无限占用上下文。
```

### Slice 5：视觉打磨与项目身份

目标：让它像游戏开发产品，而不是裸聊天框。

范围：

```text
用户头像
Agent 头像
项目头像/项目名
Butler / Project Agent 身份区分
空状态入口
发送状态
```

---

## 5. 新对话启动提示词

你把整个 docs 丢给新对话后，可以让它先执行下面这段：

```text
请先不要做多 Agent、知识库、Butler、Maker 构建链路或 Agent Orchestrator。

第一目标：补齐 P0-UX 基础聊天体验。

必须先阅读 docs：
1. README-agent-dialogue-doc-pack.md
2. task.md
3. 14-p0-ux-chat-foundation-and-attachment-roadmap.md

然后读取当前项目真实文件：
1. G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AssistantUiChatSurface.tsx
2. G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\assistant-ui\Thread.tsx
3. G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AgentSessionSidebar.tsx
4. G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\api.ts
5. G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\contracts.ts
6. G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts
7. G:\TapTap_Maker\MCP\apps\server\src\agent\sessionStore.ts
8. G:\TapTap_Maker\MCP\apps\server\src\agent\sessionRepository.ts
9. G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts

执行方式：
1. 先输出当前基础聊天体验已具备、半完成、未实现清单。
2. 再选一个最小代码切片，优先从消息动作闭环或附件上传入口开始。
3. 修改前列出要改的文件、数据结构、API、验证命令。
4. 不得猜字段、路径、schema；读不到就停下问我。
5. 修改后运行 typecheck/build。
6. 最后更新 09 task 清单对应勾选状态。
```

---

## 6. 与后续 Agent 能力的关系

P0-UX 不是独立小功能，它是后续所有 Agent 能力的入口。

| 后续能力 | 依赖的 P0-UX 基础 |
|---|---|
| Project Game Agent | 稳定文本消息、会话绑定项目、消息重试、上下文快照 |
| Asset Sidecar Butler | 图片/文件附件、粘贴截图、附件预览、附件 provenance |
| 快捷管家 | 跨会话切换、对话标题、历史摘要、引用旧消息 |
| Maker 构建调试 | 日志文件上传/粘贴、失败重试、最终证据引用 |
| UrhoX 知识库 | 文档附件、长文本摘要、来源引用 |
| subagent runner | 子任务结果回传、长输出折叠、消息分支 |

---

## 7. P0-UX 验收总表

P0-UX 通过条件：

```text
[ ] 会话可新建、切换、重命名、归档。
[ ] 当前项目归属清晰显示。
[ ] 用户/Agent/系统消息视觉区分清晰。
[ ] 消息可复制。
[ ] 用户消息可编辑后重新发送。
[ ] 失败消息可重试。
[ ] Assistant 回复可重新生成。
[ ] 可停止生成，停止状态可见。
[ ] 输入框支持中文输入法、换行、长文本。
[ ] 上传文件按钮可以把文件挂到当前消息。
[ ] 支持拖拽文件到对话框。
[ ] 支持粘贴截图/图片。
[ ] 图片附件有预览。
[ ] 文本/日志附件有摘要或可展开预览。
[ ] 附件与 message/session/project 有稳定关联。
[ ] 附件进入上下文时有长度限制和来源引用。
[ ] 不支持的附件类型有明确提示。
[ ] typecheck/build 通过。
[ ] 文档清单和 task 勾选同步更新。
```

---

## 8. 本文档证据来源

- `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AssistantUiChatSurface.tsx`
- `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\assistant-ui\Thread.tsx`
- `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\components\AgentSessionSidebar.tsx`
- `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\api.ts`
- `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\contracts.ts`
- `G:\TapTap_Maker\MCP\apps\server\src\agent\routes.ts`
- `G:\TapTap_Maker\MCP\apps\server\src\agent\sessionStore.ts`
- `G:\TapTap_Maker\MCP\apps\server\src\lib\db.ts`
