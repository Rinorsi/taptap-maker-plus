# 13. 面向 Maker Agent 的成熟游戏架构模式

生成日期：2026-07-04  
目标：把“游戏怎么写才稳”转成 Agent IDE 可以执行的架构检查点。  
边界：Urho3D 官方资料只作为 UrhoX 相近底座参考；生成 UrhoX 代码前必须读取当前项目真实 API、示例、LSP 或脚本。

---

## 0. 核心结论

当前阶段不应让 Agent 一上来生成“大而全游戏架构”。更稳的做法是把成熟游戏架构拆成检查点，嵌入每次对话、改文件、构建、预览之前。

P0 必须覆盖的架构边界：

```text
1. Game loop / 每帧安全
2. Scene / Node / Component 结构
3. State machine / 显式状态
4. Event lifecycle / 事件订阅与销毁
5. Resource cache / 资源加载与释放
6. Save / Load / persistent 与 temporary 边界
7. UI / gameplay 分层
8. Multiplayer / server-authority 边界
9. Maker MCP / 构建、资源、预览、日志边界
```

完整 ECS、行为树编辑器、rollback netcode、热更新平台、可视化 UI builder 不应进入 P0。

---

## 1. 基础运行时模型：Game loop

成熟模式：

```text
process input -> update simulation -> render
```

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 每帧路径不能有无界循环、阻塞 I/O、重复大资源加载。 |
| P0 | 输入采样、模拟推进、表现刷新、UI 绘制不能混成不可控巨函数。 |
| P0 | 构建或预览后如果出现卡顿，要读 runtime 日志和性能证据，不靠猜。 |
| P1 | 物理/碰撞/网络权威更新与表现层更新应有清晰边界。 |
| P1 | 调试 profiler 默认不应给正式流程增加隐藏开销。 |

对 Maker Agent 的意义：

```text
当用户说“有点卡”“手感怪”“UI 闪”“进游戏慢”，Agent 不能只改数值。
应先判断问题属于输入、模拟、渲染、资源、UI、日志、网络同步中的哪一类。
```

幻海航迹对应证据：

- `G:\TapTap_Maker\Azure Mirage\docs\ROADMAP.md` 第一轮把资源生命周期与性能基准放在玩法扩张之前。
- `G:\TapTap_Maker\Azure Mirage\docs\modules\tech-debt.md` 记录了 `TerritoryRenderer.lua` 全量纹理上传、HUD、热区动画、profiler 开销等性能治理项。

---

## 2. 世界模型：Scene / Node / Component

Urho3D 官方文档把场景模型描述为 component-based scene graph：`Scene` 是根节点，`Node` 负责 transform、name、ID、tag、user variables；渲染、声音、物理、脚本逻辑通过 `Component` 添加。

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 新对象是否有清晰的 Scene / Node / Component 归属。 |
| P0 | 不要把多个独立空间对象硬塞到一个巨大对象里。 |
| P0 | 不要照搬“继承 Node 写玩法”的通用模式。 |
| P1 | 可复用对象应考虑 prefab / 数据化配置，而不是纯代码硬拼。 |
| P1 | 高频查找不要到处递归按 name 搜；优先稳定 ID、tag、注册表或缓存引用。 |

对 Maker Agent 的意义：

```text
Agent 生成场景、道具、敌人、UI 锚点时，要先搞清楚它是世界对象、UI 对象、临时特效、资源引用还是服务端公共状态。
```

---

## 3. 组件与 ECS：不要强行 ECS 化

成熟游戏架构常讲 ECS，但 Urho3D/UrhoX 更接近组件化场景图，不是纯 ECS。当前阶段应采用：

```text
Node + Component + 数据配置 + 清晰生命周期
```

而不是直接做完整 ECS runtime。

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 代码生成时优先尊重当前项目已有模块结构。 |
| P0 | 不把 UrhoX 项目描述成纯 ECS 项目。 |
| P1 | 大量同类对象出现性能问题时，再考虑批处理或数据驱动。 |
| 延后 | archetype storage、system scheduler、job system。 |

---

## 4. 状态机：把隐式布尔组合变成明确流程

适用场景：

