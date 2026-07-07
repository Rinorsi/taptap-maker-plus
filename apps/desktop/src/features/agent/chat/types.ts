import type { AgentMessageAttachmentRecord } from "../api";
import type { AgentContextSnapshot, AgentMessageReferenceInput } from "../contracts";

export type AgentTimelineEvent = Record<string, unknown> & {
  type?: string;
  status?: string;
};

export type AgentChatAttachment = {
  type: "file" | "image";
  name: string;
  url?: string;
  mimeType?: string;
  sizeBytes?: number;
  textPreview?: string;
};

export type AgentChatMessage =
  | {
      id: string;
      type: "user_text";
      content: string;
      timestamp: number;
      attachments?: AgentChatAttachment[];
      pending?: boolean;
    }
  | {
      id: string;
      type: "assistant_text";
      content: string;
      timestamp: number;
      model?: string;
      pending?: boolean;
      error?: boolean;
      timelineEvents?: AgentTimelineEvent[];
    }
  | {
      id: string;
      type: "thinking";
      content: string;
      timestamp: number;
      timelineEvents?: AgentTimelineEvent[];
    }
  | {
      id: string;
      type: "timeline";
      timestamp: number;
      timelineEvents: AgentTimelineEvent[];
    }
  | {
      id: string;
      type: "system";
      content: string;
      timestamp: number;
    };

export type AgentComposerAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  kind: AgentMessageAttachmentRecord["kind"];
};

export type AgentComposerReferenceKind = AgentMessageReferenceInput["kind"];

export type AgentComposerReference = AgentMessageReferenceInput;

function compactReferenceDetail(value: string | undefined, maxLength = 96) {
  const compacted = (value || "").replace(/\s+/g, " ").trim();
  if (compacted.length <= maxLength) return compacted;
  return `${compacted.slice(0, maxLength - 1)}…`;
}

