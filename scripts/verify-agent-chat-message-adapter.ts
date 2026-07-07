import { strict as assert } from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  agentComposerDraftStorageKey,
  clearAgentComposerDraft,
  readAgentComposerDraftAttachments,
  readAgentComposerDraft,
  writeAgentComposerDraft,
  type AgentComposerDraftStorage,
} from "../apps/desktop/src/features/agent/chat/composerDraft";
import {
  buildAgentComposerReferences,
  filterAgentComposerReferences,
  findAgentComposerReferenceTrigger,
  replaceAgentComposerReferenceToken,
} from "../apps/desktop/src/features/agent/chat/types";
import { toAgentChatMessages } from "../apps/desktop/src/features/agent/chat/messageAdapter";
import { shouldSubmitAgentComposerInput } from "../apps/desktop/src/features/agent/chat/sendShortcut";
import type { AgentContextSnapshot, AgentMessageRecord } from "../apps/desktop/src/features/agent/api";
import { toTokenicodeChatMessages } from "../apps/desktop/src/features/agent/tokenicode/bridge/TokenicodeAgentMessageAdapter";

function createMemoryStorage(): AgentComposerDraftStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

const baseMessage = {
  id: "assistant-1",
  sessionId: "session-1",
  role: "assistant",
  createdAt: "2026-07-06T00:00:00.000Z",
  contextSnapshotId: "snapshot-1"
} satisfies Omit<AgentMessageRecord, "content" | "metadata">;

const timelineEvents = [
  {
    type: "reasoning",
    status: "success",
    title: "读取项目任务",
    summary: "确认 Agent 页迁移承载情况"
  },
  {
    type: "file",
    status: "success",
    action: "read",
    path: "docs/Agent/task.md",
    detail: "核对 task 状态"
  }
];

const assistantWithText = toAgentChatMessages([
  {
    ...baseMessage,
    content: "完成。",
    metadata: { timelineEvents }
  }
]);

assert.equal(assistantWithText.length, 1);
assert.equal(assistantWithText[0]?.type, "assistant_text");
if (assistantWithText[0]?.type === "assistant_text") {
  assert.equal(assistantWithText[0].timelineEvents?.length, 2);
  assert.equal(assistantWithText[0].timelineEvents?.[0]?.type, "reasoning");
}

const thinkingWithTimeline = toAgentChatMessages([
  {
    ...baseMessage,
    id: "assistant-2",
    content: "",
    metadata: { runtimeStage: "Agent 正在验证", timelineEvents }
  }
]);

assert.equal(thinkingWithTimeline.length, 1);
assert.equal(thinkingWithTimeline[0]?.type, "thinking");
if (thinkingWithTimeline[0]?.type === "thinking") {
  assert.equal(thinkingWithTimeline[0].timelineEvents?.length, 2);
}

const eventOnlyTimeline = toAgentChatMessages([
  {
    ...baseMessage,
    id: "assistant-3",
    content: "",
    metadata: { timelineEvents }
  }
]);

assert.equal(eventOnlyTimeline.length, 1);
assert.equal(eventOnlyTimeline[0]?.type, "timeline");
if (eventOnlyTimeline[0]?.type === "timeline") {
  assert.equal(eventOnlyTimeline[0].timelineEvents.length, 2);
}

const tokenicodePendingPermission = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-permission-1",
    content: "",
    metadata: {
      runtimeStatus: "running",
      pendingPermission: {
        type: "permission_request",
        requestId: "permission-request-1",
        toolName: "maker_build_current_directory",
        toolUseId: "tool-use-1",
        input: { projectId: "project-1" },
        description: "运行 Maker 构建",
      },
    },
  },
]);
assert.equal(tokenicodePendingPermission.length, 1);
assert.equal(tokenicodePendingPermission[0]?.type, "permission");
if (tokenicodePendingPermission[0]?.type === "permission") {
  assert.equal(tokenicodePendingPermission[0].permissionData?.requestId, "permission-request-1");
  assert.equal(tokenicodePendingPermission[0].permissionData?.toolName, "maker_build_current_directory");
  assert.equal(tokenicodePendingPermission[0].permissionData?.toolUseId, "tool-use-1");
  assert.deepEqual(tokenicodePendingPermission[0].permissionData?.input, { projectId: "project-1" });
  assert.equal(tokenicodePendingPermission[0].permissionDescription, "运行 Maker 构建");
  assert.equal(tokenicodePendingPermission[0].interactionState, "pending");
  assert.equal(tokenicodePendingPermission[0].resolved, false);
}

const tokenicodeAskUserQuestion = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-question-1",
    content: "",
    metadata: {
      runtimeStatus: "running",
      pendingPermission: {
        type: "permission_request",
        requestId: "question-request-1",
        toolName: "AskUserQuestion",
        toolUseId: "question-tool-use-1",
        input: {
          questions: [
            {
              header: "方向",
              question: "下一步优先做什么？",
              options: [
                { label: "修交互", description: "优先流畅度" },
                { label: "接预览" },
              ],
            },
          ],
        },
      },
    },
  },
]);
assert.equal(tokenicodeAskUserQuestion.length, 1);
assert.equal(tokenicodeAskUserQuestion[0]?.type, "question");
if (tokenicodeAskUserQuestion[0]?.type === "question") {
  assert.equal(tokenicodeAskUserQuestion[0].permissionData?.requestId, "question-request-1");
  assert.equal(tokenicodeAskUserQuestion[0].permissionData?.toolName, "AskUserQuestion");
  assert.equal(tokenicodeAskUserQuestion[0].toolName, "AskUserQuestion");
  assert.equal(tokenicodeAskUserQuestion[0].questions?.[0]?.header, "方向");
  assert.equal(tokenicodeAskUserQuestion[0].questions?.[0]?.question, "下一步优先做什么？");
  assert.equal(tokenicodeAskUserQuestion[0].questions?.[0]?.options[0]?.label, "修交互");
  assert.equal(tokenicodeAskUserQuestion[0].interactionState, "pending");
  assert.equal(tokenicodeAskUserQuestion[0].resolved, false);
}

const tokenicodeExitPlanMode = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-plan-1",
    content: "1. 接 TOKENICODE 原生 UI\n2. 再接项目能力",
    metadata: {
      runtimeStatus: "running",
      pendingPermission: {
        type: "permission_request",
        requestId: "plan-request-1",
        toolName: "ExitPlanMode",
        toolUseId: "plan-tool-use-1",
        input: { plan: "迁移计划" },
      },
    },
  },
]);
assert.equal(tokenicodeExitPlanMode.length, 1);
assert.equal(tokenicodeExitPlanMode[0]?.type, "plan_review");
if (tokenicodeExitPlanMode[0]?.type === "plan_review") {
  assert.equal(tokenicodeExitPlanMode[0].permissionData?.requestId, "plan-request-1");
  assert.equal(tokenicodeExitPlanMode[0].permissionData?.toolName, "ExitPlanMode");
  assert.equal(tokenicodeExitPlanMode[0].planContent, "1. 接 TOKENICODE 原生 UI\n2. 再接项目能力");
  assert.equal(tokenicodeExitPlanMode[0].interactionState, "pending");
  assert.equal(tokenicodeExitPlanMode[0].resolved, false);
}

const tokenicodeResolvedAskUserQuestion = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-question-resolved-1",
    content: "",
    metadata: {
      runtimeStatus: "success",
      resolvedPermission: {
        requestId: "question-request-2",
        toolName: "AskUserQuestion",
        toolUseId: "question-tool-use-2",
        allow: true,
        input: {
          questions: [
            {
              question: "确认吗？",
              options: [{ label: "确认" }],
            },
          ],
          answers: { "0": "确认" },
        },
      },
    },
  },
]);
assert.equal(tokenicodeResolvedAskUserQuestion[0]?.type, "question");
if (tokenicodeResolvedAskUserQuestion[0]?.type === "question") {
  assert.equal(tokenicodeResolvedAskUserQuestion[0].interactionState, "resolved");
  assert.equal(tokenicodeResolvedAskUserQuestion[0].resolved, true);
}

const tokenicodeRuntimeToolMessages = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-tool-1",
    content: "构建已完成。",
    metadata: {
      runtimeStatus: "success",
      runtimeToolEvents: [
        {
          type: "tool_use_complete",
          toolName: "maker_build_current_directory",
          toolUseId: "tool-use-1",
          input: { projectId: "project-1" },
        },
        {
          type: "tool_result",
          toolUseId: "tool-use-1",
          content: "build ok",
        },
      ],
    },
  },
]);
assert.equal(tokenicodeRuntimeToolMessages.length, 3);
assert.equal(tokenicodeRuntimeToolMessages[0]?.type, "tool_use");
assert.equal(tokenicodeRuntimeToolMessages[1]?.type, "tool_result");
assert.equal(tokenicodeRuntimeToolMessages[2]?.type, "text");
const runtimeToolUse = tokenicodeRuntimeToolMessages.find((message) => message.type === "tool_use");
const runtimeToolResult = tokenicodeRuntimeToolMessages.find((message) => message.type === "tool_result");
assert.equal(runtimeToolUse?.toolName, "maker_build_current_directory");
assert.deepEqual(runtimeToolUse?.toolInput, { projectId: "project-1" });
assert.equal(runtimeToolResult?.toolName, "maker_build_current_directory");
assert.equal(runtimeToolResult?.toolResultContent, "build ok");
assert.equal(runtimeToolResult?.toolCompleted, true);

