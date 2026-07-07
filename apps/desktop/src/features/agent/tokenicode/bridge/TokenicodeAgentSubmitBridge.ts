import type { FileAttachment } from "../upstream/hooks/useFileAttachments";

export type TokenicodeAgentSubmitPayload = {
  tabId: string;
  text: string;
  rawInput: string;
  files: FileAttachment[];
};

export type TokenicodeAgentPermissionPayload = {
  tabId: string;
  messageId: string;
  requestId: string;
  toolName: string;
  allow: boolean;
  input?: Record<string, unknown>;
  toolUseId?: string;
};

export type TokenicodeAgentControlPayload = TokenicodeAgentPermissionPayload;

type TokenicodeAgentSubmitHandler = (payload: TokenicodeAgentSubmitPayload) => Promise<boolean> | boolean;
type TokenicodeAgentStopHandler = (tabId: string) => Promise<boolean> | boolean;
type TokenicodeAgentPermissionHandler = (payload: TokenicodeAgentPermissionPayload) => Promise<boolean> | boolean;
type TokenicodeAgentDeleteHandler = (sessionId: string) => Promise<boolean> | boolean;

let activeSubmitHandler: TokenicodeAgentSubmitHandler | null = null;
let activeStopHandler: TokenicodeAgentStopHandler | null = null;
let activePermissionHandler: TokenicodeAgentPermissionHandler | null = null;
let activeDeleteHandler: TokenicodeAgentDeleteHandler | null = null;

export function hasTokenicodeAgentSubmitHandler() {
  return Boolean(activeSubmitHandler);
}

export function registerTokenicodeAgentSubmitHandler(handler: TokenicodeAgentSubmitHandler | null) {
  activeSubmitHandler = handler;
  return () => {
    if (activeSubmitHandler === handler) activeSubmitHandler = null;
  };
}

export function registerTokenicodeAgentStopHandler(handler: TokenicodeAgentStopHandler | null) {
  activeStopHandler = handler;
  return () => {
    if (activeStopHandler === handler) activeStopHandler = null;
  };
}

export function registerTokenicodeAgentPermissionHandler(handler: TokenicodeAgentPermissionHandler | null) {
  activePermissionHandler = handler;
  return () => {
    if (activePermissionHandler === handler) activePermissionHandler = null;
  };
}

export function registerTokenicodeAgentDeleteHandler(handler: TokenicodeAgentDeleteHandler | null) {
  activeDeleteHandler = handler;
  return () => {
    if (activeDeleteHandler === handler) activeDeleteHandler = null;
  };
}

export async function submitViaTokenicodeAgentAdapter(payload: TokenicodeAgentSubmitPayload) {
  if (!activeSubmitHandler) return false;
  return activeSubmitHandler(payload);
}

export async function submitPendingTextViaTokenicodeAgentAdapter(tabId: string, text: string) {
  if (!activeSubmitHandler) return false;
  return activeSubmitHandler({
    tabId,
    text,
    rawInput: text,
    files: [],
  });
}

export async function stopViaTokenicodeAgentAdapter(tabId: string) {
  if (!activeStopHandler) return false;
  return activeStopHandler(tabId);
}

export async function respondPermissionViaTokenicodeAgentAdapter(payload: TokenicodeAgentPermissionPayload) {
  if (!activePermissionHandler) return false;
  return activePermissionHandler(payload);
}

export async function deleteViaTokenicodeAgentAdapter(sessionId: string) {
  if (!activeDeleteHandler) return false;
  return activeDeleteHandler(sessionId);
}