- 游戏阶段：Splash、主菜单、选船、战斗、结算。
- 角色状态：idle、move、attack、stun、dead。
- UI 页面：列表、详情、弹窗、确认、返回。
- 任务流程：未接取、进行中、完成、领奖。
- 武器/技能：ready、aiming、active、cooldown。

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 多个互斥状态出现时，要求显式状态机。 |
| P0 | 不用多个布尔值拼出隐式状态组合。 |
| P1 | 状态应有进入、更新、退出、副作用边界。 |
| P1 | 状态迁移要能记录日志，方便复现 bug。 |

幻海航迹对应证据：

- `docs\ARCHITECTURE.md` 已写出 `SPLASH -> BOAT_SELECT -> RACING` 的阶段状态机。
- `docs\modules\weapon-lite-plan.md` 对武器状态、耐久、失控、冷却、持续时间有清晰边界。

---

## 5. 通信模型：Event bus / Event lifecycle

成熟模式：

```text
系统之间通过事件或明确接口通信；
事件订阅必须能取消；
节点销毁后不能留下幽灵回调。
```

Urho3D 官方事件系统使用事件名哈希和参数 `VariantMap` 做数据传递。UrhoX Lua 侧实际写法必须以当前项目脚本和可用绑定为准。

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | UI、玩法、资源、网络不要互相硬引用成一团。 |
| P0 | 事件订阅与取消订阅必须成对考虑。 |
| P0 | 页面/模式退出后不能操作已销毁 UI 或 Node。 |
| P1 | 高频事件要限流或聚合，避免每帧滥发。 |
| P1 | 事件名和 payload 要有统一文档或 schema。 |

蒸馏知识库对应：

- `01-multiplayer\凝望-三层架构开发规范\references\gotchas.md` 把“SubscribeToEvent 前函数未注册”和“页面切换后幽灵回调”列入避坑。
- `09-engineering\零五-定时器事故复盘UnsubscribeFromEvent.md` 可作为事件生命周期专项资料。

---

## 6. 资源模型：ResourceCache / Maker assets / DWP

成熟模式：

```text
资源路径集中管理；
资源通过统一资源系统加载；
高频路径不重复加载；
大资源预下载或异步加载；
生成素材要记录来源和用途。
```

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 不在每帧 update/render 中重复创建材质、字体、图片句柄或加载大资源。 |
| P0 | 资源路径不要散落硬编码，尤其不要用不可追踪的拼接路径进入构建。 |
| P0 | Maker 生成的图片/音频/3D 模型必须写入 provenance。 |
| P1 | 关卡切换前预热关键资源，显示 Loading 或进度。 |
| P1 | DWP / preload 策略必须结合 `.project/resources.json` 当前配置判断。 |

蒸馏知识库对应：

- `09-engineering\糖心哥-资源管理与预加载策略.md` 记录资源分类、`groups`、`preload_groups`、路径拼接、负缓存。
- `09-engineering\瞎搞卤虾-生命周期审计与内存泄漏修复.md` 适合作为资源泄漏排查入口。

幻海航迹对应证据：

- `docs\ROADMAP.md` 第一轮列出 `Material:new()` 高频创建、NanoVG 图片句柄释放、HUD/热区性能 probe。
- `docs\modules\tech-debt.md` 把资源生命周期列为 P0。

---

## 7. 存档模型：Save / Load / Cloud

成熟模式：

```text
运行时临时状态、关卡状态、玩家存档、云端账户数据必须分层。
存档必须有版本、失败兜底、迁移策略。
```

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 明确哪些数据持久化，哪些是 temporary。 |
| P0 | 加载失败不能破坏当前状态。 |
| P0 | 多人项目不能让客户端直接写权威经济/背包/奖励。 |
| P1 | 存档结构要有版本和迁移策略。 |
| P1 | clientCloud 到 serverCloud 迁移要先读旧数据来源和服务端写入入口。 |

幻海航迹对应证据：

- `docs\ARCHITECTURE.md` 明确多人环境下 `clientCloud` 为 `nil` 是设计行为，旧 clientCloud 存档迁移需要客户端首次联网读取后提交服务端清洗写入。
- `docs\ARCHITECTURE.md` 明确后台/管理入口必须信 `connection.identity["user_id"]`，不能信客户端传来的操作员字段。

---

## 8. 多人模型：server-authority

成熟模式：

