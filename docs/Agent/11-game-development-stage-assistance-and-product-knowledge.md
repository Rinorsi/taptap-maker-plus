# 11. 游戏研发阶段帮助与内置产品背景

生成日期：2026-07-04  
适用目标：TapTap Maker / UrhoX 游戏开发 Agent IDE  
本地参考：`G:\TapTap_Maker\MCP`、`G:\TapTap_Maker\Azure Mirage`、`C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs`

---

## 0. 核心结论

Agent 对话流程和游戏研发流程不是两套系统。更合理的产品方向是：

```text
对话层负责判断用户现在处于哪个游戏研发阶段；
游戏研发层负责告诉 Agent 该阶段应该产出什么、验证什么、不能做什么。
```

也就是说，不要只做“用户说什么，Agent 做什么”的通用 IDE。TapTap Maker / UrhoX Agent IDE 应该内置一套游戏生产背景：

- 当前用户大多是 vibecoding，不一定懂工程术语。
- 游戏不是只有代码，还包括玩法、手感、UI、资源、音频、构建、预览、日志和发布材料。
- TapTap Maker MCP 是执行边界：资源生成、构建、状态读取、预览链路不能绕开 Maker runtime。
- UrhoX/Lua/NanoVG/YogaUI 有自己的生命周期、资源、事件、UI、多人边界，不能用 Web 或 Unity 经验直接替代。
- 每个阶段都要有“能否继续往下走”的门禁，否则 Agent 很容易做出一堆看起来完成、实际不能玩的内容。

前台给用户的体验应该简单：

```text
你现在想做：想清楚 / 做原型 / 做一个完整样板 / 批量制作 / 修问题 / 准备测试 / 准备发布 / 看上线数据
```

后台才维护：

```text
Concept -> Pre-production -> Prototype -> Vertical Slice -> Production -> Alpha -> Beta -> Release -> Live Ops
```

---

## 1. 内置产品背景应该是什么

内置产品背景不是一句“你是游戏开发助手”。它应该是 Agent 的稳定常识层。

### 1.1 产品定位

```text
你是深度绑定 TapTap Maker MCP 的 UrhoX 游戏开发 Agent。
你的目标不是通用写代码，而是帮助用户把一个 TapTap Maker 游戏从想法推进到可玩、可构建、可预览、可迭代。
```

### 1.2 默认业务事实

这些是产品默认要让 Agent 理解的业务事实：

| 领域 | 内置背景 |
|---|---|
| 项目对象 | 一个游戏项目包含 `.project` 配置、`scripts` 代码、`assets` 资源、构建日志、Maker MCP runtime 状态。 |
| 执行边界 | 文件读写、资源生成、构建、预览、日志读取都要经过本地 Fastify / Project MCP Runtime / Maker MCP 工具链授权。 |
| 用户体验 | 默认不向普通用户暴露 cwd、worktree、PR、subagent、token 等开发者概念；前台显示“当前项目、修改预览、构建预览、后台检查”。 |
| 游戏研发 | 游戏开发有阶段，不同阶段的目标不同：概念阶段不应该过早写大系统，原型阶段不要求最终品质，垂直切片阶段必须跑通完整品质链路。 |
| 资源生产 | 资源生成不是孤立工具调用，要先判断风格、用途、已有资产、尺寸、透明背景、接入路径、provenance。 |
| UrhoX 开发 | UrhoX 具体 API、工具 schema、路径、日志必须从当前项目和当前工具读取；蒸馏文档只能作为知识库入口，不能直接当当前项目事实。 |

### 1.3 内置反谄媚规则

Agent 要默认执行以下规则：

```text
1. 用户提出方向时，先判断该方向是否符合当前研发阶段。
2. 如果用户要求过大，先收敛到可验证切片。
3. 如果用户要求改具体文件、字段、工具参数，先读真实文件/schema/log。
4. 如果用户说“做完整游戏”，先拆成 Prototype 或 Vertical Slice，不直接生成庞大计划。
5. 如果用户说“更好玩一点”，先让 Agent 转成可观察维度：核心循环、操作手感、反馈、节奏、数值、UI、音频、稳定性。
6. 如果当前结果没有构建/预览/日志证据，回答必须标明未验证。
```

---

