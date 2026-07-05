# TapTap Maker / UrhoX 游戏开发 Agent IDE 对话交互文档包

生成日期：2026-07-04

## 文档清单

1. `01-agent-dialogue-workflow-report.md`
   - 对话体验技术报告主体。
   - 覆盖模式路由、准则判断、证据门禁、执行门禁、验证闭环、哨兵、回传、销毁、token 策略。

2. `02-built-in-prompts.md`
   - 可直接接入后端的内置提示词草案。
   - 包含 Orchestrator、Rule Gate、Evidence Gate、Planner、Builder、Verifier、Sentry、Reporter、Maker MCP Boundary、Project Game Agent、Asset Sidecar Butler、subagent dispatch 的提示词结构。

3. `03-integration-plan-taptap-maker-urhox.md`
   - 面向 `G:\TapTap_Maker\MCP` 现有代码的接入计划。
   - 明确复用哪些表、API、组件、上下文压缩、action preview、runtime provider。

4. `04-ux-and-runtime-event-spec.md`
   - 前台交互、状态条、确认卡、后台事件、长任务回传、取消/销毁协议。
   - 补充游戏开发板块、快捷管家板块、资源侧栏管家 UX。

5. `05-mature-agent-product-patterns.md`
   - 成熟 Agent 产品模式调研。
   - 覆盖模式划分、`/` 指令、`@` 引用、文件读写创建、权限、联网搜索、摘要/压缩、当前项目缺口和实现优先级。

6. `06-agent-layering-and-memory-architecture.md`
   - Agent 分层架构、快捷管家与记忆管理。
   - 覆盖 Global Butler、Project Game Agent、Asset Production / Asset Sidecar、用户喜好、全局记忆、项目记忆、资产 provenance、跨对话检索、记忆治理。

7. `07-ttmevolve-benchmark-and-architecture-lessons.md`
   - 基于本地 `TTMEvolve` 仓库 docs/ADR/README/API 的对标分析。
   - 提炼 Session-scoped runtime、RuntimeEventBus、Evidence Bundle、Progressive Context Loader、Plan v2、Project Introspection、skill packs、typed sub-goal DAG、Feature 状态机。

8. `08-maker-mcp-boundary-single-agent-subagent-roadmap.md`
   - 本轮新增重点文档。
   - 明确 Maker MCP 绑定边界、单 Agent + subagent 路线、游戏开发板块、快捷管家板块、资源侧栏管家，以及如何裁剪 `multi-agent-game-studio`。

9. `task.md`
   - 完整开发大纲与 task 清单。
   - 用 `[x]` / `[~]` / `[ ]` / `[!]` 标注已完成、半完成、未完成、风险项。
   - 后续研发应优先看这个文件。

10. `10-quality-audit-and-customized-target.md`
    - 最终质检与搜索提纯。
    - 明确第一阶段定制目标：`Maker-bound Chat-first Stage-aware Single Agent + Butler P0`。
    - 反向审视多 Agent、模式、Maker MCP、记忆、资源管家的优先级和风险。

11. `11-game-development-stage-assistance-and-product-knowledge.md`
    - 本轮新增游戏研发方向文档。
    - 覆盖 Concept、Pre-production、Prototype、Vertical Slice、Production、Alpha、Beta、Release、Live Ops 每阶段 Agent 应提供的帮助、证据要求和门禁。
    - 补入 `幻海航迹` 的项目事实、截图观察和对 Agent IDE 的启发。

12. `12-urhox-distilled-knowledge-base-plan.md`
    - 本轮新增 UrhoX 蒸馏文档知识库方案。
    - 明确 `urhox-distilled-docs` 的本地克隆路径、目录映射、知识源优先级、YogaUI/NanoVG/三层架构/存档/资源生命周期首批接入方式。
    - 明确蒸馏文档是参考知识库，不替代当前项目文件、MCP schema、日志和引擎定义。

13. `13-game-architecture-patterns-for-maker-agent.md`
    - 本轮新增成熟游戏架构检查点文档。
    - 覆盖 game loop、Scene/Node/Component、状态机、事件生命周期、资源、存档、多人 server-authority、UI 分层、不同游戏类型架构蓝图。
    - 将架构知识转成 Agent 代码生成和审查的 P0/P1/延后边界。

14. `14-p0-ux-chat-foundation-and-attachment-roadmap.md`
    - 本轮新增 P0-UX 基础聊天体验路线图。
    - 覆盖会话切换/重命名/归档、头像和项目身份、消息复制/编辑/重发/重新生成/停止/继续、上传文件、拖拽文件、粘贴图片/截图/文档、附件预览、附件进入上下文。
    - 明确这块要排在 Agent Orchestrator、Maker MCP、知识库和 Butler 前面先做。