```text
服务器是权威状态源；
客户端发送输入或请求；
服务器更新公共状态并广播；
客户端只做表现、预测、插值、UI。
```

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | 多人项目必须标出服务端权威边界。 |
| P0 | 客户端不能直接修改公共胜负、经济、背包、奖励、地图事件。 |
| P0 | local-only 对象与 replicated/public 对象要分清。 |
| P1 | 同步频率、插值、snap 阈值、断线恢复要可配置和可观测。 |
| 延后 | rollback netcode、复杂预测重模拟、完整反作弊系统。 |

Urho3D 官方 networking 文档说明 scene replication 是单向的，server has authority，服务器按固定频率发送 scene updates，客户端发送 controls updates。UrhoX 项目应以实际 runtime 和项目脚本为准。

蒸馏知识库对应：

- `01-multiplayer\凝望-三层架构开发规范\references\iron-rules.md` 强调服务端权威。
- `01-multiplayer\凝望-三层架构开发规范\SKILL.md` 要求触发三层架构时先做项目诊断。

幻海航迹对应证据：

- `docs\ARCHITECTURE.md` 多次强调 TideClaim 的海域网格、潮汐、热区、浮标刷新、AI 基准速度属于单局公共状态，不能由本地玩家船速、相机或 UI 选择状态推导。

---

## 9. UI 模型：YogaUI + NanoVG + gameplay 分层

成熟模式：

```text
UI 是表现和输入层，不是权威规则层；
UI layout/style 应数据化；
UI 事件通过 controller / command / event 进入玩法系统。
```

Agent 检查点：

| 优先级 | 检查 |
|---|---|
| P0 | UI 不直接写权威 gameplay state。 |
| P0 | NanoVG 图片、字体、材质等句柄有创建和释放路径。 |
| P0 | Yoga 默认值不能按 Web CSS 经验猜。 |
| P1 | UI 参数和主题中心化，减少反复硬编码调参。 |
| P1 | 竖屏、安全区、触摸误触、HUD 信息层级要进入验收。 |

Yoga / NanoVG 特别检查：

- Yoga 默认 `flexDirection` 是 `column`，`flexShrink` 是 `0`。
- UrhoX YogaUI 使用前要确认当前项目是否 `require("urhox-libs/UI")`，不能只凭知识库生成。
- NanoVG 绘制应在正确渲染事件中，蒸馏文档强调 `NanoVGRender`。
- `nvgCreateFont`、`nvgCreateImage` 等创建动作不能每帧重复。

幻海航迹对应证据：

- 项目截图显示竖屏、海面 3D 展示、两侧入口、底部主按钮，说明 Maker 游戏 UI 同时承担主菜单、资源展示、商业入口、玩法入口。
- `docs\modules\tech-debt.md` 记录 HUD 拆分、NanoVG 图片句柄释放、UI 预览路径检查。

---

## 10. 面向不同游戏类型的架构蓝图

### 10.1 单机轻量游戏

适用：休闲、点击、简单跑酷、轻量解谜。

推荐结构：

```text
GameState / Mode
Input
World / Scene
UI / HUD
Save
Audio
Assets
```

Agent 重点：

- 先做核心循环原型。
- 不提前引入三层多人架构。
- 存档和资源路径尽早规范。
- 构建预览比工程抽象更重要。

### 10.2 2D / 2.5D 动作或地图游戏

适用：tilemap、等轴测、横版、地图编辑器。

推荐结构：

```text
Map data
Entity controller
Collision / movement
Animation state
Camera
HUD
Level config
```

Agent 重点：

- 地图、单位、动画、碰撞参数数据化。
- 资源命名、序列帧规格、tile 规则进入知识库。
- 预览和手感测试优先。

### 10.3 实时竞速 / 领地 / 行动游戏

适用：幻海航迹这类实时移动 + 区域控制。

推荐结构：

```text
Mode controller
Movement / physics
Territory or objective system
Event rhythm
AI
HUD presenter
Scoreboard
Ruleset config
Performance probes
```

Agent 重点：

- 胜负口径只在一个权威模块中决定。
- ruleset 管规则，HUD 管提示，renderer 管表现，不互相越权。
- 性能基准先于复杂视觉扩张。
- 每个机制都要能在 1 秒内给玩家反馈或在结算中统计。

### 10.4 UI 密集型卡牌 / RPG / 背包游戏

适用：背包、技能树、商店、任务、卡牌、养成。

推荐结构：

```text
Data tables
State store
Screen router
Reusable UI components
Inventory / economy / reward services
Save / cloud sync
```

