# Maker MCP 本地开发工具清单

日期：2026-06-29  
工作区：`G:\TapTap_Maker\MCP`  
MCP 包：`@taptap/maker`  
npm registry 当前版本：`0.0.21`

## 1. 当前开放的 MCP

当前只开放一个 MCP：

| MCP | 启动方式 | 说明 |
| --- | --- | --- |
| `@taptap/maker` | `taptap-maker` stdio runtime | TapTap Maker 项目生成、状态、构建相关工具。 |

本地启动链路：

```text
Local Server
  -> Project MCP Runtime
    -> @taptap/maker stdio MCP server
      -> Maker MCP tools
```

运行边界：

- 每个 Maker 项目使用独立 MCP runtime。
- runtime 工作目录是对应 Maker 项目根目录。
- 工具列表来自 MCP `tools/list`。
- 当前 `tools.json` 快照中共有 10 个 tool。

## 2. 功能清单汇总

### 状态

#### Maker 状态自检

- Tool：`maker_status_lite`
- 标签：`状态`
- 说明：读取当前 Maker 项目的 MCP、环境、登录、绑定和本地工具链状态。

### 构建

#### 构建当前项目

- Tool：`maker_build_current_directory`
- 标签：`构建`
- 说明：通过 Maker MCP 提交当前项目并触发远端构建，用于构建、预览、验证和提交。

### 图片

#### 批量图片生成

- Tool：`batch_generate_images`
- 标签：`图片`
- 说明：一次提交多张图片生成请求，适合图标、角色变体、贴图和素材批量产出。

#### 图片编辑

- Tool：`edit_image`
- 标签：`图片`
- 说明：对已有图片做风格、背景、内容等编辑，并保存为新的项目资产。

#### 单张图片生成

- Tool：`generate_image`
- 标签：`图片`
- 说明：基于提示词和参考图生成图片，并写入当前 Maker 项目。

### 视频

#### 视频生成任务

- Tool：`create_video_task`
- 标签：`视频`
- 说明：创建文生视频、首帧、首尾帧或多模态参考视频生成任务。

#### 查询视频任务

- Tool：`query_video_task`
- 标签：`视频`
- 说明：查询云端视频任务状态，刷新并发占用和生成结果。

### 音频

#### 音乐生成

- Tool：`text_to_music`
- 标签：`音频`
- 说明：生成游戏背景音乐或歌曲音轨，不用于短音效。

### 3D

#### 3D 模型生成任务

- Tool：`create_3d_model_task`
- 标签：`3D`
- 说明：创建文生模型、图生模型或多视图生模型任务，可选骨骼绑定。

#### 查询 3D 模型任务

- Tool：`query_3d_model_task`
- 标签：`3D`
- 说明：查询 3D 模型任务状态，获取模型路径、预览图和下载结果。

## 3. MCP Tools 总览

| 分类 | Tool | 用途 |
| --- | --- | --- |
| image | `generate_image` | 文生图，生成游戏素材图片。 |
| image | `edit_image` | 基于已有图片进行 AI 改图。 |
| image | `batch_generate_images` | 并行批量生成多张图片。 |
| video | `create_video_task` | 创建视频生成任务。 |
| video | `query_video_task` | 查询视频任务状态并获取结果。 |
| music | `text_to_music` | 根据文本生成音乐。 |
| model3d | `create_3d_model_task` | 创建 3D 模型生成任务。 |
| model3d | `query_3d_model_task` | 查询 3D 模型任务状态并获取结果。 |
| status | `maker_status_lite` | 查询当前 Maker 项目轻量状态。 |
| build | `maker_build_current_directory` | 同步并构建当前 Maker 项目。 |

## 4. Image Tools

### `generate_image`

能做什么：

- 根据文本描述生成图片。
- 生成游戏图标、UI 元素、角色图、贴图、背景图等。
- 支持透明背景。
- 支持参考图。
- 支持指定最终尺寸。

精确参数：

- 必填：`prompt`、`name`、`target_size`
- 可选：`aspect_ratio`、`transparent`、`reference_image`、`reference_images`、`seed`、`thinking_level`、`resolution`、`model`

### `edit_image`

能做什么：

- 对已有图片做 AI 编辑。
- 可按文字要求改背景、加元素、去除内容、改风格。
- 支持参考图和透明背景。

精确参数：

- 必填：`image`、`prompt`、`name`、`target_size`
- 可选：`aspect_ratio`、`transparent`、`reference_images`、`seed`、`thinking_level`、`resolution`、`model`

### `batch_generate_images`

能做什么：

- 一次并行生成多张图片。
- 适合批量生成图标、角色变体、贴图、背景等。