## 2. 成熟游戏研发阶段与 Agent 应提供的帮助

阶段不是瀑布。独立开发和 vibecoding 更像循环迭代，但每一轮仍要知道“当前主要风险是什么”。

| 阶段 | 用户常见说法 | 成熟团队关注点 | Agent IDE 应提供的帮助 | 通过门禁 |
|---|---|---|---|---|
| Concept / 创意收敛 | “我想做一个 XX 游戏” | 做什么、给谁玩、为什么值得做 | 提炼一句话概念、核心体验、目标玩家、参考游戏、非目标、风险问题 | 有核心循环、玩家目标、胜负/失败条件、目标平台、范围边界 |
| Pre-production / 预制作 | “帮我把想法整理成方案” | 降低方向、技术、资源风险 | 生成 GDD、系统索引、资源清单、技术可行性、MVP 范围 | GDD 不自相矛盾；核心系统、输入、UI、资产规格明确 |
| Prototype / 原型 | “先做个能玩的” | 验证玩法是否成立 | 快速生成灰盒场景、临时 UI、参数调试、试玩记录 | 玩家可完成一次核心循环；原型回答了明确验证问题 |
| Vertical Slice / 垂直切片 | “做一个完整小关卡/一场完整战斗” | 验证能否按目标品质生产 | 把一个代表性片段做到接近最终品质，跑通设计→资产→实现→测试→构建 | 一小段体验具备目标品质；制作链路跑通并记录风险 |
| Production / 批量制作 | “多做几个关卡/敌人/道具” | 稳定复制内容 | 模板化关卡/敌人/道具/UI；批量检查资源引用、命名、构建 | 新内容按规范进入项目；缺资源、脚本错、性能问题可被发现 |
| Alpha / 功能完整 | “主流程应该通了，帮我查问题” | 功能完整、内部 QA | 自动化/半自动化回归、日志归因、阻断 bug 清单、性能基线 | 主流程从开始到结束可玩；高优先级问题可复现 |
| Beta / 外部测试 | “给别人试玩后很多反馈” | 反馈闭环、兼容、平衡 | 归类玩家反馈、生成复现步骤、排序修复优先级 | 外部反馈进入统一队列；关键设备/平台问题被跟踪 |
| Release / 发布 | “准备上线/投稿/发布” | 平台材料、最终构建、合规与回滚 | 发布 checklist、版本说明、截图/封面/描述检查、构建证据汇总 | 构建、商店资料、版本号、已知问题、回滚方案可追踪 |
| Live Ops / 运营 | “上线后数据不好/想做活动” | 数据驱动持续更新 | 分析留存、崩溃、关卡失败率、活动配置、补丁说明 | 每次更新有目标指标、观察窗口、回滚条件和复盘 |

---

## 3. 阶段感知交互流程

### 3.1 用户不需要先懂阶段

用户输入：

```text
“我想做一个海上开船抢地盘的小游戏”
```

Agent 后台应识别为 Concept，并输出：

```text
我先把它收敛成一个可验证的游戏概念：
- 一句话描述
- 核心循环
- 目标平台
- 3 个关键风险
- 第一个原型要验证的问题
```

用户输入：

```text
“先做个能玩的”
```

Agent 后台识别为 Prototype，不应要求最终美术和完整系统，而应输出：

```text
本轮只验证核心循环，不做最终品质：
1. 最小场景
2. 最小输入
3. 最小胜负反馈
4. 可调参数
5. 试玩后记录结论
```

用户输入：

```text
“把这个模式做成真正能展示的一小段”
```

Agent 后台识别为 Vertical Slice，应要求：

```text
这次不再是灰盒。需要同时处理：
- 玩法闭环
- UI/HUD
- 资源风格
- 音频反馈
- 构建预览
- 性能和日志
```

### 3.2 前台指令设计

`/` 指令可以有，但不应让用户学习复杂模式。推荐只保留少量高频入口：

