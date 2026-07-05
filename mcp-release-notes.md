# Maker MCP 更新日志

## @taptap/maker@0.0.22

- 支持异步构建。
- 支持 IDE 环境变量。
- 更新游戏预览链接。

## @taptap/maker@0.0.21

- 新增支持 Trae / Trae Solo 系列自动安装 Maker MCP。
- 新增支持 WorkBuddy 自动安装 Maker MCP。
- 新增支持 OpenCode 自动安装 Maker MCP。
- 新增通用 MCP JSON 配置示例，方便更多 AI 编辑器手动接入。
- 增强配置文件兼容性，支持 JSON / JSONC 等常见配置格式。

## @taptap/maker@0.0.20

- 优化 Maker MCP Roots 项目识别，优化本地多项目切换后 proxy tools 稳定性。
- 优化首次 `taptap-maker init` 的 AI 引导。
- 修复 Proxy 相关 bug。

## @taptap/maker@0.0.19

- 新增“创建新项目”支持，`taptap-maker init` 可直接创建 Maker 项目。
- 新增 3D 模型生成工具，开放 `create_3d_model_task` / `query_3d_model_task`。
- 优化本地更新流程，新增 `taptap-maker upgrade` 和 `agents update`。

## @taptap/maker@0.0.18

- 支持本地图片作为 MCP 工具参考，覆盖生图参考图、改图输入/参考图、批量生图参考图、视频参考图。
- 优化批量生图、生成视频等长任务调用稳定性，支持进度/心跳透传，避免本地过早超时。
- 新增 `query_video_task`，支持查询视频任务、释放并发额度，并自动落盘已完成视频结果。
- 视频结果落盘增加去重，同一任务重复查询不会重复下载大视频。

## @taptap/maker@0.0.17

- 修复 macOS 上 AI 客户端异常退出后，Maker MCP proxy / 子进程可能残留并持续占用 CPU 的问题。
- `taptap-maker doctor` 增加常见问题自检：可提示残留进程、首次安装后需重启 AI/新开对话、AI 当前目录和 Maker 项目目录不一致等问题。
- 优化首次拉取 Maker 项目代码的重试策略，降低 Maker server 准备仓库较慢时 clone 失败的概率。

## @taptap/maker@0.0.17-beta.1

- 新增 Python 环境的安装和依赖。
- 支持本地 Lua 代码预编译和检查，提前检查语法、API、变量，减少运行游戏后才发现 bug 的情况。



