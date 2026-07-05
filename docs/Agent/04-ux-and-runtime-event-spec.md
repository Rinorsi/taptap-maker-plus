# 04. 前台 UX 与后台 Runtime Event 规范

生成日期：2026-07-04

---

## 1. 前台布局

默认布局：

```text
┌────────────────────────────────────────────┐
│ 顶部：项目名 / 运行状态 / 停止按钮          │
├──────────────────────┬─────────────────────┤
│ 左侧：对话            │ 右侧：游戏预览       │
│                      │                     │
│ 用户输入              │ 实时预览             │
│ Agent 简短状态        │ 构建/运行状态         │
│ 必要确认卡片          │ 错误摘要             │
├──────────────────────┴─────────────────────┤
│ 底部：输入框 + 附件 + 发送 / 停止            │
└────────────────────────────────────────────┘
```

不默认展示：

```text
cwd
branch
PR
worktree
raw terminal
raw MCP config
trace/span 全量日志
```

这些放进高级详情。

---

## 2. 前台状态文案

| 后台阶段 | 前台文案 |
|---|---|
| RuleGate | 我在理解你的要求和限制。 |
| ContextGate | 我需要先看一下项目现状。 |
| Research | 我在查资料，避免按旧信息做。 |
| PlanDraft | 我先拆成几步。 |
| ActionPreview | 这个动作会影响项目，需要你确认。 |
| Execute | 我在修改。 |
| Verify | 我在验证。 |
| Report | 我在整理结果。 |
| Blocked | 这里卡住了，需要你补充信息。 |
| Cleanup | 我在收尾。 |
| Done | 已完成，可以看右侧预览。 |

---

## 3. 确认卡片

### 3.1 写文件确认卡

```text
将要修改：
- 文件路径 1
- 文件路径 2

目的：
影响：
验证方式：

按钮：应用修改 / 先给我方案 / 取消
```

### 3.2 Maker MCP / 额度动作确认卡

```text
将要调用 Maker 能力：
工具：
输入来源：
是否可能消耗额度：是
结果保存位置：
验证方式：

按钮：继续生成 / 取消
```

### 3.3 构建/预览确认卡

```text
将要构建并刷新预览：
项目：
范围：全部 / 指定文件
验证日志：.maker\logs\runtime\runtime.log

按钮：开始构建 / 取消
```

### 3.4 删除/移动资产确认卡

```text
高风险动作：移动或删除资产
精确路径：
引用扫描结果：
可回退方式：

按钮：确认执行 / 取消
```

---

## 4. 后台事件规范

```ts
type AgentEvent = {
  id: string;
  sessionId: string;
  runId: string;
  type: AgentEventType;
  createdAt: string;
  payload: unknown;
};

type AgentEventType =
  | "UserMessageReceived"
  | "RuleGateStarted"
  | "RuleGateFinished"
  | "ModeRouted"
  | "ContextGateStarted"
  | "ContextInsufficient"
  | "EvidenceReadStarted"
  | "EvidenceReadFinished"
  | "ExternalResearchStarted"
  | "ExternalResearchFinished"
  | "PlanDraftStarted"
  | "PlanReady"
  | "ActionPreviewCreated"
  | "UserConfirmationRequired"
  | "UserApprovedAction"
  | "UserRejectedAction"
  | "ExecutionStarted"
  | "ExecutionProgress"
  | "ExecutionFinished"
  | "ValidationStarted"
  | "ValidationPassed"
  | "ValidationFailed"
  | "BlockerDetected"
  | "ReportReady"
  | "CancellationRequested"
  | "CleanupStarted"
  | "CleanupFinished";
```

---

## 5. 回传节奏

### 5.1 快任务

10 秒内完成的任务：只回传最终结果。

### 5.2 中任务

10-60 秒：至少回传一次中间状态。

```text
我已找到相关文件，正在验证改动点。
```

### 5.3 长任务

超过 60 秒：每个阶段回传。

```text
当前状态：正在构建
已确认：Lua 静态检查通过
下一步：读取 runtime log
是否需要你操作：否
```

### 5.4 用户要求快速反馈

如果用户表达赶时间，优先回传第一个明确结论或阻塞：

```text
我先给当前明确结果：构建请求本身没有完成回包，但不能直接判失败；下一步要看 state.json 和 runtime.log。
```

---

## 6. 取消与销毁

### 6.1 用户点击停止

前台显示：

```text
已请求停止，正在收尾。
```

后台动作：

1. 标记 run 为 `cancelling`。
2. 停止派发新子任务。
3. 对支持取消的工具发取消通知。
4. 对不支持取消的工具标记迟到结果为 stale。
5. 保存已确认事实和已执行动作。
6. 销毁临时上下文。
7. 回传取消结果。

### 6.2 销毁清单

```text
子 Agent 原始上下文
网页全文
长日志全文
过期计划
过期预览状态
临时诊断材料
被用户否定的方案
```

### 6.3 保留清单

```text
用户目标
用户限制
已确认事实
证据路径
执行动作
验证结果
阻塞点
下一步
```

---

## 7. 游戏预览状态

```ts
type PreviewState =
  | "PreviewIdle"
  | "PreviewBooting"
  | "PreviewRunning"
  | "PreviewCrashed"
  | "PreviewStale"
  | "PreviewNeedsUserAction"
  | "PreviewVerified";
```

状态说明：

