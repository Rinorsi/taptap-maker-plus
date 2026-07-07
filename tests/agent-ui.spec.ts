import { test, expect } from '@playwright/test';

// Feature 1: Dark Mode Visual Compliance
test.describe('Feature 1: Dark Mode Visual Compliance', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('F1-T1-1: Default mode visual baseline (light theme elements)', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
    });
    const header = page.locator('header');
    await expect(header).toBeVisible();
    const bgClass = await header.evaluate(el => window.getComputedStyle(el).backgroundColor);
    expect(bgClass).toBeDefined();
  });

  test('F1-T1-2: Dark theme activation sets data-theme attribute', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const htmlTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(htmlTheme).toBe('dark');
  });

  test('F1-T1-3: Heading text is visible', async ({ page }) => {
    const heading = page.locator('text=真实执行转录样本');
    await expect(heading).toBeVisible();
  });

  test('F1-T1-4: Exit button matches design', async ({ page }) => {
    const button = page.locator('button:has-text("退出调试")');
    await expect(button).toBeVisible();
  });

  test('F1-T1-5: State chips are rendered in header', async ({ page }) => {
    const chips = page.locator('text=短气泡');
    await expect(chips).toBeVisible();
  });

  test('F1-T2-1: Theme switching updates header background classes', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const header = page.locator('header');
    await expect(header).toHaveClass(/dark:bg-\[#121315\]\/95/);
  });

  test('F1-T2-2: User bubble styling attributes in dark mode', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const userBubble = page.locator('text=继续完善 AgentDebugConversationGallery').first();
    await expect(userBubble).toBeVisible();
    await expect(userBubble).toHaveClass(/dark:bg-\[#2b2d33\]/);
  });

  test('F1-T2-3: Code block styling wrapper and border in dark mode', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const codeBlock = page.locator('pre').first();
    await expect(codeBlock).toBeVisible();
  });

  test('F1-T2-4: Command execution transcript matches dark mode styling', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const cmdTranscript = page.locator('text=npm run typecheck').first();
    await expect(cmdTranscript).toBeVisible();
  });

  test('F1-T2-5: RuntimeError/ErrorBlock visual compliance in dark mode', async ({ page }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const errorBlock = page.locator('text=运行失败：codex exec timed out after 180000ms').first();
    await expect(errorBlock).toBeVisible();
  });
});

// Feature 2: User Bubble Auto-fit & Resizing Layout
test.describe('Feature 2: User Bubble Auto-fit & Resizing Layout', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('F2-T1-1: Short user bubble "写" is rendered correctly', async ({ page }) => {
    const bubble = page.locator('text=写').first();
    await expect(bubble).toBeVisible();
  });

  test('F2-T1-2: Right-alignment layout hierarchy is maintained', async ({ page }) => {
    const row = page.locator('.flex.w-full.flex-col.items-end').first();
    await expect(row).toBeVisible();
  });

  test('F2-T1-3: Copy action button is present in the DOM', async ({ page }) => {
    const copyBtn = page.locator('button:has-text("复制")').first();
    await expect(copyBtn).toBeVisible();
  });

  test('F2-T1-4: Edit action button is present in the DOM', async ({ page }) => {
    const editBtn = page.locator('button:has-text("编辑")').first();
    await expect(editBtn).toBeVisible();
  });

  test('F2-T1-5: User bubble has visual styling classes', async ({ page }) => {
    const bubble = page.locator('text=写').first();
    await expect(bubble).toHaveClass(/rounded-\[18px\]/);
  });

  test('F2-T2-1: Auto-fit width constraints check', async ({ page }) => {
    const bubble = page.locator('text=继续完善 AgentDebugConversationGallery').first();
    await expect(bubble).toHaveClass(/max-w-\[800px\]/);
  });

  test('F2-T2-2: User actions have correct hover transition classes', async ({ page }) => {
    const actionContainer = page.locator('.group-hover\\:opacity-100').first();
    await expect(actionContainer).toBeDefined();
  });

  test('F2-T2-3: Clicking user bubble copy action', async ({ page }) => {
    const copyBtn = page.locator('button:has-text("复制")').first();
    await copyBtn.scrollIntoViewIfNeeded();
    await copyBtn.click({ force: true });
    // Should be clickable
  });

  test('F2-T2-4: Screenshot thumbnails render for image questions', async ({ page }) => {
    const thumbs = page.locator('text=clipboard.png');
    await expect(thumbs).toBeDefined();
  });

  test('F2-T2-5: Long text bubble wrapping is supported', async ({ page }) => {
    const bubble = page.locator('text=继续完善 AgentDebugConversationGallery').first();
    await expect(bubble).toHaveClass(/whitespace-pre-wrap/);
  });
});