精确参数：

- 必填：`images`

## 5. Video Tools

### `create_video_task`

能做什么：

- 创建视频生成任务。
- 常规情况下会同步等待最终结果。
- 可生成文本视频、首帧视频、首尾帧视频、多模态参考视频。
- 成功后可返回本地项目内视频路径和末帧路径。

精确参数：

- 必填：`mode`
- 可选：`model`、`prompt`、`images`、`videos`、`audios`、`generate_audio`、`resolution`、`ratio`、`duration`、`seed`、`return_last_frame`、`enable_web_search`、`execution_expires_after`

`mode` 精确取值：

- `text_to_video`
- `first_frame`
- `first_last_frame`
- `multi_modal_reference`

### `query_video_task`

能做什么：

- 查询视频任务状态。
- 获取已完成视频结果。
- 当 `create_video_task` 返回 `task_id` 或遇到并发限制时使用。

精确参数：

- 必填：`task_id`

轮询边界：

- 任务未完成时，不要连续轮询。
- 两次查询间隔不应短于 120 秒。

## 6. Music Tool

### `text_to_music`

能做什么：

- 根据文本生成音乐。
- 适合背景音乐、带人声音乐。
- 不适合音效生成。
- 会自动轮询任务状态，最长约 50 分钟。

精确参数：

- 必填：`prompt`
- 可选：`customMode`、`instrumental`、`model`、`style`、`title`、`negativeTags`、`vocalGender`

模式：

- 简单模式：只传 `prompt`。
- 自定义模式：`customMode=true`，并传 `style`、`title`。

## 7. 3D Tools

### `create_3d_model_task`

能做什么：

- 创建 3D 模型生成任务。
- 支持文生模型、图生模型、多视图生模型。
- 可选自动骨骼绑定。

精确参数：

- 必填：`mode`
- 可选：`prompt`、`subject_type`、`image`、`front_image`、`back_image`、`left_image`、`right_image`、`rig`、`face_limit`、`texture_quality`、`model_seed`、`texture_seed`、`image_seed`、`confirmed_image_paths`

`mode` 精确取值：

- `text_to_model`
- `image_to_model`
- `multiview_to_model`

重要边界：

- `text_to_model` 和 `image_to_model` 是两阶段流程。
- 第一阶段生成多视图图片。
- 用户确认后，第二阶段必须带 `confirmed_image_paths` 再提交模型任务。
- 未确认前不能自动进入第二阶段。

### `query_3d_model_task`

能做什么：

- 查询 3D 模型任务状态。
- 获取生成成功后的本地模型路径、预览图、下载状态。
- 如果创建时设置 `rig=true`，继续用同一个 `task_id` 查询 rig 状态。

精确参数：

- 必填：`task_id`

轮询边界：

- 任务未完成时，两次查询间隔至少 30 秒。

## 8. Status Tool

### `maker_status_lite`

能做什么：

- 查询当前 Maker 项目的轻量状态。
- 返回 Git、Python runtime、maker-lua-lsp、PAT/TapTap auth、项目绑定、AI dev kit、Maker proxy tools 等状态信息。
- 给 AI client 提供兼容状态面。

精确参数：

- 可选：`target_dir`、`skip_remote_sync`

## 9. Build Tool

### `maker_build_current_directory`

能做什么：

- 同步并构建当前 Maker 游戏项目。
- 用于构建、预览、验证、提交、推送等场景。
- 正常构建会提交 / 推送当前项目，再触发远端 Maker build。
- 构建后会启动本地 runtime log watcher。

精确参数：

- 可选：`target_dir`、`entry`、`scriptsPath`、`entry_client`、`entry_server`、`multiplayer`、`server_url`、`env`、`timeout_ms`、`message`、`files`、`confirm_remote_build_without_submit`

重要边界：

- Maker 项目构建 / 提交不走通用 Git 分支、PR 流程。
- 只有用户明确要求“不提交本地变更，只构建远端版本”时，才使用 `confirm_remote_build_without_submit=true`。

## 10. 当前没有开放的 MCP / Skill

当前没有发现其他已开放 MCP。

当前没有项目级已开放 skill：

- `.codex` 目录当前没有文件。
- `.agents` 目录当前没有文件。
- 文档里的 Agent / plugin / Agent Skill Pack 是规划，不是当前开放能力。

## 11. 证据来源

- `tools.json`
- `apps/server/src/services/mcpRuntime.ts`
- `apps/server/src/services/mcpPackageManager.ts`
- `docs/mcp-release-notes.md`
- `npm view @taptap/maker version versions --json`