const tokenicodeActionPreviewPermission = toTokenicodeChatMessages([], [
  {
    id: "preview-1",
    sessionId: "session-1",
    projectId: "project-1",
    status: "pending",
    actionKind: "maker_build",
    toolName: "maker_build_current_directory",
    title: "运行 Maker 构建",
    summary: "调用 maker_build_current_directory 构建当前项目",
    args: { projectId: "project-1" },
    affectedPaths: [".maker/logs/build/build-success.txt"],
    riskLevel: "medium",
    expectedCostText: "本地构建",
    expectedDurationText: "约 30 秒",
    createdAt: "2026-07-06T00:00:01.000Z",
    raw: {},
  },
]);
assert.equal(tokenicodeActionPreviewPermission.length, 1);
assert.equal(tokenicodeActionPreviewPermission[0]?.type, "permission");
if (tokenicodeActionPreviewPermission[0]?.type === "permission") {
  assert.equal(tokenicodeActionPreviewPermission[0].permissionData?.requestId, "action-preview:preview-1");
  assert.equal(tokenicodeActionPreviewPermission[0].permissionData?.toolName, "maker_build_current_directory");
  assert.equal(tokenicodeActionPreviewPermission[0].permissionData?.input.actionKind, "maker_build");
  assert.equal(tokenicodeActionPreviewPermission[0].permissionDescription, "运行 Maker 构建");
}

const tokenicodeFileCreatePreview = toTokenicodeChatMessages([], [
  {
    id: "preview-file-1",
    sessionId: "session-1",
    projectId: "project-1",
    status: "pending",
    actionKind: "file_create",
    toolName: "agent.file_create",
    title: "新建文件：AGENT_WRITE_TEST.md",
    summary: "新建 AGENT_WRITE_TEST.md，250 bytes",
    args: { path: "AGENT_WRITE_TEST.md", content: "# Agent 写入测试\n" },
    affectedPaths: ["AGENT_WRITE_TEST.md"],
    riskLevel: "medium",
    createdAt: "2026-07-06T00:00:02.000Z",
    raw: {},
  },
]);
assert.equal(tokenicodeFileCreatePreview.length, 2);
assert.equal(tokenicodeFileCreatePreview[0]?.type, "tool_use");
assert.equal(tokenicodeFileCreatePreview[1]?.type, "permission");
if (tokenicodeFileCreatePreview[0]?.type === "tool_use") {
  assert.equal(tokenicodeFileCreatePreview[0].toolName, "Write");
  assert.deepEqual(tokenicodeFileCreatePreview[0].toolInput, {
    file_path: "AGENT_WRITE_TEST.md",
    content: "# Agent 写入测试\n",
  });
}

const tokenicodeExecutedFileCreate = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-executed-file-1",
    content: "动作已执行：新建文件：AGENT_WRITE_TEST.md\n\n--- a/AGENT_WRITE_TEST.md +++ b/AGENT_WRITE_TEST.md",
    metadata: {
      executed: true,
      actionKind: "file_create",
      actionPreviewId: "preview-file-2",
    },
  },
], [
  {
    id: "preview-file-2",
    sessionId: "session-1",
    projectId: "project-1",
    status: "executed",
    actionKind: "file_create",
    toolName: "agent.file_create",
    title: "新建文件：AGENT_WRITE_TEST.md",
    summary: "新建 AGENT_WRITE_TEST.md，250 bytes",
    args: { path: "AGENT_WRITE_TEST.md", content: "# Agent 写入测试\n" },
    affectedPaths: ["AGENT_WRITE_TEST.md"],
    riskLevel: "medium",
    createdAt: "2026-07-06T00:00:02.000Z",
    raw: {},
  },
]);
assert.equal(tokenicodeExecutedFileCreate.length, 1);
assert.equal(tokenicodeExecutedFileCreate[0]?.type, "tool_use");
assert.equal(tokenicodeExecutedFileCreate[0]?.toolName, "Write");
assert.equal(
  tokenicodeExecutedFileCreate.some((message) => message.type === "text" && message.content.includes("--- a/AGENT_WRITE_TEST.md")),
  false,
);

const tokenicodeAutoExecutedFileCreate = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-auto-executed-file-1",
    content: "动作已执行：新建文件：AGENT_WRITE_TEST.md\n\n--- a/AGENT_WRITE_TEST.md +++ b/AGENT_WRITE_TEST.md",
    metadata: {
      executed: true,
      actionKind: "file_create",
      actionPreviewId: "preview-file-3",
      autoExecuted: true,
    },
  },
], [
  {
    id: "preview-file-3",
    sessionId: "session-1",
    projectId: "project-1",
    status: "executed",
    actionKind: "file_create",
    toolName: "agent.file_create",
    title: "新建文件：AGENT_WRITE_TEST.md",
    summary: "覆盖 AGENT_WRITE_TEST.md",
    args: { path: "AGENT_WRITE_TEST.md", content: "# Agent 写入测试\n" },
    affectedPaths: ["AGENT_WRITE_TEST.md"],
    riskLevel: "medium",
    createdAt: "2026-07-06T00:00:02.000Z",
    raw: {},
  },
]);
assert.equal(tokenicodeAutoExecutedFileCreate.length, 1);
assert.equal(tokenicodeAutoExecutedFileCreate[0]?.type, "tool_use");
assert.equal(tokenicodeAutoExecutedFileCreate[0]?.toolName, "Write");

const tokenicodeMakerActionBlockText = toTokenicodeChatMessages([
  {
    ...baseMessage,
    id: "assistant-maker-actions-1",
    content: "收到，准备创建文件。\n\nMAKER_AGENT_ACTIONS```json\n{\"actions\":[{\"actionKind\":\"file_create\",\"args\":{\"path\":\"A.md\",\"content\":\"x\"}}]}\n```",
    metadata: { runtimeStatus: "success" },
  },
]);
assert.equal(tokenicodeMakerActionBlockText.length, 1);
assert.equal(tokenicodeMakerActionBlockText[0]?.type, "text");
assert.equal(tokenicodeMakerActionBlockText[0]?.content, "收到，准备创建文件。");

assert.equal(
  shouldSubmitAgentComposerInput({
    key: "Enter",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
  }),
  true,
);
assert.equal(
  shouldSubmitAgentComposerInput({
    key: "Enter",
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
  }),
  false,
);
assert.equal(
  shouldSubmitAgentComposerInput({
    key: "Enter",
    shiftKey: false,
    ctrlKey: true,
    metaKey: false,
  }),
  false,
);
assert.equal(
  shouldSubmitAgentComposerInput({
    key: "Enter",
    shiftKey: false,
    ctrlKey: false,
    metaKey: true,
  }),
  false,
);
assert.equal(
  shouldSubmitAgentComposerInput({
    key: "Enter",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    nativeEvent: { isComposing: true },
  }),
  false,
);
assert.equal(
  shouldSubmitAgentComposerInput({
    key: "Enter",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    keyCode: 229,
  }),
  false,
);
assert.equal(
  shouldSubmitAgentComposerInput(
    {
      key: "Enter",
      shiftKey: false,
      ctrlKey: true,
      metaKey: false,
    },
    "modifierEnter",
  ),
  true,
);
assert.equal(
  shouldSubmitAgentComposerInput(
    {
      key: "Enter",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
    },
    "modifierEnter",
  ),
  false,
);