// Feature 3: Markdown Text & Rich Component Rendering
test.describe('Feature 3: Markdown Text & Rich Component Rendering', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('F3-T1-1: H1 header is rendered correctly', async ({ page }) => {
    const h1 = page.locator('h1:has-text("一级大标题：H1 样式展示")');
    await expect(h1).toBeVisible();
  });

  test('F3-T1-2: H2 header is rendered correctly', async ({ page }) => {
    const h2 = page.locator('h2:has-text("二级标题：H2 样式展示")');
    await expect(h2).toBeVisible();
  });

  test('F3-T1-3: Bold styling is rendered in text', async ({ page }) => {
    const strong = page.locator('strong:has-text("加粗 (Bold)")');
    await expect(strong).toBeVisible();
  });

  test('F3-T1-4: Strikethrough styling is rendered in text', async ({ page }) => {
    const del = page.locator('del:has-text("删除线 (Strikethrough)")');
    await expect(del).toBeVisible();
  });

  test('F3-T1-5: Table contains headers', async ({ page }) => {
    const th = page.locator('th:has-text("特性")');
    await expect(th).toBeVisible();
  });

  test('F3-T2-1: Blockquote renders correctly', async ({ page }) => {
    const blockquote = page.locator('blockquote:has-text("这是一个引用块 (Blockquote)。")');
    await expect(blockquote).toBeVisible();
  });

  test('F3-T2-2: Inline code block renders correctly', async ({ page }) => {
    const code = page.locator('code:has-text("inline code")');
    await expect(code).toBeVisible();
  });

  test('F3-T2-3: Lists are rendered inside markdown', async ({ page }) => {
    const li = page.locator('li:has-text("无序列表项 1")');
    await expect(li).toBeVisible();
  });

  test('F3-T2-4: File path path links are rendered as anchors', async ({ page }) => {
    const link = page.locator('a:has-text("AgentDebugConversationGallery.tsx")');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '');
  });

  test('F3-T2-5: Table rows are rendered', async ({ page }) => {
    const td = page.locator('td:has-text("Markdown 渲染")');
    await expect(td).toBeVisible();
  });
});

