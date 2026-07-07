export type AgentComposerSendBehavior = "enter" | "modifierEnter";

export type AgentComposerSendKeyEvent = {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  keyCode?: number;
  isComposing?: boolean;
  nativeEvent?: {
    isComposing?: boolean;
  };
};

export function shouldSubmitAgentComposerInput(
  event: AgentComposerSendKeyEvent,
  behavior: AgentComposerSendBehavior = "enter",
  composing = false,
) {
  if (composing || event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229) {
    return false;
  }
  if (event.key !== "Enter" || event.shiftKey) return false;
  if (behavior === "modifierEnter") return event.ctrlKey || event.metaKey;
  return !event.ctrlKey && !event.metaKey;
}