export function buildAgentComposerReferences(context?: AgentContextSnapshot): AgentComposerReference[] {
  const references: AgentComposerReference[] = [];
  const seen = new Set<string>();
  const push = (reference: AgentComposerReference) => {
    if (seen.has(reference.id)) return;
    seen.add(reference.id);
    references.push(reference);
  };

  if (context?.project) {
    push({
      id: `project:${context.project.id}`,
      kind: "project",
      label: context.project.name,
      detail: compactReferenceDetail(context.project.rootPath),
      insertText: `@项目:${context.project.name}`,
      payload: {
        kind: "project",
        projectId: context.project.id,
        name: context.project.name,
        rootPath: context.project.rootPath,
      },
    });
  }
  for (const project of context?.projects ?? []) {
    push({
      id: `project:${project.id}`,
      kind: "project",
      label: project.name,
      detail: compactReferenceDetail(project.rootPath),
      insertText: `@项目:${project.name}`,
      payload: {
        kind: "project",
        projectId: project.id,
        name: project.name,
        rootPath: project.rootPath,
      },
    });
  }
  for (const knowledge of context?.knowledgeReferences ?? []) {
    push({
      id: knowledge.id,
      kind: "knowledge",
      label: knowledge.title,
      detail: compactReferenceDetail(`${knowledge.category} · ${knowledge.relativePath}`),
      insertText: `@知识库:${knowledge.title}`,
      payload: {
        kind: "knowledge",
        docId: knowledge.id,
        title: knowledge.title,
        relativePath: knowledge.relativePath,
        category: knowledge.category,
        summary: knowledge.summary,
        referenceOnly: true,
      },
    });
  }
  for (const tool of context?.tools ?? []) {
    push({
      id: `tool:${tool.name}`,
      kind: "tool",
      label: tool.name,
      detail: compactReferenceDetail(tool.description || tool.category),
      insertText: `@工具:${tool.name}`,
      payload: {
        kind: "tool",
        toolName: tool.name,
        category: tool.category,
        required: tool.required,
      },
    });
  }
  for (const asset of context?.assets ?? []) {
    push({
      id: `asset:${asset.id}`,
      kind: "asset",
      label: asset.fileName,
      detail: compactReferenceDetail(asset.relativePath),
      insertText: `@资源:${asset.relativePath}`,
      payload: {
        kind: "asset",
        assetId: asset.id,
        projectId: asset.projectId,
        relativePath: asset.relativePath,
        absolutePath: asset.absolutePath,
        assetType: asset.assetType,
      },
    });
  }
  for (const task of context?.tasks ?? []) {
    push({
      id: `task:${task.taskId}`,
      kind: "task",
      label: task.taskId,
      detail: compactReferenceDetail(`${task.status} · ${task.toolName}`),
      insertText: `@任务:${task.taskId}`,
      payload: {
        kind: "task",
        taskId: task.taskId,
        projectId: task.projectId,
        toolName: task.toolName,
        status: task.status,
      },
    });
  }
  const buildLogs = context?.buildLogs;
  if (buildLogs) {
    for (const log of buildLogs.buildLogs) {
      push({
        id: `build-log:${log.file.relativePath}`,
        kind: "build-log",
        label: log.file.name,
        detail: compactReferenceDetail(log.file.relativePath),
        insertText: `@日志:${log.file.relativePath}`,
        payload: {
          kind: "build-log",
          projectId: buildLogs.projectId,
          relativePath: log.file.relativePath,
          name: log.file.name,
        },
      });
    }
    const runtimeLog = buildLogs.runtime.runtimeLog;
    if (runtimeLog?.exists) {
      push({
        id: `runtime-log:${runtimeLog.relativePath}`,
        kind: "runtime-log",
        label: runtimeLog.name,
        detail: compactReferenceDetail(runtimeLog.relativePath),
        insertText: `@日志:${runtimeLog.relativePath}`,
        payload: {
          kind: "runtime-log",
          projectId: buildLogs.projectId,
          relativePath: runtimeLog.relativePath,
          name: runtimeLog.name,
        },
      });
    }
  }
  if (context?.page.preview) {
    const preview = context.page.preview;
    push({
      id: "preview:current",
      kind: "preview",
      label: "当前游戏预览",
      detail: preview.active ? (preview.hidden ? "已隐藏" : "运行中") : "未启动",
      insertText: "@预览:当前游戏画面",
      payload: {
        kind: "preview",
        projectId: preview.projectId,
        active: preview.active,
        hidden: preview.hidden,
        muted: preview.muted,
      },
    });
  }
  return references;
}

export type AgentComposerReferenceTrigger = {
  atPos: number;
  filter: string;
};

export function findAgentComposerReferenceTrigger(
  value: string,
  cursorPos: number,
): AgentComposerReferenceTrigger | null {
  const textBeforeCursor = value.slice(0, cursorPos);
  for (let index = textBeforeCursor.length - 1; index >= 0; index -= 1) {
    const char = textBeforeCursor[index]!;
    if (char === "@") {
      if (index > 0 && !/\s/.test(textBeforeCursor[index - 1]!)) return null;
      const filter = textBeforeCursor.slice(index + 1);
      if (filter.includes("\n") || /\s/.test(filter)) return null;
      return { atPos: index, filter };
    }
    if (/\s/.test(char)) return null;
  }
  return null;
}

export function replaceAgentComposerReferenceToken(
  value: string,
  cursorPos: number,
  insertText: string,
) {
  const trigger = findAgentComposerReferenceTrigger(value, cursorPos);
  const token = `${insertText} `;
  if (!trigger) {
    const prefix = value && !/\s$/.test(value) ? `${value} ` : value;
    const nextValue = `${prefix}${token}`;
    return { value: nextValue, cursorPos: nextValue.length };
  }

  const before = value.slice(0, trigger.atPos);
  const after = value.slice(cursorPos);
  const nextValue = `${before}${token}${after}`;
  return { value: nextValue, cursorPos: before.length + token.length };
}

export function filterAgentComposerReferences(
  references: ReadonlyArray<AgentComposerReference>,
  filter: string,
) {
  const normalizedFilter = filter.trim().toLowerCase();
  if (!normalizedFilter) return [...references];
  return references.filter((reference) => {
    const haystack = `${reference.label} ${reference.detail} ${reference.insertText}`.toLowerCase();
    return haystack.includes(normalizedFilter);
  });
}