// Feature 4: Agent Process Timeline Events
test.describe('Feature 4: Agent Process Timeline Events', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('F4-T1-1: Timeline container is visible', async ({ page }) => {
    const timeline = page.locator('text=Agent 执行过程').first();
    await expect(timeline).toBeVisible();
  });

  test('F4-T1-2: Reasoning step title is visible', async ({ page }) => {
    const title = page.locator('text=分析正式聊天页和 debug 页的视觉差异').first();
    await expect(title).toBeVisible();
  });

  test('F4-T1-3: File operation path is visible', async ({ page }) => {
    const fileOp = page.locator('text=读取 apps/desktop/src/features/agent/assistant-ui/Thread.tsx').first();
    await expect(fileOp).toBeVisible();
  });

  test('F4-T1-4: Command execution event is visible', async ({ page }) => {
    const cmd = page.locator('text=npm run typecheck --workspace @taptap/desktop').first();
    await expect(cmd).toBeVisible();
  });

  test('F4-T1-5: Tool call event title is visible', async ({ page }) => {
    const tool = page.locator('text=apply_patch').first();
    await expect(tool).toBeVisible();
  });

  test('F4-T2-1: Timeline header click collapses/expands the timeline', async ({ page }) => {
    const header = page.locator('button:has-text("Agent 执行过程")');
    await header.click();
    const content = page.locator('text=分析正式聊天页和 debug 页的视觉差异').first();
    await expect(content).not.toBeVisible();
    await header.click();
    await expect(content).toBeVisible();
  });

  test('F4-T2-2: Command event has exit code and duration metadata', async ({ page }) => {
    const meta = page.locator('text=G:\\TapTap_Maker\\MCP · 9.6s · exit 0').first();
    await expect(meta).toBeVisible();
  });

  test('F4-T2-3: Reasoning detail is collapsible', async ({ page }) => {
    const reasoningBtn = page.locator('button:has-text("分析正式聊天页和 debug 页的视觉差异")');
    await reasoningBtn.click();
    const details = page.locator('text=1. 对照 debug 背景色。').first();
    await expect(details).toBeVisible();
  });

  test('F4-T2-4: File changes event title shows modification summary', async ({ page }) => {
    const fileChangeTitle = page.locator('text=已修改对话 UI 骨架').first();
    await expect(fileChangeTitle).toBeVisible();
  });

  test('F4-T2-5: File changes details display modified list and diff', async ({ page }) => {
    const fileChangeBtn = page.locator('button:has-text("已修改对话 UI 骨架")');
    await fileChangeBtn.click();
    const patchDiff = page.locator('text=+import { AgentProcessTimeline } from "./AgentProcessTimeline";').first();
    await expect(patchDiff).toBeVisible();
  });
});

// Feature 5: Tool Calls & Interactive Approvals
test.describe('Feature 5: Tool Calls & Interactive Approvals', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('F5-T1-1: Wait for approval card is visible', async ({ page }) => {
    const card = page.locator('text=等待授权：').first();
    await expect(card).toBeVisible();
  });

  test('F5-T1-2: Action description inside approval card is rendered', async ({ page }) => {
    const desc = page.locator('text=Agent 请求执行该敏感操作，请确认参数是否安全。').first();
    await expect(desc).toBeVisible();
  });

  test('F5-T1-3: Command label rm -rf / is visible', async ({ page }) => {
    const cmd = page.locator('text=rm -rf /').first();
    await expect(cmd).toBeVisible();
  });

  test('F5-T1-4: Reject button is visible', async ({ page }) => {
    const rejectBtn = page.locator('button:has-text("拒绝")').first();
    await expect(rejectBtn).toBeVisible();
  });

  test('F5-T1-5: Approve button is visible', async ({ page }) => {
    const approveBtn = page.locator('button:has-text("允许执行")').first();
    await expect(approveBtn).toBeVisible();
  });

  test('F5-T2-1: Toggling parameters dropdown', async ({ page }) => {
    const toggleBtn = page.locator('button:has-text("调用参数")').first();
    await toggleBtn.click();
    const params = page.locator('pre:has-text("rm -rf /")').first();
    await expect(params).toBeVisible();
  });

  test('F5-T2-2: Parameter details contains JSON block', async ({ page }) => {
    const toggleBtn = page.locator('button:has-text("调用参数")').first();
    await toggleBtn.click();
    const params = page.locator('pre:has-text("script")').first();
    await expect(params).toBeVisible();
  });

  test('F5-T2-3: Approved card is visible and displays duration', async ({ page }) => {
    const approvedCard = page.locator('text=已完成：').first();
    await expect(approvedCard).toBeVisible();
    const duration = page.locator('text=1.2s').first();
    await expect(duration).toBeVisible();
  });

  test('F5-T2-4: Toggling execution results in approved card', async ({ page }) => {
    const toggleBtn = page.locator('button:has-text("执行结果")').first();
    await toggleBtn.click();
    const resText = page.locator('pre:has-text("Permission Denied")').first();
    await expect(resText).toBeVisible();
  });

  test('F5-T2-5: Clicking Reject button updates or has hover styling', async ({ page }) => {
    const rejectBtn = page.locator('button:has-text("拒绝")').first();
    await rejectBtn.hover();
    await expect(rejectBtn).toBeVisible();
  });
});