const draftStorage = createMemoryStorage();
const draftScope = "session/a b";
const draftKey = agentComposerDraftStorageKey(draftScope);
assert.equal(draftKey, "taptap.agent.composerDraft.session%2Fa%20b");
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "");
writeAgentComposerDraft(draftStorage, draftScope, "继续做 Agent 页草稿", 1783310000000);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "继续做 Agent 页草稿");
writeAgentComposerDraft(draftStorage, draftScope, "", 1783310000001);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "");
writeAgentComposerDraft(draftStorage, draftScope, "待保留", 1783310000002);
clearAgentComposerDraft(draftStorage, draftScope);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "");
assert.deepEqual(readAgentComposerDraftAttachments(draftStorage, draftScope), []);
writeAgentComposerDraft(draftStorage, draftScope, "", [
  {
    fileName: "note.txt",
    mimeType: "text/plain;charset=utf-8",
    sizeBytes: 11,
    dataUrl: `data:text/plain;charset=utf-8,${encodeURIComponent("hello draft")}`,
  },
  {
    fileName: "large.log",
    mimeType: "text/plain",
    sizeBytes: 300 * 1024,
    dataUrl: `data:text/plain,${"A".repeat(300 * 1024)}`,
  },
]);
const draftAttachments = readAgentComposerDraftAttachments(draftStorage, draftScope);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "");
assert.equal(draftAttachments.length, 1);
assert.equal(draftAttachments[0]?.fileName, "note.txt");
assert.equal(decodeURIComponent(draftAttachments[0]?.dataUrl.split(",")[1] ?? ""), "hello draft");
writeAgentComposerDraft(draftStorage, draftScope, "带附件草稿", [
  {
    fileName: "state.json",
    mimeType: "application/json",
    sizeBytes: 2,
    dataUrl: "data:application/json,%7B%7D",
  },
]);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "带附件草稿");
assert.equal(readAgentComposerDraftAttachments(draftStorage, draftScope)[0]?.fileName, "state.json");
writeAgentComposerDraft(draftStorage, draftScope, "", []);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "");
assert.deepEqual(readAgentComposerDraftAttachments(draftStorage, draftScope), []);
writeAgentComposerDraft(draftStorage, draftScope, "路径附件草稿", [
  {
    fileName: "large.bin",
    mimeType: "application/octet-stream",
    sizeBytes: 48 * 1024 * 1024,
    path: "G:\\TapTap_Maker\\Projects\\Azure Mirage\\assets\\large.bin",
  },
]);
const pathDraftAttachments = readAgentComposerDraftAttachments(draftStorage, draftScope);
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "路径附件草稿");
assert.equal(pathDraftAttachments.length, 1);
assert.equal(pathDraftAttachments[0]?.path, "G:\\TapTap_Maker\\Projects\\Azure Mirage\\assets\\large.bin");
assert.equal(pathDraftAttachments[0]?.dataUrl, undefined);
assert.ok((draftStorage.getItem(draftKey) ?? "").length < 1000, "path-only attachment draft should stay small");
draftStorage.setItem(draftKey, "{not valid json");
assert.equal(readAgentComposerDraft(draftStorage, draftScope), "");
assert.deepEqual(readAgentComposerDraftAttachments(draftStorage, draftScope), []);
const throwingDraftStorage: AgentComposerDraftStorage = {
  getItem: () => {
    throw new Error("storage unavailable");
  },
  setItem: () => {
    throw new Error("quota exceeded");
  },
  removeItem: () => {
    throw new Error("remove failed");
  },
};
assert.equal(readAgentComposerDraft(throwingDraftStorage, draftScope), "");
writeAgentComposerDraft(throwingDraftStorage, draftScope, "不会抛出", 1783310000003);
writeAgentComposerDraft(throwingDraftStorage, draftScope, "", 1783310000004);
clearAgentComposerDraft(throwingDraftStorage, draftScope);

const contextSnapshot: AgentContextSnapshot = {
  generatedAt: "2026-07-06T00:00:00.000Z",
  selectedProjectId: "project-1",
  page: {
    preview: {
      active: true,
      hidden: false,
      muted: false,
      projectId: "project-1",
    },
  },
  project: {
    id: "project-1",
    name: "Azure Mirage",
    rootPath: "G:\\TapTap_Maker\\Projects\\Azure Mirage",
    makerProjectId: "maker-1",
    configPath: "G:\\TapTap_Maker\\Projects\\Azure Mirage\\taptap.json",
  },
  projects: [
    {
      id: "project-1",
      name: "Azure Mirage",
      rootPath: "G:\\TapTap_Maker\\Projects\\Azure Mirage",
      makerProjectId: "maker-1",
      configPath: "G:\\TapTap_Maker\\Projects\\Azure Mirage\\taptap.json",
    },
  ],
  tools: [
    {
      name: "generate_image",
      description: "生成图片资源",
      category: "asset",
      required: ["prompt"],
      inputSchema: { type: "object" },
    },
  ],
  tasks: [
    {
      taskId: "task-1",
      projectId: "project-1",
      toolName: "generate_image",
      status: "succeeded",
      inputSummary: "生成主角头像",
      inputJson: "{}",
      startedAt: "2026-07-06T00:00:00.000Z",
      finishedAt: "2026-07-06T00:01:00.000Z",
    },
  ],
  generations: [],
  assets: [
    {
      id: "asset-1",
      projectId: "project-1",
      absolutePath: "G:\\TapTap_Maker\\Projects\\Azure Mirage\\assets\\hero.png",
      relativePath: "assets/hero.png",
      fileName: "hero.png",
      extension: ".png",
      assetType: "image",
      sizeBytes: 1024,
      mtimeMs: 1783310000000,
      status: "ready",
      updatedAt: "2026-07-06T00:00:00.000Z",
    },
  ],
  knowledgeReferences: [
    {
      id: "knowledge:urhox:05-ui-and-interaction/灰语-UrhoX Yoga UI库完整探测指南.md",
      title: "UrhoX Yoga UI库完整探测指南",
      relativePath: "05-ui-and-interaction/灰语-UrhoX Yoga UI库完整探测指南.md",
      absolutePath: "C:\\Users\\Administrator\\Documents\\Codex\\2026-07-04\\wo\\work\\urhox-distilled-docs\\05-ui-and-interaction\\灰语-UrhoX Yoga UI库完整探测指南.md",
      category: "05-ui-and-interaction",
      summary: "Reference-only Yoga UI 知识索引，必须优先服从当前项目事实。",
      referenceOnly: true,
    },
  ],
  workflows: [],
  workflowRuns: [],
  credits: [],
  buildLogs: {
    projectId: "project-1",
    projectName: "Azure Mirage",
    projectRoot: "G:\\TapTap_Maker\\Projects\\Azure Mirage",
    generatedAt: "2026-07-06T00:00:00.000Z",
    runtime: {
      runtimeLog: {
        name: "runtime.log",
        relativePath: ".maker/logs/runtime.log",
        sizeBytes: 256,
        updatedAt: "2026-07-06T00:00:00.000Z",
        exists: true,
        tailLines: ["ready"],
      },
      levelCounts: {},
    },
    buildLogs: [
      {
        file: {
          name: "build.log",
          relativePath: ".maker/logs/build.log",
          sizeBytes: 512,
          updatedAt: "2026-07-06T00:00:00.000Z",
          exists: true,
          tailLines: ["ok"],
        },
        keyValues: [],
        rawText: "ok",
        flags: [],
      },
    ],
  },
  counts: {
    projects: 1,
    tools: 1,
    tasks: 1,
    generations: 0,
    assets: 1,
    workflows: 0,
    workflowRuns: 0,
    credits: 0,
    buildLogs: 1,
  },
};
const references = buildAgentComposerReferences(contextSnapshot);
assert.deepEqual(
  references.map((reference) => reference.id),
  [
    "project:project-1",
    "knowledge:urhox:05-ui-and-interaction/灰语-UrhoX Yoga UI库完整探测指南.md",
    "tool:generate_image",
    "asset:asset-1",
    "task:task-1",
    "build-log:.maker/logs/build.log",
    "runtime-log:.maker/logs/runtime.log",
    "preview:current",
  ],
);
const projectReference = references.find((reference) => reference.id === "project:project-1");
assert.equal(projectReference?.insertText, "@项目:Azure Mirage");
assert.equal(projectReference?.payload.kind, "project");
if (projectReference?.payload.kind === "project") {
  assert.equal(projectReference.payload.rootPath, "G:\\TapTap_Maker\\Projects\\Azure Mirage");
}
const assetReference = references.find((reference) => reference.id === "asset:asset-1");
assert.equal(assetReference?.payload.kind, "asset");
if (assetReference?.payload.kind === "asset") {
  assert.equal(assetReference.payload.relativePath, "assets/hero.png");
}
const previewReference = references.find((reference) => reference.id === "preview:current");
assert.equal(previewReference?.payload.kind, "preview");
if (previewReference?.payload.kind === "preview") {
  assert.equal(previewReference.payload.active, true);
  assert.equal(previewReference.payload.projectId, "project-1");
}
const knowledgeReference = references.find((reference) => reference.id === "knowledge:urhox:05-ui-and-interaction/灰语-UrhoX Yoga UI库完整探测指南.md");
assert.equal(knowledgeReference?.insertText, "@知识库:UrhoX Yoga UI库完整探测指南");
assert.equal(knowledgeReference?.payload.kind, "knowledge");
if (knowledgeReference?.payload.kind === "knowledge") {
  assert.equal(knowledgeReference.payload.referenceOnly, true);
  assert.equal(knowledgeReference.payload.relativePath, "05-ui-and-interaction/灰语-UrhoX Yoga UI库完整探测指南.md");
}
assert.deepEqual(findAgentComposerReferenceTrigger("请检查 @项目", 7), {
  atPos: 4,
  filter: "项目",
});
assert.equal(findAgentComposerReferenceTrigger("email@example.com", 17), null);
assert.equal(findAgentComposerReferenceTrigger("请检查 @项目 名称", 8), null);
assert.equal(filterAgentComposerReferences(references, "hero").map((reference) => reference.id).join(","), "asset:asset-1");
assert.deepEqual(
  replaceAgentComposerReferenceToken("请检查 @项", 6, "@项目:Azure Mirage"),
  {
    value: "请检查 @项目:Azure Mirage ",
    cursorPos: 21,
  },
);
assert.deepEqual(
  replaceAgentComposerReferenceToken("请检查", 3, "@项目:Azure Mirage"),
  {
    value: "请检查 @项目:Azure Mirage ",
    cursorPos: 21,
  },
);

