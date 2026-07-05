# TapTap Maker Plus 本地开发文档

日期：2026-06-26
工作区：`G:\TapTap_Maker\MCP`

## 当前规则

- 后续开发以中文文档为准。
- 当前主线目录：`docs/Agent/`。旧 `super-ai-game-ide-zh-CN` 已归档到 `docs/archive/`，只作为历史资料。
- 英文提示词、英文规划和旧 docs 已本地存档到 `local-docs/archive-2026-06-26/`。
- `docs/` 和 `local-docs/` 都已加入 `.gitignore`，只作为本地协作资料，不再上传 Git。

## 当前开发重点

Stage A 视频多模态画布已经进入可用收口状态。Phase 5A 的首页改版已被用户否决并本地撤回，后续不要继续改首页；当前主线改为沿着 Phase 5B 推进设置页结构化、runtime/log/diagnostics 可见性和 Inspector 信息密度整理。

视频画布后续只处理使用中暴露的 P0 bug，不继续扩功能面。

下一轮不要一开始做：

- 全局/全能画布入口恢复；
- Agent runtime；
- 插件市场；
- 完整 3D 画布；
- 大规模重画常规工作室 UI。

Phase 5A 当前保留：

- 不继续改首页；
- 不乱改文件管理器 UI；
- 不恢复全局/全能画布入口；
- 不做 Agent runtime；
- 不做插件市场。

下一轮优先：

- 设置页结构化；
- runtime/log/diagnostics 的可见性。

## 阅读顺序

1. `docs/archive/super-ai-game-ide-zh-CN/README.md`
2. `docs/archive/super-ai-game-ide-zh-CN/GOALS.md`
3. `docs/archive/super-ai-game-ide-zh-CN/implementation-roadmap.md`
4. `docs/archive/super-ai-game-ide-zh-CN/quality-gates.md`
5. 需要 schema 或工具边界时，读取真实 `tools.json` 和相关源码。

说明：旧的 `docs/NEXT_THREAD_HANDOFF.md` 已归档到 `local-docs/archive-2026-06-26/NEXT_THREAD_HANDOFF.md`，不再作为当前必读入口。

## 不变边界

```text
Workbench UI
  -> Fastify Local Server
    -> Project MCP Runtime
      -> @taptap/maker stdio MCP server
        -> Maker MCP tools
          -> selected local TapTap Maker project
```

不绕过 Fastify/MCP runtime，不猜字段名、路径或 JSON 结构。
