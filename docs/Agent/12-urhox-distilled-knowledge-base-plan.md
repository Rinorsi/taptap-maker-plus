# 12. UrhoX 蒸馏文档初始知识库方案

生成日期：2026-07-04  
知识库仓库：`https://github.com/xi-guanguan/urhox-distilled-docs`  
本地克隆路径：`C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs`  
当前 commit：`794c3ad docs: 凝望-三层架构开发规范 更新为完整skill包(L1)`

---

## 0. 核心结论

`urhox-distilled-docs` 应作为 TapTap Maker / UrhoX Agent IDE 的初始知识库，但它不能直接成为当前项目事实源。

正确定位：

```text
蒸馏文档 = 经验索引 + 技术路线入口 + 避坑清单
当前项目文件 / 工具 schema / runtime 日志 / LSP 或引擎定义 = 当前事实源
```

Agent 使用顺序应为：

```text
用户问题
  -> 判断是否需要项目事实
  -> 读当前项目文件 / tools.json / 日志 / 配置
  -> 检索 urhox-distilled-docs 找经验和方案
  -> 如涉及 UrhoX API，继续读当前项目可用定义或示例
  -> 生成计划或代码
  -> 构建/预览/日志验证
```

---

## 1. 知识源优先级

| 优先级 | 知识源 | 用途 | 约束 |
|---|---|---|---|
| 1 | 当前项目真实文件 | 路径、模块、字段、现有实现、文档真相 | 必须优先读取，不能靠记忆或蒸馏文档替代 |
| 2 | 当前工具 schema / MCP runtime | Maker 工具名、参数、构建、资源生成、状态 | 必须从 `tools.json` 或 runtime 工具列表读取 |
| 3 | 当前日志和预览证据 | 构建是否通过、运行是否报错、体验是否可见 | 没证据不能说已验证 |
| 4 | 当前引擎定义 / LSP / 示例 | UrhoX API 是否存在、签名如何 | 与蒸馏文档冲突时，以当前定义为准 |
| 5 | `urhox-distilled-docs` | 经验、避坑、模式、工作流 | 只作为参考，不声明当前项目已实现 |
| 6 | 官方外部资料 | Yoga、NanoVG、Urho3D 相近架构、通用游戏流程 | 用于解释架构，不替代 UrhoX 实际 API |

---

## 2. 本地知识库目录与用途

已确认 `urhox-distilled-docs` 目录结构：

```text
01-multiplayer
02-cloud-and-storage
03-2d-graphics
04-3d-graphics
05-ui-and-interaction
06-gameplay-systems
07-game-design
08-ai-workflow
09-engineering
```

建议把这些目录映射为 Agent 知识包：

| 目录 | 进入条件 | 典型任务 |
|---|---|---|
| `01-multiplayer` | 多人、常驻服、房间、服务端权威、同步、三层架构 | 判断客户端/服务端边界、事件、PDM、schema、常驻服问题 |
| `02-cloud-and-storage` | 存档、云变量、serverCloud、clientCloud、迁移、丢档 | 存档方案、加载失败防护、迁移方案、反作弊时间 |
| `03-2d-graphics` | 2D、tilemap、序列帧、NanoVG 特效、骨骼动画 | 2D 资源、动画、地图、光影、序列帧工作流 |
| `04-3d-graphics` | 3D 模型、LowPoly、PBR、GLB/MDL、程序化建模 | 模型导入、材质、坐标、性能、大场景 |
| `05-ui-and-interaction` | UI、Yoga、NanoVG、HUD、移动端适配、输入 | YogaUI、NanoVG、竖屏 UI、安全区、背包、列表、浮窗 |
| `06-gameplay-systems` | 广告、激励视频、GM、奖励防刷 | 广告系统、回调防护、奖励链路 |
| `07-game-design` | GDD、核心循环、Sprint、品质体检、创意 | 从想法到设计文档、任务拆分、阶段性评估 |
| `08-ai-workflow` | AI 协作、上下文、Skill、记忆、提示词 | Agent 工作流、上下文节约、记忆文档、资源提示词 |
| `09-engineering` | Bug 排查、API 黑灰名单、资源管理、性能 | UrhoX API 防护、资源生命周期、内存泄漏、事件订阅 |

---

## 3. 首批应接入的知识包

### 3.1 GDD 与阶段工作流

必读文件：

- `07-game-design\滑滑-游戏设计文档体系.md`
- `07-game-design\节拍前夜-GDD四阶段渐进式生成工作流.md`
- `07-game-design\节拍前夜-敏捷游戏生产管线GDD到Sprint.md`
- `07-game-design\节拍前夜-游戏品质15维评估与提分体系.md`

可提炼能力：