| 状态 | 前台说明 | 后台动作 |
|---|---|---|
| PreviewIdle | 尚未打开预览 | 等待用户或任务触发 |
| PreviewBooting | 正在启动预览 | 监听 WebView/runtime |
| PreviewRunning | 预览已运行 | 可验证用户目标 |
| PreviewCrashed | 预览崩溃 | 收集日志 |
| PreviewStale | 代码已改但预览未刷新 | 提示刷新或自动刷新 |
| PreviewNeedsUserAction | 需要登录/点击/授权 | 给用户最小操作提示 |
| PreviewVerified | 已验证 | 回传结果 |

---

## 8. 构建状态

```ts
type BuildState =
  | "BuildNotStarted"
  | "BuildQueued"
  | "BuildRunning"
  | "BuildTimedOut"
  | "BuildFailed"
  | "BuildSucceeded"
  | "BuildUnknown";
```

规则：

1. `BuildTimedOut` 不等于失败。
2. timeout 后必须交叉读取工具状态、git 状态、state.json、runtime.log。
3. `BuildSucceeded` 后还需要预览或日志验证。
4. `BuildUnknown` 必须要求更多日志或用户操作。

---

## 9. 高级详情面板

默认折叠。

内容：

```text
模式路由
读取的文件
action preview JSON
验证命令
runtime log 摘要
trace id
token 使用
provider
model
reasoning effort
```

注意：高级详情服务于调试，不是普通用户主体验。主界面的 thinking 行可以显示用户选择的模型显示名，但不能显示 `codex_cli` 这类内部 provider 名；provider、精确 model id、reasoning effort 放在高级详情。

---

## 10. 前台最终报告模板

### 完成

```text
结果：已完成 <目标>。
验证：<命令/预览/日志> 通过。
改动范围：<简短列出>。
还不能确认：<如果有>。
下一步：<建议>。
```

### 阻塞

```text
卡住位置：<阶段>。
已确认：<事实 + 证据>。
缺什么：<最小缺口>。
你需要做什么：<一个动作>。
我拿到后会继续：<下一步>。
```

### 未验证

```text
结果：已完成可执行部分。
未验证原因：<原因>。
需要验证：<命令/日志/预览/用户操作>。
风险：<具体风险>。
下一步：<建议>。
```


---

## 11. 第二轮补充：`/`、`@`、队列、文件与权限 UX

### 11.1 输入框能力

输入框需要支持：

```text
自然语言
/ 指令菜单
@ 上下文菜单
附件
停止按钮
排队发送
纠偏发送
停止并发送
```

### 11.2 `/` 菜单

用户输入 `/` 时展示：

```text
/ask        问一下，不动项目
/plan       先出方案
/edit       直接改，需确认
/debug      修问题
/preview    试玩验证
/asset      生成素材
/search     搜一下
/summarize  总结当前任务
/verify     跑验证
/checkpoint 保存回退点
/rollback   回到上一步
/stop       停止当前任务
/handoff    生成交接摘要
```

每个菜单项显示：

```text
名称
一句话说明
权限等级
是否需要确认
```

### 11.3 `@` 菜单

用户输入 `@` 时展示：

```text
文件
目录
资产
日志
构建状态
Maker 工具
生成任务
当前预览
AGENTS.md
画布节点
```

选中后变成 context chip：

```text
@scripts/main.lua
@runtime.log
@preview
@generate_image
```

Context chip 可点击查看：

```text
来源
加载策略
是否完整加载
token 估算
```

### 11.4 文件权限卡

文件写入前必须展示：

```text
将要修改：
操作类型：create/edit/apply_patch/rename/move/delete
路径：
风险：
是否可回退：
验证方式：
按钮：允许一次 / 本任务允许 / 拒绝 / 先给方案
```

### 11.5 运行中消息处理

参考成熟产品，发送按钮下拉提供三种：

```text
排队发送：当前任务结束后处理
纠偏发送：当前工具步骤结束后转向新要求
停止并发送：取消当前任务，立即处理新消息
```

### 11.6 摘要 UX

提供 `/summarize`，并在长任务结束自动生成：

```text
本轮做了什么
读了什么证据
改了什么文件
怎么验证
还剩什么问题
下一步
```

高级详情中显示：

```text
turn summary
task summary
evidence summary
research summary
handoff summary
```

---

## 12. 第五轮补充：两大板块与资源侧栏管家 UX

### 12.1 主界面两大入口

```text
游戏开发：绑定当前项目，左侧对话，右侧预览，底部状态。
快捷管家：跨项目信息入口，默认只读，帮助找信息和整理下一步。
```

### 12.2 资源侧栏管家

资源生成面板中增加小型对话入口：

```text
“这个素材适合我的游戏吗？”
“帮我优化这个图片 prompt。”
“找一下项目里有没有类似素材。”
“根据当前画风生成 3 个方向。”
```

输出卡片：

```text
用途判断
风格适配
已有资产冲突
推荐尺寸/比例
生成 prompt
保存路径建议
是否需要联网参考
是否需要 Maker 额度确认
```

### 12.3 Maker 额度确认卡

资源生成前必须展示：

```text
将调用的工具：
参数摘要：
数量：
可能消耗额度：
保存位置：
生成后是否自动接入项目：否 / 仅建议 / 交给项目 Agent
按钮：生成 / 改 prompt / 取消
```

### 12.4 subagent 状态不直接暴露

用户不看 subagent 名单。状态条只显示：

```text
正在检查项目文件
正在分析构建日志
正在优化资源提示词
正在审查改动
正在整理证据
```

高级详情才显示 subagent 摘要。