| 指令 | 前台含义 | 后台阶段 |
|---|---|---|
| `/想法` | 帮我把游戏想法整理清楚 | Concept |
| `/方案` | 生成或更新 GDD/技术方案 | Pre-production |
| `/原型` | 做一个最小可玩版本 | Prototype |
| `/样板` | 做一个接近最终品质的小片段 | Vertical Slice |
| `/制作` | 批量做关卡、敌人、道具、UI | Production |
| `/体检` | 从玩法、UI、性能、日志全面检查 | Alpha / QA |
| `/发布` | 准备发布清单和材料 | Release |
| `/管家` | 跨项目找资料、判断方向、整理下一步 | Butler |

`@` 引用应面向游戏对象，而不是工程对象：

| 引用 | 含义 |
|---|---|
| `@当前项目` | 当前选中的 TapTap Maker 项目 |
| `@预览` | 当前可见预览或最近预览状态 |
| `@日志` | 最近构建/runtime/错误日志 |
| `@资源` | 当前资源管理器选中的素材或生成任务 |
| `@知识库` | UrhoX / YogaUI / NanoVG / 蒸馏文档知识库 |
| `@发布材料` | `.project` 中发布相关配置和素材 |

这些指令是产品交互层。实际实现时仍要读取现有路由、schema、权限系统后再落具体字段。

---

## 4. 幻海航迹给本产品的实际启发

本轮读取了 `G:\TapTap_Maker\Azure Mirage` 的项目配置、架构文档、路线图、TideClaim 模块文档，并查看了本地截图。

### 4.1 已确认的项目事实

来自 `G:\TapTap_Maker\Azure Mirage\.project\project.json`：

- `title` 是 `幻海航迹`。
- `description` 是“驾驶快艇撕开浪花，用速度划定你的海上版图!”。
- `category` 是 `racing`。
- `screen_orientation` 是 `portrait`。
- `entry@client` 是 `main.lua`。
- `entry@server` 是 `Server.lua`。

来自 `G:\TapTap_Maker\Azure Mirage\docs\ARCHITECTURE.md`：

- 项目类型是“海面赛艇竞速 + 潮汐染域战”。
- 引擎是 UrhoX，语言环境是 Lua 5.4。
- 渲染是“3D 场景 + NanoVG 2D HUD 叠加”。
- 当前配置启用了多人环境，文档强调 server-authority 迁移中。
- 核心玩法包括选船、竞速/自由航行/潮汐染域战。

来自 `G:\TapTap_Maker\Azure Mirage\docs\modules\tide-claim-mode.md`：

- TideClaim 核心循环是开船移动、实时染色、漂移/氮气扩大染色、抢地、潮汐热区、180 秒持续产分榜。
- 当前明确不做 Paper.io 闭合圈地、不做血条死亡复活、不做全图清空。
- 模块已拆出 `TideClaimMode`、`TerritoryGrid`、`TerritoryRenderer`、`TerritoryHUD`、`TerritoryEvents`、`HotZone`、`TerritoryItems` 等职责。

本地截图 `G:\TapTap_Maker\Azure Mirage\game_material\screenshot_01.png` 显示：

- 竖屏海面背景。
- 中央是大尺寸 3D 赛艇展示。
- 左右有导航按钮。
- 左右侧有公告、活动、社群、背包、兑换码入口。
- 底部有“开启画卷·起航”的主行动按钮。

### 4.2 对 Agent IDE 的启发

幻海航迹说明，真实 Maker 游戏不是“写几个脚本就完事”。Agent IDE 要能同时理解：

1. **产品概念**：海上赛艇、抢地、潮汐、持续产分。
2. **游戏阶段**：从能玩到规则差异、性能边界、后续入口。
3. **模块边界**：模式总控、网格、渲染、HUD、事件、AI、规则变体。
4. **资源生命周期**：材质、NanoVG 图片句柄、缓存、释放。
5. **移动端体验**：竖屏、触控、HUD、性能。
6. **多人边界**：公共状态不能由客户端 UI 或相机临时推导。
7. **发布材料**：标题、描述、封面、截图、演示视频也是游戏研发成果。

因此 Agent IDE 的游戏帮助不应只停留在“帮你写 Lua”。它还要能做：

```text
玩法目标检查 -> 阶段判断 -> 项目文件读取 -> 资源/日志/预览证据 -> 代码或资源动作 -> 构建预览 -> 阶段验收 -> 下一步路线图
```

---

## 5. 每阶段 Agent 的证据要求