15. `15-maker-agent-harness-design.md`
    - 本轮新增 Maker Agent Harness 正式设计文档。
    - 明确 Harness 不是提示词、不是 UI、不是固定多 Agent 工作室，而是把规则、阶段、上下文、知识库、工具权限、动作预览、证据、验证和 UI timeline 串起来的执行外壳。
    - 吸收旧 `Multi-Agent Game Development Framework v5.1` 的构建前置、增量验证、文件即通信、Project Brain、阶段门禁和 QA 闭环思想，但当前落地为单 Project Game Agent + 可选 subagent 的成熟产品路线。

## 推荐阅读顺序

如果要理解全局：

```text
01 -> 08 -> 14 -> 15 -> 11 -> 12 -> 13 -> 09 -> 10
```

如果要直接研发：

```text
09 -> 14 -> 15 -> 03 -> 04 -> 11 -> 12 -> 13 -> 02
```

如果要设计管家和记忆：

```text
06 -> 12 -> 08 -> 10
```

如果要看外部产品和 TTMEvolve 对标：

```text
05 -> 07 -> 11 -> 12 -> 13 -> 08
```

## 最终方向

第一阶段不建议做完整 multiple agent studio。推荐目标是：

```text
Maker-bound Chat-first Stage-aware Single Agent + Butler P0
```

也就是：

```text
游戏开发板块：先补齐基础聊天体验，再做单项目开发、阶段判断、GDD/原型/垂直切片/制作/QA/发布、写代码、读日志、构建预览、调试、资源接入。
快捷管家板块：跨项目、跨对话、跨记忆，找信息、判断方向、回答疑问、整理下一步。
资源侧栏管家：素材方向判断、本地/互联网检索、prompt 优化、Maker 生成前确认、provenance 记录。
知识库底座：urhox-distilled-docs + YogaUI + NanoVG + Urho3D 相近官方资料，但所有实现结论以当前项目文件、MCP schema、日志和引擎定义为准。
```

## 当前已确认的本地基础

来自 `G:\TapTap_Maker\MCP` 当前代码核对：

- 已有 `agent_sessions`、`agent_messages`、`agent_context_snapshots`、`agent_conversation_summaries`、`agent_action_previews`。
- 已有 `asset_provenance`、`tasks`、`generations`。
- 当前 `AgentMode` 为 `observe` / `draft` / `execute`。
- 当前 `AgentActionKind` 为 `refresh_tools` / `create_diagnostic_bundle` / `mcp_package_status` / `terminal_snapshot` / `browser_probe`。
- 当前 `tools.json` 工具名为：`batch_generate_images`、`generate_image`、`edit_image`、`create_video_task`、`query_video_task`、`text_to_music`、`create_3d_model_task`、`query_3d_model_task`、`maker_status_lite`、`maker_build_current_directory`。

## 证据来源

本包综合了：

- 本地 `G:\TapTap_Maker\MCP` 源码和 `tools.json`。
- 本地 `C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\TTMEvolve` docs/ADR/API/README。
- 上传的 `multi-agent-game-studio.zip` 解压内容。
- 外部官方资料：Cursor Agent / Plan Mode / Subagents / Rules、Claude Code Commands / Permissions / Memory / Subagents、Codex MCP / AGENTS.md / Subagents / Permissions / Memories、Windsurf Cascade / Memories、VS Code Chat Checkpoints。
- 本地 `C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs`。
- 本地 `G:\TapTap_Maker\Azure Mirage` 的 `幻海航迹` 项目配置、架构文档、路线图、TideClaim 模块文档和截图。
- 外部官方/一手资料：Unity GDD / Build Automation / LiveOps、Rami Ismail Prototype / Vertical Slice、Game Programming Patterns、Urho3D Scene / Events / Networking / UI / ResourceCache、Yoga Styling、NanoVG。
- 本地 `G:\TapTap_Maker\MCP` Agent UI/会话/消息相关源码：`AssistantUiChatSurface.tsx`、`Thread.tsx`、`AgentSessionSidebar.tsx`、`api.ts`、`contracts.ts`、`routes.ts`、`sessionStore.ts`、`db.ts`。

## 下一步

后续研发先从 `task.md` 的 P0-UX 与 Harness Runtime Event Contract 开始，再进入 P0-A 到 P0-M：

```text
P0-UX Chat Foundation
P0-L Maker Agent Harness / Runtime Event Contract
P0-A Dialogue Orchestrator
P0-B Project Introspection
P0-C Action Preview 与权限
P0-D Maker MCP Tool Authority
P0-E 文件服务
P0-F 构建、预览、日志验证
P0-G Evidence Bundle
P0-J Game Stage Router
P0-K UrhoX Knowledge Base Index
P0-M Game Architecture Guard
```

不要第一步就做完整 Studio Mode。