- 从模糊创意生成 Brief Concept。
- 从 Brief Concept 生成 Game Concept Document。
- 从 GDD 生成 Systems Index。
- 从 Systems Index 拆 Epic / Story / Sprint。
- 对阶段成果做多维质量评估。

落地方式：

```text
Project Game Agent 在“想法/方案/原型/样板/制作/体检”任务中按需检索这些文档，
但输出前必须结合当前项目事实，不把通用 GDD 模板直接当项目方案。
```

### 3.2 YogaUI + NanoVG UI 知识包

必读文件：

- `05-ui-and-interaction\滑滑-Yoga与NanoVG混合渲染.md`
- `05-ui-and-interaction\灰语-UrhoX Yoga UI库完整探测指南.md`
- `05-ui-and-interaction\糖心哥-UI三件套教程.md`
- `05-ui-and-interaction\浠涫-NanoVG质感UI与游戏内实时编辑器.md`
- `09-engineering\节拍前夜-UrhoX引擎API可用性黑灰名单防护.md`

已确认可用经验：

- Yoga 默认 `flexDirection` 是 `column`，`flexShrink` 是 `0`；这与 Web CSS 习惯不同。
- UrhoX UI 文档示例强调 `UI.Init`、`UI.SetRoot`、`UI.Shutdown` 生命周期。
- `UI.SetRoot(root)` 遗漏会导致不渲染。
- NanoVG 绘制必须放在正确渲染事件中；蒸馏文档和工程经验都强调 `NanoVGRender`。
- `nvgCreateFont` 不应每帧调用，应初始化后复用。
- 复杂 UI 参数应中心化配置，避免硬编码后反复构建预览。

官方资料补强：