Agent 重点：

- UI 状态与权威数据分离。
- 背包、经济、奖励必须有服务端/存档边界。
- 列表、弹窗、拖拽、筛选要先做组件，再批量扩展内容。

### 10.5 多人常驻服游戏

适用：房间、匹配、持久化世界、多人经济。

推荐结构：

```text
Shared schema / constants
Server handlers
Server services
Persistent data manager
Client dispatch / local presentation
Event bus
Cloud storage
```

Agent 重点：

- 先做项目诊断。
- 服务端权威和数据单一来源优先。
- 客户端只发请求和展示结果。
- 字段、事件、schema 不从提示词猜，要读当前项目。

### 10.6 资源生成驱动游戏

适用：用户大量生成图、音频、视频、3D 模型再接入游戏。

推荐结构：

```text
Asset brief
Generation prompt
Maker tool call
Result download
Asset provenance
Project import
Reference check
Build preview
```

Agent 重点：

- 生成前先查已有资产，避免重复。
- Prompt 要绑定用途、风格、尺寸、透明背景、接入位置。
- 生成后必须记录 provenance。
- 接入游戏前要验证资源路径、引用、构建。

---

## 11. Agent 架构守卫清单

每次 Agent 改游戏代码前至少检查：

```text
[ ] 当前任务属于哪个研发阶段？
[ ] 当前项目真相源读了吗？
[ ] 工具 schema / logs / preview 需要读吗？
[ ] 改动会影响 game loop 吗？
[ ] 改动会新增事件订阅或定时器吗？
[ ] 改动会创建资源句柄、材质、字体或图片吗？
[ ] 改动会改变存档、经济、奖励或多人公共状态吗？
[ ] UI 是否越权写 gameplay state？
[ ] Maker MCP 构建/预览如何验证？
[ ] 如果验证不了，最终回答是否标明未验证？
```

---

## 12. P0 / P1 / 延后边界

### P0 必做

- 阶段识别。
- 项目事实读取。
- 文件/资源/Maker 工具 action preview。
- 构建、预览、日志证据。
- Yoga/NanoVG 基础避坑。
- 资源生命周期检查。
- server-authority 检查。
- 保存/加载边界检查。

### P1 应做

- 知识库检索。
- 资源 provenance 查询。
- UI 组件与主题检查。
- 性能 probe 摘要。
- 轻量状态机/事件图文档。
- 三层架构子系统模板化。

### 延后

- 完整 ECS runtime。
- 自定义 job system。
- 完整行为树/状态树编辑器。
- rollback netcode。
- 自动网络预测重模拟。
- 远程 CDN/热更新平台。
- 完整 MVVM UI 框架。
- 默认常驻的多 Agent 工作室。完整 Studio Mode 只能作为 P3 可选入口，不作为 P0/P1 默认交互。

---

## 13. 来源

- 本地 `G:\TapTap_Maker\Azure Mirage\docs\ARCHITECTURE.md`
- 本地 `G:\TapTap_Maker\Azure Mirage\docs\ROADMAP.md`
- 本地 `G:\TapTap_Maker\Azure Mirage\docs\modules\tide-claim-mode.md`
- 本地 `G:\TapTap_Maker\Azure Mirage\docs\modules\tech-debt.md`
- 本地 `C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs`
- [Game Programming Patterns - Game Loop](https://gameprogrammingpatterns.com/game-loop.html)
- [Game Programming Patterns - Component](https://gameprogrammingpatterns.com/component.html)
- [Game Programming Patterns - State](https://gameprogrammingpatterns.com/state.html)
- [Game Programming Patterns - Event Queue](https://gameprogrammingpatterns.com/event-queue.html)
- [Urho3D Scene model](https://urho3d.io/documentation/1.7/_scene_model.html)
- [Urho3D Networking](https://urho3d.io/documentation/1.7/_network.html)
- [Urho3D Events](https://urho3d.io/documentation/1.7/_events.html)
- [Urho3D User interface](https://urho3d.io/documentation/1.7/_u_i.html)
- [Urho3D ResourceCache](https://urho3d.io/documentation/1.7/class_urho3_d_1_1_resource_cache.html)
- [Yoga Styling](https://www.yogalayout.dev/docs/styling/)
- [NanoVG GitHub](https://github.com/memononen/nanovg)
