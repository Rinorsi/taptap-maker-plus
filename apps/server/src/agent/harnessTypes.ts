import type { AgentContextSnapshot, AgentMessageAttachmentRecord } from "../types.js";

export type AgentTimelineEvent =
  | {
      type: "reasoning";
      id?: string;
      status: "queued" | "running" | "success" | "failed" | "paused";
      title: string;
      summary?: string;
      expandedText?: string;
    }
  | {
      type: "file";
      id?: string;
      status: "queued" | "running" | "success" | "failed" | "paused";
      action: "read" | "search" | "edit" | "create" | "delete" | "rename";
      path: string;
      detail?: string;
    }
  | {
      type: "tool";
      id?: string;
      status: "queued" | "running" | "success" | "failed" | "paused";
      toolName: string;
      serverName?: string;
      inputSummary?: string;
      outputSummary?: string;
      raw?: string;
    }
  | {
      type: "fileChange";
      id?: string;
      status: "queued" | "running" | "success" | "failed" | "paused";
      title?: string;
      files: Array<{ path: string; status: "added" | "modified" | "deleted" | "renamed"; stat?: string }>;
      diff?: string;
    }
  | {
      type: "approval";
      id?: string;
      status: "queued" | "running" | "success" | "failed" | "paused";
      title: string;
      detail?: string;
    }
  | {
      type: "error";
      id?: string;
      status: "failed";
      summary: string;
      detail?: string;
    }
  | {
      type: "validation";
      id?: string;
      status: "queued" | "running" | "success" | "failed" | "paused";
      title: string;
      summary?: string;
      detail?: string;
    }
  | {
      type: "final_report";
      id?: string;
      status: "success" | "failed" | "paused";
      title: string;
      summary: string;
      detail?: string;
    };

export type AgentEvidenceItem = {
  source: "context" | "file" | "attachment" | "tool_schema" | "tool_call" | "build" | "logs" | "preview" | "action_preview";
  time: string;
  projectId?: string;
  actionId?: string;
  kind: string;
  summary: string;
  rawRef?: string;
  verified: boolean;
};

export type AgentEvidenceBundle = {
  generatedAt: string;
  projectId?: string;
  items: AgentEvidenceItem[];
  unverified: string[];
};

export type AgentHarnessAction =
  | { actionKind: "file_list"; args: { directory?: string; maxEntries?: number } }
  | { actionKind: "file_read"; args: { path: string; maxBytes?: number } }
  | { actionKind: "file_search"; args: { query: string; directory?: string; maxResults?: number } }
  | { actionKind: "file_create"; args: { path: string; content: string } }
  | { actionKind: "file_write"; args: { path: string; content: string } }
  | { actionKind: "file_edit"; args: { path: string; oldText: string; newText: string; replaceAll?: boolean } }
  | { actionKind: "maker_tool_call"; args: { toolName: string; arguments?: Record<string, unknown> } }
  | { actionKind: "maker_build"; args: { arguments?: Record<string, unknown> } };

export type AgentHarnessTurnResult = {
  timelineEvents: AgentTimelineEvent[];
  evidenceBundle: AgentEvidenceBundle;
  actionRequests: AgentHarnessAction[];
};

export function createInitialHarnessTurn(input: {
  sessionId: string;
  context: AgentContextSnapshot;
  attachments: AgentMessageAttachmentRecord[];
}): AgentHarnessTurnResult {
  const now = new Date().toISOString();
  const events: AgentTimelineEvent[] = [
    {
      type: "reasoning",
      id: "rule-gate",
      status: "success",
      title: "Rule Gate",
      summary: "禁止猜路径、字段和工具 schema；副作用动作必须先生成预览。"
    },
    {
      type: "reasoning",
      id: "context-loading",
      status: "success",
      title: "读取项目上下文",
      summary: input.context.project ? input.context.project.name : "未绑定项目"
    }
  ];

  if (input.context.page.selection) {
    events.push({
      type: "reasoning",
      id: "page-selection",
      status: "success",
      title: "读取当前选择",
      summary: `${input.context.page.selection.type}`
    });
  }
  if (input.context.page.preview) {
    events.push({
      type: "reasoning",
      id: "preview-state",
      status: "success",
      title: "读取预览状态",
      summary: input.context.page.preview.active
        ? `预览运行中${input.context.page.preview.muted ? "，已静音" : ""}`
        : input.context.page.preview.hidden
          ? "预览已隐藏"
          : "预览未运行"
    });
  }

  for (const attachment of input.attachments) {
    events.push({
      type: attachment.kind === "image" ? "tool" : "file",
      id: `attachment:${attachment.id}`,
      status: "success",
      ...(attachment.kind === "image"
        ? {
            toolName: "image_context",
            serverName: "agent",
            inputSummary: `${attachment.fileName} · ${attachment.mimeType} · ${attachment.sizeBytes} bytes`,
            outputSummary: attachment.url
          }
        : {
            action: "read" as const,
            path: attachment.fileName,
            detail: attachment.textPreview ? "文本预览已进入上下文" : `${attachment.mimeType} · ${attachment.sizeBytes} bytes`
          })
    } as AgentTimelineEvent);
  }

  return {
    timelineEvents: events,
    evidenceBundle: {
      generatedAt: now,
      projectId: input.context.project?.id,
      items: [
        {
          source: "context",
          time: now,
          projectId: input.context.project?.id,
          kind: "context_snapshot",
          summary: `contextSnapshot generatedAt=${input.context.generatedAt}`,
          rawRef: input.sessionId,
          verified: true
        },
        ...(input.context.page.preview ? [{
          source: "preview" as const,
          time: now,
          projectId: input.context.page.preview.projectId ?? input.context.project?.id,
          kind: "preview_state",
          summary: `active=${input.context.page.preview.active}; hidden=${input.context.page.preview.hidden}; muted=${input.context.page.preview.muted}`,
          rawRef: input.context.page.preview.projectId,
          verified: input.context.page.preview.active
        }] : []),
        ...input.attachments.map((attachment) => ({
          source: "attachment" as const,
          time: now,
          projectId: input.context.project?.id,
          kind: attachment.kind,
          summary: `${attachment.fileName} · ${attachment.mimeType} · ${attachment.sizeBytes} bytes`,
          rawRef: attachment.url,
          verified: true
        }))
      ],
      unverified: ["预览交互未验证"]
    },
    actionRequests: []
  };
}