- [Yoga Styling](https://www.yogalayout.dev/docs/styling/) 明确 Yoga 默认样式与 CSS 有差异。
- [NanoVG GitHub](https://github.com/memononen/nanovg) 描述 NanoVG 是 OpenGL 上的抗锯齿 2D 矢量绘图库，API 接近 HTML5 canvas。

落地方式：

```text
当用户要求做 UI/HUD/按钮/背包/弹窗/竖屏适配时：
1. 先读当前项目 UI 文件和现有 UI 框架。
2. 再检索 YogaUI/NanoVG 知识包。
3. 输出布局方案时标明：哪些来自当前项目，哪些来自知识库经验。
4. 生成代码前验证当前项目是否真的使用 `urhox-libs/UI` 或 NanoVG 事件。
```

### 3.3 多人三层架构知识包

必读文件：

- `01-multiplayer\凝望-三层架构开发规范\SKILL.md`
- `01-multiplayer\凝望-三层架构开发规范\references\iron-rules.md`
- `01-multiplayer\凝望-三层架构开发规范\references\gotchas.md`
- `01-multiplayer\不得了-UrhoX联网游戏开发完整指南.md`
- `01-multiplayer\狗子-常驻服务器框架蓝图.md`

已确认可用经验：

- 触发三层架构前必须先做项目诊断。
- 新建子系统要先定义事件、字段、注册 schema、注册事件，再补 handler/service/client。
- 服务端权威：游戏状态变更必须在服务端发生，客户端只读取、展示、发送请求。
- 事件订阅前函数必须存在，页面切换后要防幽灵回调。

落地方式：

```text
多人相关任务不能让 Agent 直接在客户端脚本里改权威状态。
Project Game Agent 必须先判断当前项目是否启用多人、服务端入口是什么、公共状态在哪里。
```

### 3.4 存档与云同步知识包

必读文件：

- `02-cloud-and-storage\糖心哥-双通道云存档零丢档系统.md`
- `02-cloud-and-storage\店长-clientCloud云存档系统实现指南.md`
- `02-cloud-and-storage\心动-clientCloud到serverCloud存档迁移指南.md`
- `02-cloud-and-storage\游玩-多槽位云端存档系统设计.md`

可提炼能力：

- 存档前区分本地缓存、clientCloud、serverCloud。
- 迁移前确认旧存档读取路径和服务端可写路径。
- 加载失败要有降级、备份、校验和恢复策略。
- 存档字段变更要有版本迁移。

### 3.5 资源生命周期与性能知识包

必读文件：

- `09-engineering\糖心哥-资源管理与预加载策略.md`
- `09-engineering\瞎搞卤虾-生命周期审计与内存泄漏修复.md`
- `09-engineering\老八-Lua高频临时对象内存泄漏.md`
- `09-engineering\零五-定时器事故复盘UnsubscribeFromEvent.md`

已确认可用经验：

- `.project/resources.json` 的 `groups` 和 `preload_groups` 会影响打包与预下载。
- 路径拼接可能导致资源追踪失败，完整字面量映射更稳。
- 非 DWP 资源未下载前调用 `GetResource` 可能形成负缓存；应先下载、确认成功、再读取。
- 事件订阅、定时器、NanoVG 图片、材质、字体都需要生命周期管理。

---

## 4. 知识库检索流程

### 4.1 不要把整库塞进上下文

蒸馏文档数量多，直接塞进主 Agent 会浪费 token。应使用三层检索：

```text
L0：目录和标题索引
  -> 判断相关目录
L1：相关文档摘要
  -> 判断具体文档
L2：相关段落
  -> 只取当前任务需要的规则、模板、避坑
```

这与蒸馏文档中的 `08-ai-workflow\节拍前夜-AI上下文节约三级摘要方法论.md` 一致：用索引代替重复搜索，按需展开具体文件。

### 4.2 每次检索结果必须带来源

知识库返回给 Agent 的内容至少要能回答：

```text
这条经验来自哪个文件？
这条经验适用于什么场景？
这条经验是参考、已验证，还是需要当前项目复核？
```

实现具体字段名应在接入时读取现有数据库和类型定义后确定，不在本文档中替现有代码命名。

### 4.3 冲突处理

| 冲突 | 处理 |
|---|---|
| 蒸馏文档与当前项目代码冲突 | 当前项目代码优先 |
| 蒸馏文档与当前 `tools.json` 冲突 | 当前 `tools.json` / runtime 工具列表优先 |
| 蒸馏文档与 LSP/引擎定义冲突 | 当前 LSP/引擎定义优先 |
| 外部 Urho3D 文档与 UrhoX 实际行为冲突 | UrhoX 实际行为优先 |
| 旧项目经验与新项目需求冲突 | 新项目需求和当前证据优先 |

---

## 5. 与 Maker MCP 的边界

知识库只负责“知道怎么做”，Maker MCP 负责“受控地做”。

| 任务 | 知识库 | Maker MCP / 项目 runtime |
|---|---|---|
| UI 方案 | 提供 Yoga/NanoVG 经验 | 读当前 UI 文件、改文件、构建预览 |
| 资源生成 | 提供 prompt 和规格建议 | `generate_image`、`batch_generate_images`、`edit_image`、`text_to_music` 等工具调用 |
| 构建 | 提供常见失败排查 | `maker_build_current_directory` 和日志读取 |
| 3D 资源 | 提供模型导入经验 | `create_3d_model_task`、`query_3d_model_task` 等工具调用 |
| 多人架构 | 提供服务端权威与三层经验 | 读当前 `Server.lua`、项目设置、runtime 日志 |
| 发布 | 提供 checklist | 读取 `.project` 发布配置和实际构建结果 |

---

## 6. 接入任务清单

| 状态 | Task | 验收 |
|---|---|---|
| [x] | 克隆 `xi-guanguan/urhox-distilled-docs` | 本地路径存在，commit 为 `794c3ad` |
| [x] | 盘点目录和关键文档 | 已确认 9 个主题目录与 Yoga/NanoVG/GDD/三层架构/资源管理文件 |
| [ ] | 建立 L0 标题索引 | Agent 可按目录、标题、标签快速找文档 |
| [ ] | 为重点文档生成 L1 摘要 | Yoga/NanoVG/GDD/三层架构/存档/资源生命周期有短摘要 |
| [ ] | 接入知识库检索工具 | Project Game Agent 和 Butler 可检索，不直接塞全库 |
| [ ] | 给每条检索结果附来源 | 回答中能显示本地文件路径或外部链接 |
| [ ] | 实现冲突优先级 | 当前项目事实高于蒸馏文档 |
| [ ] | 接入资源侧栏管家 | 生成素材前能检索风格、尺寸、命名、用途经验 |
| [ ] | 接入 UI/HUD 开发检查 | Yoga/NanoVG 生命周期、默认值、渲染事件成为审查项 |
| [ ] | 接入多人/存档审查 | server-authority、schema、云存档迁移成为审查项 |

---

## 7. 来源

- 本地仓库：`C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs`
- [xi-guanguan/urhox-distilled-docs](https://github.com/xi-guanguan/urhox-distilled-docs)
- [Yoga Styling](https://www.yogalayout.dev/docs/styling/)
- [NanoVG GitHub](https://github.com/memononen/nanovg)
- [Urho3D Scene model](https://urho3d.io/documentation/1.7/_scene_model.html)
- [Urho3D Networking](https://urho3d.io/documentation/1.7/_network.html)
- [Urho3D Events](https://urho3d.io/documentation/1.7/_events.html)
- [Urho3D User interface](https://urho3d.io/documentation/1.7/_u_i.html)
- [Urho3D ResourceCache](https://urho3d.io/documentation/1.7/class_urho3_d_1_1_resource_cache.html)