| 阶段 | 必读证据 | 不能只凭什么做 |
|---|---|---|
| Concept | 用户描述、目标平台、参考游戏、已有项目摘要 | 不能只凭一个“我想做 XX”就生成庞大系统 |
| Pre-production | 已有 GDD、项目结构、引擎能力、资源清单 | 不能照搬通用游戏模板 |
| Prototype | 当前入口脚本、场景/模式相关文件、可用资源 | 不能直接改核心架构或创建过多系统 |
| Vertical Slice | 目标片段、资源风格、UI、音频、构建日志、预览 | 不能只看代码通过就说体验完成 |
| Production | 模板文件、命名规范、资源引用、构建配置 | 不能批量生成未接入项目的孤立资产 |
| Alpha | runtime 日志、构建日志、QA 清单、已知问题 | 不能用“未报错”替代完整流程测试 |
| Beta | 玩家反馈、设备信息、复现步骤、版本号 | 不能把用户评价直接改成代码动作 |
| Release | `.project` 发布配置、封面截图、最终构建证据 | 不能只给商店文案不检查构建和材料 |
| Live Ops | 崩溃、留存、关卡失败率、活动配置、版本差异 | 不能凭感觉调数值或改活动 |

---

## 6. 阶段门禁模板

每次 Agent 开始较大任务时，先生成一个短门禁卡：

```text
当前阶段：Prototype / Vertical Slice / Production / QA / Release
本轮目标：一句话
必须读取：文件、日志、资源、知识库
允许动作：只读 / 改文件 / 生成资源 / 构建预览
完成标准：3-5 条可验证标准
不做范围：明确排除项
```

每次交付时，输出：

```text
完成内容：
证据：文件 diff / 构建日志 / runtime 日志 / 预览 / 资源路径
阶段验收：通过 / 未通过 / 未验证
下一步：一个最小可执行动作
```

---

## 7. 研发接入优先级

### P0：先做阶段感知单 Agent

- 对话 Orchestrator 增加阶段识别。
- Project Game Agent 在回答前判断：当前是想法、原型、样板、制作、调试、发布中的哪一种。
- 每阶段绑定不同证据要求和交付格式。
- UI 只显示简单状态：“正在整理想法 / 正在做原型 / 正在检查构建 / 正在准备发布”。

### P1：接入 UrhoX 初始知识库

- 克隆的 `urhox-distilled-docs` 作为知识库入口。
- YogaUI、NanoVG、三层架构、存档、资源生命周期先做成可检索知识包。
- 检索结果只作为参考，生成代码前必须回读当前项目文件和真实 API 定义。

### P2：游戏品质体检

- 接入“核心玩法、手感、稳定性、节奏、数值、UI、引导、视觉、音频、性能、代码质量”等维度。
- 输出优先级，不直接全改。
- 复杂优化先方案卡，用户确认后执行。

### P3：工作室模式

- 当单 Agent + Butler 稳定后，再考虑完整多 Agent studio。
- 工作室模式用于较完整游戏项目，不作为默认入口。

---

## 8. 来源

本文件综合：

- 本地 `G:\TapTap_Maker\Azure Mirage\.project\project.json`。
- 本地 `G:\TapTap_Maker\Azure Mirage\docs\ARCHITECTURE.md`。
- 本地 `G:\TapTap_Maker\Azure Mirage\docs\ROADMAP.md`。
- 本地 `G:\TapTap_Maker\Azure Mirage\docs\modules\tide-claim-mode.md`。
- 本地 `C:\Users\Administrator\Documents\Codex\2026-07-04\wo\work\urhox-distilled-docs\07-game-design\*.md`。
- [Unity Learn - Create a Game Design Document](https://learn.unity.com/pathway/game-development/unit/planning-a-game/tutorial/game-dev-create-a-game-design-document)
- [Rami Ismail - Prototypes & Vertical Slice](https://ltpf.ramiismail.com/prototypes-and-vertical-slice/)
- [Game Programming Patterns - Game Loop](https://gameprogrammingpatterns.com/game-loop.html)
- [Unity Docs - Build Automation](https://docs.unity.com/en-us/build-automation)
- [Steamworks - Release Process](https://partner.steamgames.com/doc/store/releasing)
- [Unity - LiveOps game development tools](https://unity.com/features/liveops)