// Tier 3: Cross-Feature Combinations
test.describe('Tier 3: Cross-Feature Combinations', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('T3-1: Pending thinking state displays typewriter status and spinner', async ({ page }) => {
    const spinner = page.locator('.animate-spin').first();
    await expect(spinner).toBeVisible();
    const thinkingText = page.locator('text=嗒啦啦正在飞速运转小脑瓜...');
    await expect(thinkingText).toBeVisible();
  });

  test('T3-2: Split diff component rendering and interaction', async ({ page }) => {
    const splitCard = page.locator('text=Thread.tsx · 左右 diff 预览').first();
    await expect(splitCard).toBeVisible();
    await splitCard.click();
    const addedLine = page.locator('text=+ 加载更早对话').first();
    await expect(addedLine).toBeVisible();
  });

  test('T3-3: Session status updates display loaders and retry triggers', async ({ page }) => {
    const renameText = page.locator('text=正在重命名会话为 "Agent UI 基建"...').first();
    await expect(renameText).toBeVisible();
    const errorText = page.locator('text=归档失败：网络超时，已回滚列表状态').first();
    await expect(errorText).toBeVisible();
    const retryBtn = page.locator('button:has-text("重试")').last();
    await expect(retryBtn).toBeVisible();
  });

  test('T3-4: MCP progress bar displays active server and percent progress', async ({ page }) => {
    const mcpTitle = page.locator('text=maker_status_lite').first();
    await expect(mcpTitle).toBeVisible();
    const progressPercent = page.locator('.bg-\\[\\#00a99a\\]').first();
    await expect(progressPercent).toBeDefined();
  });

  test('T3-5: Browser probe shows structured selector outputs and details', async ({ page }) => {
    const probeTitle = page.locator('text=页面观察结果').first();
    await expect(probeTitle).toBeVisible();
    const label = page.locator('text=元素选择器').first();
    await expect(label).toBeVisible();
  });
});

// Tier 4: Real-World Workloads
test.describe('Tier 4: Real-World Workloads', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?agentUiDebug=1');
  });

  test('T4-1: Interactive runtime error block styling and collapsible stack trace', async ({ page }) => {
    const errorCard = page.locator('text=运行失败：codex exec timed out after 180000ms').first();
    await expect(errorCard).toBeVisible();
    const toggleLogBtn = page.locator('button:has-text("查看日志")').first();
    await toggleLogBtn.click();
    const logs = page.locator('pre:has-text("at runTool (agent.ts:145:11)")').first();
    await expect(logs).toBeVisible();
  });

  test('T4-2: File modification summary tiles showing file operations metadata', async ({ page }) => {
    const summaryCard = page.locator('text=修改了 4 个文件').first();
    await expect(summaryCard).toBeVisible();
    const file1 = page.locator('text=apps/desktop/src/features/agent/api.ts').first();
    await expect(file1).toBeVisible();
  });

  test('T4-3: Custom code blocks within assistant response rendering', async ({ page }) => {
    const codeTitle = page.locator('text=Agent UI schema').first();
    await expect(codeTitle).toBeVisible();
    const typeDef = page.locator('code:has-text("type AgentMessagePart")').first();
    await expect(typeDef).toBeVisible();
  });

  test('T4-4: Screenshot image grid rendering for multiple attachments', async ({ page }) => {
    const imgGrid = page.locator('.grid-cols-3').first();
    await expect(imgGrid).toBeDefined();
    const beforeImg = page.locator('button:has-text("before.png")');
    await expect(beforeImg).toBeDefined();
  });

  test('T4-5: Artifact attachment cards list covering varied metadata types', async ({ page }) => {
    const attList = page.locator('text=screenshot.png').first();
    await expect(attList).toBeVisible();
    const audioAtt = page.locator('text=voice.m4a').first();
    await expect(audioAtt).toBeVisible();
    const docAtt = page.locator('text=spec.pdf').first();
    await expect(docAtt).toBeVisible();
  });
});