const removedLegacyAgentUiPaths = [
  "apps/desktop/src/features/agent/assistant-ui",
  "apps/desktop/src/features/agent/components",
  "apps/desktop/src/features/agent/shell",
];
for (const legacyPath of removedLegacyAgentUiPaths) {
  assert.equal(
    fs.existsSync(path.join(process.cwd(), legacyPath)),
    false,
    `${legacyPath} must stay out of active Agent UI after TOKENICODE migration`,
  );
}

const tokenicodeAgentPageSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/TokenicodeAgentPage.tsx"),
  "utf8",
);
assert.match(
  tokenicodeAgentPageSource,
  /import \{ AppShell as TokenicodeUpstreamAppShell \} from "\.\/tokenicode\/upstream\/components\/layout\/AppShell"/,
  "TokenicodeAgentPage must import the upstream TOKENICODE AppShell as the active Agent page base",
);
assert.match(
  tokenicodeAgentPageSource,
  /import \{ ChatPanel as TokenicodeUpstreamChatPanel \} from "\.\/tokenicode\/upstream\/components\/chat\/ChatPanel"/,
  "TokenicodeAgentPage must import the upstream TOKENICODE ChatPanel as the active chat surface",
);
assert.match(
  tokenicodeAgentPageSource,
  /import \{ SecondaryPanel as TokenicodeUpstreamSecondaryPanel \} from "\.\/tokenicode\/upstream\/components\/layout\/SecondaryPanel"/,
  "TokenicodeAgentPage must import the upstream TOKENICODE SecondaryPanel as the active secondary panel",
);
assert.match(
  tokenicodeAgentPageSource,
  /import "\.\/tokenicode\/upstream\/App\.css"/,
  "TokenicodeAgentPage must load the upstream TOKENICODE App.css instead of hand-patched global tokens",
);
assert.match(
  tokenicodeAgentPageSource,
  /<TokenicodeAgentAdapter project=\{project\} page=\{agentPage\} \/>/,
  "TokenicodeAgentPage must connect this project's Agent state through the thin TOKENICODE adapter",
);
assert.match(
  tokenicodeAgentPageSource,
  /<TokenicodeGamePreviewSlot[\s\S]*onPreviewHiddenChange=\{setPreviewManuallyHidden\}/,
  "TokenicodeAgentPage must mount the preserved game preview through the TOKENICODE secondary-panel slot",
);
assert.match(
  tokenicodeAgentPageSource,
  /<TokenicodeUpstreamAppShell[\s\S]*sidebar=\{<TokenicodeUpstreamSidebar \/>\}[\s\S]*main=\{<TokenicodeUpstreamChatPanel \/>\}[\s\S]*secondary=\{<TokenicodeUpstreamSecondaryPanel \/>\}/,
  "TokenicodeAgentPage must render upstream AppShell/Sidebar/ChatPanel/SecondaryPanel as the main Agent UI",
);
assert.doesNotMatch(
  tokenicodeAgentPageSource,
  /TokenicodeChatSurface|TokenicodeSidebar|TokenicodeSecondaryPanel|useAgentWorkspace/,
  "TokenicodeAgentPage must not keep the old mixed Agent UI components or direct useAgentWorkspace coupling in the page entry",
);


assert.match(
  tokenicodeAgentPageSource,
  /data-tokenicode-agent-page[\s\S]*data-local-context-menu[\s\S]*data-no-app-context-menu/,
  "TokenicodeAgentPage must mark the TOKENICODE surface as a local context menu zone so the desktop fallback context menu does not open on top of TOKENICODE menus",
);

const tokenicodeAgentAdapterSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/bridge/TokenicodeAgentAdapter.tsx"),
  "utf8",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /const agent = useAgentWorkspace\(\{ project, page, subscribeToSessionEvents: false \}\)/,
  "TokenicodeAgentAdapter must keep useAgentWorkspace only as a compatibility seam and disable its old SSE hot subscription",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /toTokenicodeChatMessages\(agent\.messages, agent\.actionPreviews\)/,
  "TokenicodeAgentAdapter must map this project's persisted messages and pending action previews into TOKENICODE ChatMessage state through a thin seam",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /areTokenicodeTabsEquivalent\(current, nextTab\)/,
  "TokenicodeAgentAdapter must avoid no-op chatStore writes so upstream TOKENICODE chat rendering is not forced through redundant full-tab updates",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /shouldClearPartial = isTerminalSessionStatus\(status\)[\s\S]*current\.partialText[\s\S]*current\.partialThinking/,
  "TokenicodeAgentAdapter must only clear TOKENICODE partial stream state at terminal boundaries, not on every Agent state sync",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /const runtimeBusy = agent\.sending \|\| Boolean\([\s\S]*isSessionBusy\(existing\.sessionStatus\)[\s\S]*hasRunningRuntimeMessage\(agent\.messages\)/,
  "TokenicodeAgentAdapter snapshot sync must only trust persisted runtimeStatus=running when the current TOKENICODE tab is already live-busy, so reopening old sessions does not fake output state",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /const runtimeBusy = agent\.sending \|\| hasRunningRuntimeMessage\(agent\.messages\)/,
  "TokenicodeAgentAdapter must not treat historical persisted runtimeStatus=running messages as a live runtime by themselves",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /filterSnapshotMessagesForRunningRuntime\(\s*toTokenicodeChatMessages\(agent\.messages, agent\.actionPreviews\),\s*runtimeBusy,\s*\)/,
  "TokenicodeAgentAdapter snapshot sync must filter running partial assistant text/thinking out of durable messages so TOKENICODE partialText/partialThinking remains the streaming path",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /message\.metadata\.runtimeStatus === "running"/,
  "TokenicodeAgentAdapter must read the real AgentMessageRecord metadata.runtimeStatus field for running-state sync",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /partialText:\s*""\s*,\s*\n\s*partialThinking:\s*""\s*,\s*\n\s*sessionStatus:/,
  "TokenicodeAgentAdapter must not unconditionally wipe upstream partialText/partialThinking during chatStore sync",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /timelineEvents\.flatMap|timelineEventToMessage|getAgentTimelineEventsFromMetadata/,
  "TokenicodeAgentAdapter must not flatten this project's harness timeline into multiple TOKENICODE chat/tool/thinking messages",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /agent\.sendMessage\(/,
  "TokenicodeAgentAdapter must not submit upstream InputBar text/files through the old one-shot sendMessage path",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /agent\.stopGeneration\(/,
  "TokenicodeAgentAdapter must not stop TOKENICODE sessions through the old one-shot stopGeneration path",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /if \(settings\.secondaryPanelTab !== "gamePreview"\) settings\.setSecondaryTab\("gamePreview"\)/,
  "TokenicodeAgentAdapter must default the TOKENICODE secondary panel to the preserved game preview tab",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /function actionPreviewToMessage/,
  "TokenicodeAgentAdapter must not turn this project's action previews into synthetic TOKENICODE tool-use messages",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /function toAgentAttachment\(file: FileAttachment\): AgentMessageAttachmentInput/,
  "TokenicodeAgentAdapter must convert TOKENICODE file attachments to this project's Agent attachment input",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /agentRuntimeSessionManager\.spawn\(/,
  "TokenicodeAgentAdapter must spawn or attach a long-lived Agent runtime session through AgentRuntimeSessionManager before submitting TOKENICODE input",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /agentRuntimeSessionManager\.sendInput\(/,
  "TokenicodeAgentAdapter must submit TOKENICODE input through AgentRuntimeSessionManager instead of one-shot sendAgentMessage",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /agentRuntimeSessionManager\.respondControlRequest\(/,
  "TokenicodeAgentAdapter must route TOKENICODE permission/question/plan control responses through AgentRuntimeSessionManager",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /agentRuntimeSessionManager\.stop\(/,
  "TokenicodeAgentAdapter must stop the long-lived Agent runtime session instead of only aborting a one-shot HTTP request",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /agentRuntimeSessionManager\.subscribeEvents\(sessionId,[\s\S]*applyTokenicodeAgentSessionEvent\(sessionId, event\)/,
  "TokenicodeAgentAdapter must subscribe runtime session events directly into the TOKENICODE store event sink instead of relying only on useAgentWorkspace snapshot sync",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /shouldPreserveSelectedSession\(currentSelected, selectedTab, knownSessionIds\)/,
  "TokenicodeAgentAdapter session list sync must preserve the current TOKENICODE-selected tab instead of forcing selection back to useAgentWorkspace.activeSession",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /function shouldPreserveSelectedSession\([\s\S]*knownSessionIds\.has\(selectedSessionId\)[\s\S]*isDraftSessionId\(selectedSessionId\)[\s\S]*selectedTab\.messages\.length > 0[\s\S]*selectedTab\.sessionStatus !== "idle"/,
  "TokenicodeAgentAdapter must keep draft/runtime local tabs that still contain visible chat state",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /const sessionId = resolveRuntimeEventSessionId\(selectedSessionId, agent\.activeSession\?\.id\)/,
  "TokenicodeAgentAdapter runtime event subscription must prefer the selected real runtime tab over stale useAgentWorkspace.activeSession",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /function isDraftSessionId\(value: string \| null \| undefined\)[\s\S]*value\.startsWith\(DRAFT_SESSION_PREFIX\)[\s\S]*value\.startsWith\("draft_"\)/,
  "TokenicodeAgentAdapter must recognize both this project's draft prefix and TOKENICODE upstream draft_ ids",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /sessionId: isDraftSessionId\(payload\.tabId\) \? undefined : payload\.tabId/,
  "TokenicodeAgentAdapter must spawn a fresh runtime session when submitting from a TOKENICODE draft tab",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /const targetSessionId = selectedSessionId \?\? agent\.activeSession\?\.id \?\? draftSessionId;[\s\S]*if \(isDraftSessionId\(targetSessionId\)\) return;[\s\S]*if \(agent\.activeSession\?\.id !== targetSessionId\) return;/,
  "TokenicodeAgentAdapter snapshot sync must not paint stale activeSession messages into a selected new-task draft tab",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /selectedSessionId:\s*agent\.activeSession\?\.id\s*\?\?\s*draftSessionId/,
  "TokenicodeAgentAdapter must not directly overwrite selectedSessionId from stale useAgentWorkspace.activeSession during session list sync",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /promoteDraftTabToRuntimeSession\(payload\.tabId, runtimeSessionId\)/,
  "TokenicodeAgentAdapter must promote the draft tab UI state to the real runtime session before backend snapshot sync can switch selectedSessionId",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /function promoteDraftTabToRuntimeSession\(draftTabId: string, runtimeSessionId: string\)[\s\S]*tabs\.set\(runtimeSessionId, runtimeTab\)[\s\S]*useSessionStore\.setState\(\{ selectedSessionId: runtimeSessionId \}\)/,
  "TokenicodeAgentAdapter must keep the optimistic user bubble visible while draft session selection changes to the real runtime session",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /messages: mergePendingOptimisticTurnMessages\(existingRuntimeTab\?\.messages \?\? draftTab\.messages, draftTab\)/,
  "TokenicodeAgentAdapter must carry pending optimistic user turns across draft-to-runtime session promotion",
);
assert.match(
  tokenicodeAgentAdapterSource,
  /const inputResult = await agentRuntimeSessionManager\.sendInput\([\s\S]*if \(!inputResult\.accepted\) \{[\s\S]*agent\.applySessionDetail\(inputResult\.detail\)/,
  "TokenicodeAgentAdapter must not apply the accepted sendInput stale detail snapshot because the durable user turn arrives asynchronously through runtime events",
);

const agentWorkspaceTypesSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/types.ts"),
  "utf8",
);
assert.match(
  agentWorkspaceTypesSource,
  /subscribeToSessionEvents\?: boolean/,
  "useAgentWorkspace must expose an explicit option so TOKENICODE can opt out of the old React-state SSE hot path",
);

const useAgentWorkspaceSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/hooks/useAgentWorkspace.ts"),
  "utf8",
);
assert.match(
  useAgentWorkspaceSource,
  /subscribeToSessionEvents = true/,
  "useAgentWorkspace must keep old consumers compatible while allowing TOKENICODE to disable the old SSE subscription",
);
assert.match(
  useAgentWorkspaceSource,
  /if \(!subscribeToSessionEvents\) return undefined;[\s\S]*subscribeAgentSessionEvents\(activeSession\.id/,
  "useAgentWorkspace must guard the old subscribeAgentSessionEvents hot path behind subscribeToSessionEvents",
);
assert.doesNotMatch(
  tokenicodeAgentAdapterSource,
  /agent\.sendMessage\(/,
  "TokenicodeAgentAdapter must not use the old one-shot HTTP sendMessage path for the TOKENICODE main input flow",
);

const tokenicodeRuntimeEventSinkSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/bridge/TokenicodeAgentRuntimeEventSink.ts"),
  "utf8",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /export function applyTokenicodeAgentSessionEvent\(tabId: string, event: AgentSessionEvent\)/,
  "TokenicodeAgentRuntimeEventSink must expose the direct AgentSessionEvent -> TOKENICODE store bridge",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /event\.type === "message_upsert"[\s\S]*upsertTokenicodeAgentMessage\(tabId, event\.message\)/,
  "TokenicodeAgentRuntimeEventSink must incrementally upsert backend message events into TOKENICODE chat state",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /event\.type === "action_preview_upsert"[\s\S]*upsertTokenicodeActionPreview\(tabId, event\.preview\)/,
  "TokenicodeAgentRuntimeEventSink must incrementally upsert backend action preview events into TOKENICODE tool/permission cards",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /removeTokenicodeMessagesForActionPreview/,
  "TokenicodeAgentRuntimeEventSink must replace stale action preview cards when a pending preview becomes executed",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /event\.type === "message_remove"[\s\S]*removeTokenicodeMessagesForAgentRecord\(tabId, event\.messageId\)/,
  "TokenicodeAgentRuntimeEventSink must incrementally remove backend message events from TOKENICODE chat state",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /partialText: record\.content/,
  "TokenicodeAgentRuntimeEventSink must render running assistant content through TOKENICODE partialText instead of rebuilding full messages on every stream delta",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /partialThinking: thinkingText/,
  "TokenicodeAgentRuntimeEventSink must render running assistant thinking through TOKENICODE partialThinking",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /shouldReplaceOptimisticUserTurn[\s\S]*record\.role === "user"[\s\S]*optimisticTurnInput === record\.content\.trim\(\)[\s\S]*filter\(\(message\) => message\.id !== optimisticTurnMessageId\)/,
  "TokenicodeAgentRuntimeEventSink must replace the locally rendered optimistic user turn when the durable backend user message event arrives",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /ensurePendingOptimisticUserTurn\([\s\S]*record\.role === "assistant"[\s\S]*pendingTurnMessageId[\s\S]*role: "user" as const/,
  "TokenicodeAgentRuntimeEventSink must keep the optimistic user turn ahead of the assistant stream if an assistant event arrives before the durable user event",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /removeSealedPartialDuplicates\([\s\S]*message\.id\.startsWith\("sealed-partial:"\)/,
  "TokenicodeAgentRuntimeEventSink must remove sealed partial duplicates when the backend later sends the durable assistant message",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /setSessionStatus\(tabId, status\)/,
  "TokenicodeAgentRuntimeEventSink must map backend status events to TOKENICODE session status",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /if \(state === "idle"\) drainPendingTokenicodeAgentMessages\(tabId\)/,
  "TokenicodeAgentRuntimeEventSink must drain queued TOKENICODE follow-up messages when the project Agent runtime becomes idle",
);
assert.match(
  tokenicodeRuntimeEventSinkSource,
  /shiftPendingMessage\(tabId\)[\s\S]*submitPendingTextViaTokenicodeAgentAdapter\(tabId, text\)/,
  "TokenicodeAgentRuntimeEventSink must submit queued follow-up text through the project Agent adapter after rendering it as the next user turn",
);

const agentRuntimeSessionManagerSource = fs.readFileSync(
  path.join(process.cwd(), "apps/server/src/agent/agentRuntimeSessionManager.ts"),
  "utf8",
);
for (const requiredMethod of ["spawn", "sendInput", "respondControlRequest", "stop"]) {
  assert.match(
    agentRuntimeSessionManagerSource,
    new RegExp(`\\b${requiredMethod}\\(`),
    `AgentRuntimeSessionManager must implement ${requiredMethod}()`,
  );
}
assert.match(
  agentRuntimeSessionManagerSource,
  /emitAgentSessionEvent/,
  "AgentRuntimeSessionManager must publish updates through the session event bus used by TOKENICODE adapter subscriptions",
);
const serverSessionEventsSource = fs.readFileSync(
  path.join(process.cwd(), "apps/server/src/agent/sessionEvents.ts"),
  "utf8",
);
assert.match(
  serverSessionEventsSource,
  /type: "action_preview_upsert"; sessionId: string; preview: AgentActionPreviewRecord/,
  "Server session events must expose action preview updates so TOKENICODE does not depend on stale snapshot polling for permission cards",
);
const desktopContractsSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/contracts.ts"),
  "utf8",
);
assert.match(
  desktopContractsSource,
  /type: "action_preview_upsert"; sessionId: string; preview: AgentActionPreviewRecord/,
  "Desktop AgentSessionEvent contract must include action preview updates",
);
const serverSessionStoreSource = fs.readFileSync(
  path.join(process.cwd(), "apps/server/src/agent/sessionStore.ts"),
  "utf8",
);
assert.match(
  serverSessionStoreSource,
  /shouldAutoExecuteProjectFileAction\(preview\.actionKind\)[\s\S]*autoExecuteProjectFilePreview/,
  "Session store must auto-execute project file previews instead of requiring manual confirmation inside the selected project root",
);
assert.match(
  serverSessionStoreSource,
  /emitAgentSessionEvent\(\{ type: "action_preview_upsert"/,
  "Session store must emit action_preview_upsert when action preview state changes",
);
assert.match(
  agentRuntimeSessionManagerSource,
  /appendUserAgentMessage\(/,
  "AgentRuntimeSessionManager sendInput must own the asynchronous runtime turn instead of TokenicodeAgentAdapter awaiting sendAgentMessage directly",
);
assert.match(
  agentRuntimeSessionManagerSource,
  /ACTION_PREVIEW_REQUEST_PREFIX = "action-preview:"/,
  "AgentRuntimeSessionManager must handle existing action-preview permission requests through the real backend preview decision path",
);
assert.match(
  agentRuntimeSessionManagerSource,
  /pendingPermission/,
  "AgentRuntimeSessionManager must resolve real backend pendingPermission metadata for TOKENICODE permission/question/plan cards",
);

const agentRoutesSource = fs.readFileSync(
  path.join(process.cwd(), "apps/server/src/agent/routes.ts"),
  "utf8",
);
assert.match(
  agentRoutesSource,
  /\/api\/agent\/runtime-sessions/,
  "Agent routes must expose AgentRuntimeSessionManager spawn/input/control-response/stop endpoints",
);

const desktopAgentRuntimeSessionManagerSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/bridge/AgentRuntimeSessionManager.ts"),
  "utf8",
);
for (const requiredMethod of ["spawn", "sendInput", "respondControlRequest", "stop", "subscribeEvents"]) {
  assert.match(
    desktopAgentRuntimeSessionManagerSource,
    new RegExp(`\\b${requiredMethod}\\(`),
    `Desktop AgentRuntimeSessionManager facade must implement ${requiredMethod}()`,
  );
}
assert.match(
  desktopAgentRuntimeSessionManagerSource,
  /"__TAURI_INTERNALS__" in window/,
  "Desktop AgentRuntimeSessionManager must detect the Tauri runtime before using the desktop-native transport",
);
assert.match(
  desktopAgentRuntimeSessionManagerSource,
  /await import\("@tauri-apps\/api\/core"\)/,
  "Desktop AgentRuntimeSessionManager must use Tauri invoke as the desktop transport path",
);
for (const requiredCommand of [
  "agent_runtime_spawn",
  "agent_runtime_send_input",
  "agent_runtime_respond_control_request",
  "agent_runtime_stop",
  "agent_runtime_subscribe_events",
]) {
  assert.match(
    desktopAgentRuntimeSessionManagerSource,
    new RegExp(requiredCommand),
    `Desktop AgentRuntimeSessionManager must route through Tauri command ${requiredCommand}`,
  );
}
assert.match(
  desktopAgentRuntimeSessionManagerSource,
  /import\("@tauri-apps\/api\/event"\)/,
  "Desktop AgentRuntimeSessionManager must use Tauri events for runtime session events in the desktop app",
);
assert.match(
  desktopAgentRuntimeSessionManagerSource,
  /TAURI_AGENT_RUNTIME_EVENT = "taptap:agent-runtime-event"/,
  "Desktop AgentRuntimeSessionManager must subscribe to the Tauri Agent runtime event channel",
);
assert.match(
  desktopAgentRuntimeSessionManagerSource,
  /return spawnAgentRuntimeSession\(input\)/,
  "Desktop AgentRuntimeSessionManager must keep the HTTP spawn fallback for browser verification",
);
assert.match(
  desktopAgentRuntimeSessionManagerSource,
  /return subscribeAgentSessionEvents\(runtimeSessionId, onEvent, onError\)/,
  "Desktop AgentRuntimeSessionManager must keep the HTTP SSE fallback for browser verification",
);

const tauriLibSource = fs.readFileSync(
  path.join(process.cwd(), "src-tauri/src/lib.rs"),
  "utf8",
);
for (const requiredCommand of [
  "fn agent_runtime_spawn",
  "fn agent_runtime_send_input",
  "fn agent_runtime_respond_control_request",
  "fn agent_runtime_stop",
  "fn agent_runtime_subscribe_events",
]) {
  assert.match(
    tauriLibSource,
    new RegExp(requiredCommand),
    `Tauri lib.rs must implement ${requiredCommand} for the Agent runtime desktop transport`,
  );
}
for (const requiredHandler of [
  "agent_runtime_spawn",
  "agent_runtime_send_input",
  "agent_runtime_respond_control_request",
  "agent_runtime_stop",
  "agent_runtime_subscribe_events",
]) {
  assert.match(
    tauriLibSource,
    new RegExp(`tauri::generate_handler!\\[[\\s\\S]*${requiredHandler}`),
    `Tauri invoke_handler must register ${requiredHandler}`,
  );
}
assert.match(
  tauriLibSource,
  /const AGENT_RUNTIME_EVENT: &str = "taptap:agent-runtime-event"/,
  "Tauri lib.rs must define the Agent runtime event channel used by the desktop facade",
);
assert.match(
  tauriLibSource,
  /app\.manage\(AgentRuntimeEventBridge::default\(\)\)/,
  "Tauri setup must manage AgentRuntimeEventBridge state for event subscriptions",
);
assert.match(
  tauriLibSource,
  /TAPTAP_AGENT_RUNTIME_IPC/,
  "Tauri must enable the Node sidecar line-delimited Agent runtime IPC mode",
);
assert.doesNotMatch(
  tauriLibSource,
  /command\.args\(\["\/d", "\/s", "\/c", "npm\.cmd", "run", "dev:server"\]\)/,
  "Tauri debug sidecar must not launch the Agent runtime IPC server through npm run dev:server because the wrapper can break stdio IPC",
);
assert.match(
  tauriLibSource,
  /command\.args\(\[[\s\S]*"npx\.cmd"[\s\S]*"tsx"[\s\S]*"apps\/server\/src\/index\.ts"/,
  "Tauri debug sidecar must launch the server entrypoint directly so stdin/stdout remain connected to the Agent runtime IPC process",
);
assert.match(
  tauriLibSource,
  /fn agent_runtime_ipc_request\(/,
  "Tauri Agent runtime commands must use the Node sidecar IPC bridge for runtime requests",
);
assert.match(
  tauriLibSource,
  /AGENT_RUNTIME_IPC_REQUEST_SEQUENCE\.fetch_add\(1, Ordering::Relaxed\)/,
  "Tauri Agent runtime IPC request ids must use a process-local sequence instead of timestamp-only ids",
);
assert.match(
  tauriLibSource,
  /agent_runtime_method_post\([\s\S]*agent_runtime_ipc_request/,
  "Tauri Agent runtime requests must prefer IPC before falling back to HTTP",
);
assert.match(
  tauriLibSource,
  /fn should_fallback_agent_runtime_http\([\s\S]*Agent runtime IPC bridge has not been launched/,
  "Tauri Agent runtime HTTP fallback must be limited to IPC bridge startup unavailability, not normal IPC request failures",
);
assert.match(
  tauriLibSource,
  /"subscribeEvents"/,
  "Tauri Agent runtime event subscriptions must go through the Node sidecar IPC event stream",
);

const serverAgentRuntimeIpcSource = fs.readFileSync(
  path.join(process.cwd(), "apps/server/src/agent/agentRuntimeIpc.ts"),
  "utf8",
);
assert.match(
  serverAgentRuntimeIpcSource,
  /startAgentRuntimeIpc/,
  "Server sidecar must expose an Agent runtime IPC entrypoint",
);
for (const requiredMethod of ["spawn", "sendInput", "respondControlRequest", "stop", "subscribeEvents"]) {
  assert.match(
    serverAgentRuntimeIpcSource,
    new RegExp(`request\\.method === "${requiredMethod}"`),
    `Server Agent runtime IPC must dispatch ${requiredMethod}`,
  );
}
assert.match(
  serverAgentRuntimeIpcSource,
  /agentRuntimeSessionManager\.subscribeEvents/,
  "Server Agent runtime IPC must forward runtime session events without requiring Rust to open an SSE HTTP stream",
);
assert.match(
  serverAgentRuntimeIpcSource,
  /TAPTAP_AGENT_RUNTIME_IPC /,
  "Server Agent runtime IPC must write prefixed line-delimited JSON messages for Rust to demultiplex from stdout logs",
);

const tokenicodeSubmitBridgeSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/bridge/TokenicodeAgentSubmitBridge.ts"),
  "utf8",
);
assert.match(
  tokenicodeSubmitBridgeSource,
  /export async function submitViaTokenicodeAgentAdapter\(payload: TokenicodeAgentSubmitPayload\)/,
  "Tokenicode submit bridge must expose the upstream InputBar -> project Agent adapter seam",
);
assert.match(
  tokenicodeSubmitBridgeSource,
  /export async function submitPendingTextViaTokenicodeAgentAdapter\(tabId: string, text: string\)[\s\S]*activeSubmitHandler\(\{[\s\S]*tabId,[\s\S]*text,[\s\S]*rawInput: text,[\s\S]*files: \[\]/,
  "Tokenicode submit bridge must let the runtime event sink drain queued follow-up text through the same project Agent submit handler",
);
assert.match(
  tokenicodeSubmitBridgeSource,
  /export function hasTokenicodeAgentSubmitHandler\(\)[\s\S]*Boolean\(activeSubmitHandler\)/,
  "Tokenicode submit bridge must expose whether the project Agent submit path is active so InputBar can commit the local UI before awaiting runtime I/O",
);
assert.match(
  tokenicodeSubmitBridgeSource,
  /export async function stopViaTokenicodeAgentAdapter\(tabId: string\)/,
  "Tokenicode submit bridge must expose the upstream stop -> project Agent adapter seam",
);
assert.match(
  tokenicodeSubmitBridgeSource,
  /export async function respondPermissionViaTokenicodeAgentAdapter\(payload: TokenicodeAgentPermissionPayload\)/,
  "Tokenicode submit bridge must expose the upstream permission card -> project Agent adapter seam",
);

const upstreamInputBarSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/chat/InputBar.tsx"),
  "utf8",
);
assert.match(
  upstreamInputBarSource,
  /import \{ hasTokenicodeAgentSubmitHandler, stopViaTokenicodeAgentAdapter, submitViaTokenicodeAgentAdapter \} from '\.\.\/\.\.\/\.\.\/bridge\/TokenicodeAgentSubmitBridge'/,
  "Upstream TOKENICODE InputBar must use a narrow bridge seam instead of starting the vendored Claude/Tauri backend for this page",
);
assert.match(
  upstreamInputBarSource,
  /if \(hasTokenicodeAgentSubmitHandler\(\) && isSessionBusy\(currentStatus\)\) \{[\s\S]*addPendingMessage\(tabId, text,[\s\S]*return;/,
  "Upstream TOKENICODE InputBar must queue follow-up text while the project Agent adapter is already running instead of sending directly and losing the local user bubble",
);
assert.match(
  upstreamInputBarSource,
  /if \(hasTokenicodeAgentSubmitHandler\(\)\) \{[\s\S]*setInputSync\(''\);[\s\S]*clearFiles\(\);[\s\S]*addMessage\(tabId, \{[\s\S]*role: 'user'[\s\S]*setSessionStatus\(tabId, 'running'\);[\s\S]*setActivityStatus\(tabId, \{ phase: 'thinking' \}\);[\s\S]*const handledByTapTapAgent = await submitViaTokenicodeAgentAdapter\(\{[\s\S]*tabId,[\s\S]*text,[\s\S]*rawInput,[\s\S]*files: savedFiles,[\s\S]*\}\)/,
  "Upstream TOKENICODE InputBar must clear the composer, render the user turn, and enter thinking state before awaiting the project Agent runtime",
);
assert.match(
  upstreamInputBarSource,
  /sealed-partial:\$\{optimisticMessageId\}:text[\s\S]*partialText: ''[\s\S]*partialThinking: ''/,
  "Upstream TOKENICODE InputBar must seal and clear any previous streaming partial before inserting the next user turn",
);
assert.match(
  upstreamInputBarSource,
  /useChatStore\.getState\(\)\.removeMessage\(tabId, optimisticMessageId\);[\s\S]*setInputSync\(rawInput\);[\s\S]*if \(savedFiles\.length > 0\) setFiles\(savedFiles\);/,
  "Upstream TOKENICODE InputBar must restore the optimistic user turn draft and attachments if the project Agent adapter declines the submit",
);
assert.match(
  upstreamInputBarSource,
  /\{isRunning \? \([\s\S]*data-testid="stop-button"[\s\S]*\) : \([\s\S]*data-testid="send-button"[\s\S]*\)\}/,
  "Upstream TOKENICODE InputBar must render Stop and Send as mutually exclusive run controls",
);
assert.doesNotMatch(
  upstreamInputBarSource,
  /\{isRunning && \([\s\S]*data-testid="stop-button"[\s\S]*\)\}\s*<button\s+data-testid="send-button"/,
  "Upstream TOKENICODE InputBar must not render Stop and Send together while a turn is running",
);
assert.match(
  upstreamInputBarSource,
  /const handledByTapTapAgent = await submitViaTokenicodeAgentAdapter\(\{[\s\S]*tabId,[\s\S]*text,[\s\S]*rawInput,[\s\S]*files: savedFiles,[\s\S]*\}\)/,
  "Upstream TOKENICODE InputBar must offer text/raw input/files to the project Agent adapter before falling back to the vendored backend path",
);
assert.match(
  upstreamInputBarSource,
  /if \(stopTabId && await stopViaTokenicodeAgentAdapter\(stopTabId\)\) return/,
  "Upstream TOKENICODE InputBar stop button must offer stop handling to the project Agent adapter before falling back to vendored teardown",
);
assert.match(
  upstreamInputBarSource,
  /<TiptapEditor[\s\S]*data-chat-input[\s\S]*onPaste=\{handlePaste\}/,
  "Upstream TOKENICODE InputBar must remain the active Tiptap editor/file paste UI",
);
assert.doesNotMatch(
  upstreamInputBarSource,
  /TokenicodeInputBar/,
  "Active input must not route through the old custom TokenicodeInputBar component",
);

const upstreamChatPanelSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/chat/ChatPanel.tsx"),
  "utf8",
);
assert.match(
  upstreamChatPanelSource,
  /const pendingUserMessageCount = pendingUserMessages\.length[\s\S]*Auto-scroll to bottom[\s\S]*pendingUserMessageCount/,
  "Upstream TOKENICODE ChatPanel auto-scroll must observe pending queued user messages so follow-up bubbles are visible immediately",
);
assert.match(
  upstreamChatPanelSource,
  /useEffect\(\(\) => \{[\s\S]*pendingUserMessageCount > 0[\s\S]*scrollRef\.current\.scrollTop = scrollRef\.current\.scrollHeight[\s\S]*\}, \[pendingUserMessageCount\]\)/,
  "Upstream TOKENICODE ChatPanel must scroll to the queued follow-up bubble when pendingUserMessages changes",
);


const upstreamSessionItemSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/conversations/SessionItem.tsx"),
  "utf8",
);
assert.match(
  upstreamSessionItemSource,
  /onContextMenu=\{\(e\) => \{[\s\S]*e\.preventDefault\(\);[\s\S]*e\.stopPropagation\(\);[\s\S]*onContextMenu\(e, session\);[\s\S]*\}\}/,
  "TOKENICODE session item right-click must suppress the desktop fallback context menu before opening the session menu",
);

const upstreamSessionGroupSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/conversations/SessionGroup.tsx"),
  "utf8",
);
assert.match(
  upstreamSessionGroupSource,
  /onContextMenu=\{\(e\) => \{[\s\S]*e\.preventDefault\(\);[\s\S]*e\.stopPropagation\(\);[\s\S]*onProjectContextMenu\(e, projectKey\);[\s\S]*\}\}/,
  "TOKENICODE project header right-click must suppress the desktop fallback context menu before opening the project menu",
);
assert.match(
  upstreamSessionGroupSource,
  /type="button"[\s\S]*onClick=\{\(e\) => \{[\s\S]*e\.preventDefault\(\);[\s\S]*e\.stopPropagation\(\);[\s\S]*if \(e\.button !== 0\) return;[\s\S]*onNewSession\(projectKey\);/,
  "TOKENICODE project header new-session button must only create a draft from an explicit left-click",
);

const upstreamTaskGroupSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/conversations/TaskGroup.tsx"),
  "utf8",
);
assert.match(
  upstreamTaskGroupSource,
  /onContextMenu=\{\(e\) => \{[\s\S]*e\.preventDefault\(\);[\s\S]*e\.stopPropagation\(\);[\s\S]*onGroupContextMenu\(e, group\.id\);[\s\S]*\}\}/,
  "TOKENICODE task-group right-click must suppress the desktop fallback context menu before opening the group menu",
);
assert.match(
  upstreamTaskGroupSource,
  /type="button"[\s\S]*onClick=\{\(e\) => \{[\s\S]*e\.preventDefault\(\);[\s\S]*e\.stopPropagation\(\);[\s\S]*if \(e\.button !== 0\) return;[\s\S]*onNewSessionInGroup\(group\.id\);/,
  "TOKENICODE task-group new-session button must only create a draft from an explicit left-click",
);

const upstreamSessionContextMenuSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/conversations/SessionContextMenu.tsx"),
  "utf8",
);
assert.match(
  upstreamSessionContextMenuSource,
  /function suppressTokenicodeContextMenuEvent\([\s\S]*event\.preventDefault\(\);[\s\S]*event\.stopPropagation\(\);[\s\S]*function runTokenicodeMenuAction\([\s\S]*if \(event\.button !== 0\) return;[\s\S]*action\(\);/,
  "TOKENICODE context-menu portal must suppress nested right-clicks and ignore non-left-button menu actions",
);
assert.match(
  upstreamSessionContextMenuSource,
  /data-local-context-menu[\s\S]*data-no-app-context-menu[\s\S]*role="menu"[\s\S]*onPointerDown=\{stopTokenicodeMenuPointerEvent\}[\s\S]*onContextMenu=\{suppressTokenicodeContextMenuEvent\}/,
  "TOKENICODE context-menu portal roots must be marked as local/no-app context menu zones",
);
assert.match(
  upstreamSessionContextMenuSource,
  /<button type="button" onClick=\{\(event\) => runTokenicodeMenuAction\(event, \(\) => \{ onClose\(\); onNewSession\(project\); \}\)\} className=\{itemCls\}>/,
  "TOKENICODE project context menu must only call onNewSession through guarded left-click menu action",
);

const upstreamPermissionCardSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/chat/PermissionCard.tsx"),
  "utf8",
);
assert.match(
  upstreamPermissionCardSource,
  /import \{ respondPermissionViaTokenicodeAgentAdapter \} from '\.\.\/\.\.\/\.\.\/bridge\/TokenicodeAgentSubmitBridge'/,
  "Upstream TOKENICODE PermissionCard must use a narrow bridge seam before falling back to vendored Tauri permission responses",
);
assert.match(
  upstreamPermissionCardSource,
  /const handledByTapTapAgent = await respondPermissionViaTokenicodeAgentAdapter\(/,
  "Upstream TOKENICODE PermissionCard must offer permission responses to this project's Agent adapter",
);

const upstreamQuestionCardSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/chat/QuestionCard.tsx"),
  "utf8",
);
assert.match(
  upstreamQuestionCardSource,
  /import \{ respondPermissionViaTokenicodeAgentAdapter \} from '\.\.\/\.\.\/\.\.\/bridge\/TokenicodeAgentSubmitBridge'/,
  "Upstream TOKENICODE QuestionCard must use the project Agent control-response bridge before falling back to the vendored Tauri bridge",
);
assert.match(
  upstreamQuestionCardSource,
  /const handledByTapTapAgent = await respondPermissionViaTokenicodeAgentAdapter\(\{[\s\S]*answers/,
  "Upstream TOKENICODE QuestionCard must route AskUserQuestion answers through this project's AgentRuntimeSessionManager control-response path",
);

const upstreamPlanReviewCardSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/chat/PlanReviewCard.tsx"),
  "utf8",
);
assert.match(
  upstreamPlanReviewCardSource,
  /import \{ respondPermissionViaTokenicodeAgentAdapter \} from '\.\.\/\.\.\/\.\.\/bridge\/TokenicodeAgentSubmitBridge'/,
  "Upstream TOKENICODE PlanReviewCard must use the project Agent control-response bridge before falling back to the vendored Tauri bridge",
);
assert.match(
  upstreamPlanReviewCardSource,
  /const handledByTapTapAgent = await respondPermissionViaTokenicodeAgentAdapter\(\{[\s\S]*requestId: permData\.requestId[\s\S]*allow: true/,
  "Upstream TOKENICODE PlanReviewCard must route ExitPlanMode approval through this project's AgentRuntimeSessionManager control-response path",
);

const upstreamSecondaryPanelSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/upstream/components/layout/SecondaryPanel.tsx"),
  "utf8",
);
assert.match(
  upstreamSecondaryPanelSource,
  /import \{ getTokenicodeSecondaryPanelExtension \} from '\.\.\/\.\.\/\.\.\/bridge\/TokenicodeSecondaryPanelBridge'/,
  "Upstream TOKENICODE SecondaryPanel must use a narrow extension bridge seam for project-specific secondary content",
);
assert.match(
  upstreamSecondaryPanelSource,
  /const extension = getTokenicodeSecondaryPanelExtension\(\)/,
  "Upstream TOKENICODE SecondaryPanel must resolve project-specific extensions through the bridge",
);
assert.match(
  upstreamSecondaryPanelSource,
  /\{extension && activeTab === extension\.tab\.id && extension\.content\}/,
  "Upstream TOKENICODE SecondaryPanel must render project-specific extension content through the bridge",
);

assert.match(
  upstreamSecondaryPanelSource,
  /const visibleTabs = extension \? \[extension\.tab, \.\.\.tabs\] : tabs/,
  "Upstream TOKENICODE SecondaryPanel must place the game preview extension tab before built-in files/skills tabs",
);
assert.match(
  upstreamSecondaryPanelSource,
  /const activeExtensionActions = extension && activeTab === extension\.tab\.id \? extension\.actions : null[\s\S]*\{activeExtensionActions\}/,
  "Upstream TOKENICODE SecondaryPanel must render extension actions in the single top tab bar instead of forcing a second preview header",
);

const gamePreviewSlotSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/bridge/TokenicodeGamePreviewSlot.tsx"),
  "utf8",
);
assert.match(
  gamePreviewSlotSource,
  /PreviewSecondaryPanel/,
  "Game preview slot must keep using the preserved PreviewSecondaryPanel implementation",
);
assert.match(
  gamePreviewSlotSource,
  /registerTokenicodeSecondaryPanelExtension/,
  "Game preview slot must register as TOKENICODE SecondaryPanel extension content instead of a standalone old right panel",
);

assert.match(
  gamePreviewSlotSource,
  /reloadSignal=\{reloadSignal\}[\s\S]*hideSignal=\{hideSignal\}/,
  "Game preview slot must pass reload/hide signals into PreviewSecondaryPanel",
);
assert.match(
  gamePreviewSlotSource,
  /const actions = useMemo\(\(\) => \([\s\S]*<RefreshCw className=/,
  "Game preview slot must expose a reload control through the SecondaryPanel extension action slot",
);
assert.match(
  gamePreviewSlotSource,
  /const actions = useMemo\(\(\) => \([\s\S]*<EyeOff className=/,
  "Game preview slot must expose a hide control through the SecondaryPanel extension action slot",
);
assert.match(
  gamePreviewSlotSource,
  /content,[\s\S]*actions,/,
  "Game preview slot must register preview controls through the SecondaryPanel extension action slot",
);

const previewSecondaryPanelSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/tokenicode/bridge/PreviewSecondaryPanel.tsx"),
  "utf8",
);
assert.match(
  previewSecondaryPanelSource,
  /remoteMakerPreview/,
  "PreviewSecondaryPanel must preserve the remoteMakerPreview integration path",
);

assert.doesNotMatch(
  previewSecondaryPanelSource,
  /onClose|XIcon|<Gamepad2/,
  "PreviewSecondaryPanel must not render a second game-preview header inside the TOKENICODE SecondaryPanel content area",
);
assert.match(
  previewSecondaryPanelSource,
  /className="agent-preview-background relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden"/,
  "PreviewSecondaryPanel must keep the game preview frame full-height inside the TOKENICODE secondary content area",
);

const remoteMakerPreviewSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/features/agent/remoteMakerPreview.ts"),
  "utf8",
);
assert.match(
  remoteMakerPreviewSource,
  /__TAURI_INTERNALS__/,
  "remoteMakerPreview must retain the Tauri/WebView availability gate",
);

const topBarSource = fs.readFileSync(
  path.join(process.cwd(), "apps/desktop/src/components/layout/TopBar.tsx"),
  "utf8",
);
assert.ok(
  (topBarSource.match(/data-tauri-drag-region="deep"/g) ?? []).length >= 2,
  "TopBar must mark both Agent and non-Agent desktop headers as native Tauri drag regions",
);
assert.ok(
  (topBarSource.match(/data-no-window-drag data-tauri-drag-region="false"/g) ?? []).length >= 6,
  "TopBar interactive islands must explicitly block native Tauri drag-region bubbling",
);
assert.match(
  topBarSource,
  /<DesktopWindowControls \/>/,
  "TopBar must keep desktop window controls mounted in the Agent header",
);
assert.match(
  topBarSource,
  /title="最小化"[\s\S]*runWindowAction\("minimize"\)/,
  "TopBar must keep the desktop minimize control wired to Tauri window actions",
);
assert.match(
  topBarSource,
  /title=\{maximized \? "向下还原" : "最大化"\}[\s\S]*runWindowAction\("maximize"\)/,
  "TopBar must keep the desktop maximize/restore control wired to Tauri window actions",
);
assert.match(
  topBarSource,
  /title="关闭"[\s\S]*runWindowAction\("close"\)/,
  "TopBar must keep the desktop close control wired to Tauri window actions",
);
assert.doesNotMatch(
  topBarSource,
  /onDoubleClick=\{handleTitlebarDoubleClick\}/,
  "TopBar must rely on the native Tauri drag-region double-click behavior instead of a duplicate React double-click handler",
);

console.log("Agent chat message adapter verification passed.");
