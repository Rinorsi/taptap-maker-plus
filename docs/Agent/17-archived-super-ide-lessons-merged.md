# 17. 旧 Super AI Game IDE 文档合并记录

状态：本文件把 `docs/archive/super-ai-game-ide-zh-CN/` 中仍然有价值、且不和当前 Agent 主线冲突的内容合并进 `docs/Agent/`。归档目录只作为历史资料，不再作为任务来源。

当前唯一可打勾任务源：`docs/Agent/task.md`。

---

## 1. 文档收口规则

- 当前开发主线只看 `docs/Agent/`。
- 任务、优先级、完成状态只写在 `docs/Agent/task.md`。
- 旧 `super-ai-game-ide-zh-CN` 目录不再维护，不再同步为开发合同。
- 旧文档中的 Pi-only、全局画布优先、插件市场优先、Studio Mode 优先等路线，已被当前 Chat-first Agent / Codex-capable / Maker Agent Harness 路线覆盖。
- 旧文档如果和当前项目文件、`tools.json`、运行日志、真实 schema 冲突，一律以当前事实为准。

---

## 2. 从旧文档保留的有效边界

### 2.1 Schema gate 仍然有效

来自旧 `quality-gates.md`、`open-questions.md`、`media-editing-libraries.md` 的有效结论：

- Maker MCP 工具名、字段、required、enum 只以当前 `tools.json` 或实时 tools/list 为准。
- 不允许为了 UI 先行而提交不存在的工具字段。
- 图像 mask、outpaint、remove-object、图层编辑等能力，只有真实 schema 暴露后才能进入正式调用参数。
- `create_video_task`、`query_video_task`、`text_to_music`、`create_3d_model_task`、`query_3d_model_task` 必须按真实 schema 和轮询规则处理。

这些规则应合并到 `task.md` 的 Tool Authority、Evidence Gate、Validation Gate 任务中。

### 2.2 画布经验只作为 Agent 输出和 artifact 参考

旧视频多模态画布 P0 的经验仍可保留：

- 素材节点必须有稳定身份，不只靠显示名。
- Prompt token 需要绑定素材引用，而不是只保留 `@图1` 这种文本。
- Payload / Sources / Issues / Raw result 的可视化对调试有价值。
- 结果回流要识别 image、video、audio、model、last-frame 等资产。
- 长任务必须展示 task ID、status、轮询间隔、raw result 和 retry guidance。

但这些不再意味着“继续扩全局画布”。当前优先级是聊天 Agent 修改游戏闭环；画布经验只用于 Agent timeline、artifact 卡片和资源上下文设计。

### 2.3 首页/设置/运行时经验保留为产品边界

旧文档里关于首页和设置的有效结论：

- 首页项目卡大改曾被否决；后续不要无指令重画首页。
- 文件管理器/资产库 UI 不作为自由改动范围，除非用户点名具体问题。
- 设置页可以结构化，但要避免把运行时、资源生成、游戏开发、软件更新混成一页。
- Runtime / build log / diagnostics 适合放在 Inspector 或明确的运行时设置区，不要塞进主对话正文。

### 2.4 媒体与 3D 管线边界

旧媒体计划仍可作为边界：

- 图像生成/编辑第一阶段以 Maker MCP prompt/reference 能力为主，不先做完整本地图像编辑器。
- 视频第一阶段以 create/query task、素材引用、结果回流和长任务状态为主，不先做完整 timeline editor。
- 音频第一阶段以 compact player、任务状态和结果复用为主，不先做完整 DAW。
- 3D 生成保留专用工作室和模型包治理，不强塞进当前聊天 Agent 的 P0；聊天 Agent 只需要能读取/引用/调用现有 3D 工具。

### 2.5 插件生态后置

旧插件文档的有效结论：

- 不从 marketplace 开始。
- P0 只做 first-party extension points。
- manifest、permission、sandbox、signature、compatibility checks 没准备好前，不执行第三方插件代码。
- Agent Skill Pack 可以作为后续方向，但不能抢在聊天 Agent 修改游戏闭环之前。

### 2.6 质量门禁保留

旧质量门禁中仍有效的规则：

- 代码变更前先读真实文件、schema、日志、配置。
- docs-only 可以不跑完整构建；代码变更至少跑相关 typecheck。
- UI 问题需要尽量基于实际截图/DOM/运行结果判断。
- 生成任务、删除资产、覆盖文件、构建发布都需要确认风险和证据。
- 最终回复要写清：改了什么、验证了什么、没验证什么。

这些规则已和当前用户 `AGENTS.md` 要求一致，应沉淀到 Harness Rule Gate / Evidence Gate / Validation Gate。

---

## 3. 明确废弃的旧路线

- PiRuntimeBridge 作为唯一 runtime 主线：废弃。Pi 只可作为参考。
- Mastra 主线：废弃。
- 先做全局/全能画布：暂停，不作为当前主线。
- 先做插件市场：后置。
- 先做 Studio Mode / multi-agent studio：后置。
- 旧 Super AI Game IDE 目录作为开发合同：废弃，已归档到 `docs/archive/super-ai-game-ide-zh-CN/`。

---

## 4. 合并到当前 Agent 主线的方式

这些旧经验不再新增独立任务清单，只映射到 `task.md` 中已有或下一步要新增的任务：

- Schema gate -> Maker MCP Tool Authority / Tool schema resolver。
- 画布 artifact 经验 -> 正式对话 timeline / artifact 卡片 / 附件上下文。
- 媒体管线边界 -> 图片上下文、Maker MCP 参考图、资源生成确认。
- 首页设置经验 -> 设置页和 Inspector 的局部 UI 规则。
- 插件生态 -> 后置任务，不进入 P0。
- 质量门禁 -> Rule Gate / Evidence Gate / Validation Gate / Evidence Bundle。

如果后续要更新进度，只更新 `docs/Agent/task.md`，不要在本文件打勾。

