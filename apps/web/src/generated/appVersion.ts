export const appVersion = {
  "appId": "taptap-maker-plus",
  "productName": "TapTap Maker Plus",
  "windowTitle": "TapTap Maker Plus",
  "displayVersion": "v0.14.1",
  "packageVersion": "0.14.1",
  "channel": "ALPHA",
  "publisher": "TapTap Maker",
  "description": "TapTap Maker 本地桌面工作台",
  "announcementTitle": "v0.14.1 Agent 对话与开发体验预览",
  "announcementBody": "## v0.14.1 Agent 对话与开发体验预览\n\n这个版本继续收口游戏开发页、桌面外观、MCP 版本提示和 Agent 对话基础体验。当前 `v0.14.1` 仍只作为分支源码同步，不发布到正式更新源。\n\n### 更新内容\n\n* 游戏开发页继续修复 TapTap Maker 原生预览容器、隐藏预览、刷新遮罩、登录态设置入口和桌面开发启动流程。\n* 设置页拆分资源生成和游戏开发相关配置，减少运行时、更新、开发设置混在一起的问题。\n* Agent 对话页补齐模型选择、思考程度、消息动作、附件/粘贴、停止生成和调试对话骨架，继续向正式 Agent IDE 对话框收口。\n* Agent UI 调试页补充 thinking、timeline、工具调用、diff、命令、MCP、Markdown、代码块、表格、图片和多媒体输出等样式骨架。\n* MCP 包更新弹窗按目标版本截取更新日志，避免把所有 MCP 版本日志混在同一个弹窗里。\n* 应用 logo、favicon 和 Tauri 桌面图标切换到 TapTap Maker Plus 新图标资源。\n* 仓库协议切换为 MPL-2.0。\n\n### 下一步优先级\n\n下一步优先接聊天 Agent 的基础执行闭环：读取用户选择的项目/文件/图片上下文，接入 Codex 基础指令和工具能力，支持文件新增/修改、Maker MCP 调用、构建、日志读取和最终结果汇报。先做“能通过对话修改游戏”的最小可用版本，再继续扩 Butler、subagent、长期记忆和完整工作室模式。\n\n### 已知说明\n\nAgent 现在还没有完整 Harness、Evidence Bundle、文件 action preview、Maker tool authority 和游戏阶段门禁；文件修改、构建和资源生成能力需要在下一轮按门禁补齐。TapTap Maker 登录会话仍依赖桌面端 WebView 环境；如果远程 Maker 页面结构变化，预览容器可能需要重新适配。",
  "announcementMarkdown": "## TapTap Maker Plus Alpha 公告\n\n欢迎来到 TapTap Maker Plus。它现在还是 **Alpha 版本**，但已经可以作为一个本地桌面工作台，帮你把 TapTap Maker 项目、MCP Runtime、素材管理和常用生成流程放到同一个地方处理。\n\n### 你现在可以先用起来的部分\n\n* 接入本地 TapTap Maker 项目，进入工作台继续制作\n* 管理 MCP 包、本地运行时和项目工具列表\n* 扫描素材库，整理图片、视频、音乐和 3D 资源\n* 使用图像、视频、音乐和 3D 工作室处理生成任务\n* 在视频多模态画布里组织分镜、参考素材和提示词流程\n* 查看任务记录、运行状态和错误信息\n\n### 这还是一个正在长大的版本\n\n有些地方还会粗糙，比如首次启动、项目识别、MCP 安装、网络环境、错误提示和个别页面的完成度。重要项目建议保留独立备份；如果你看到某个流程绕、卡、提示看不懂，基本都值得反馈。\n\n### 遇到问题可以直接反馈\n\n如果软件卡在启动页、白屏、闪退、MCP 安装失败、项目无法绑定，或者生成任务结果不对，可以把截图、操作步骤和诊断包一起发来。即使只有一句“我点了这里没反应”，也比憋着强。\n\n> 这是云端公告不可用时显示的本地备用公告。",
  "announcements": [
    {
      "title": "静态更新清单",
      "body": "版本号和更新日志来自本地 app-version.json。"
    },
    {
      "title": "v0.14.1 Agent 对话与开发体验预览",
      "body": "## v0.14.1 Agent 对话与开发体验预览\n\n这个版本继续收口游戏开发页、桌面外观、MCP 版本提示和 Agent 对话基础体验。当前 `v0.14.1` 仍只作为分支源码同步，不发布到正式更新源。\n\n### 更新内容\n\n* 游戏开发页继续修复 TapTap Maker 原生预览容器、隐藏预览、刷新遮罩、登录态设置入口和桌面开发启动流程。\n* 设置页拆分资源生成和游戏开发相关配置，减少运行时、更新、开发设置混在一起的问题。\n* Agent 对话页补齐模型选择、思考程度、消息动作、附件/粘贴、停止生成和调试对话骨架，继续向正式 Agent IDE 对话框收口。\n* Agent UI 调试页补充 thinking、timeline、工具调用、diff、命令、MCP、Markdown、代码块、表格、图片和多媒体输出等样式骨架。\n* MCP 包更新弹窗按目标版本截取更新日志，避免把所有 MCP 版本日志混在同一个弹窗里。\n* 应用 logo、favicon 和 Tauri 桌面图标切换到 TapTap Maker Plus 新图标资源。\n* 仓库协议切换为 MPL-2.0。\n\n### 下一步优先级\n\n下一步优先接聊天 Agent 的基础执行闭环：读取用户选择的项目/文件/图片上下文，接入 Codex 基础指令和工具能力，支持文件新增/修改、Maker MCP 调用、构建、日志读取和最终结果汇报。先做“能通过对话修改游戏”的最小可用版本，再继续扩 Butler、subagent、长期记忆和完整工作室模式。\n\n### 已知说明\n\nAgent 现在还没有完整 Harness、Evidence Bundle、文件 action preview、Maker tool authority 和游戏阶段门禁；文件修改、构建和资源生成能力需要在下一轮按门禁补齐。TapTap Maker 登录会话仍依赖桌面端 WebView 环境；如果远程 Maker 页面结构变化，预览容器可能需要重新适配。"
    }
  ]
} as const;
