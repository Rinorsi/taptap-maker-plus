# Refactoring Strategy: Unify Agent Chat UI Components (Milestone M2)

## 1. Observation

During our investigation of `G:\TapTap_Maker\MCP\apps\desktop\src\features\agent\`, we observed the following:

### Existing Component Definitions

1. **UserBubble**
   * Defined locally in `apps/desktop/src/features/agent/components/AgentDebugConversationGallery.tsx` (lines 543-553):
     ```tsx
     function UserBubble({ children }: { children: ReactNode }) {
       return (
         <div className="flex flex-col items-end group">
           <div className="w-fit max-w-[800px] whitespace-pre-wrap break-words rounded-[18px] rounded-tr-sm border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-[15px] leading-relaxed text-[#1f2328] text-left shadow-sm dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22)]">{children}</div>
           <div className="mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100 justify-end">
             <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><Copy className="h-3 w-3" />复制</button>
             <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><Wrench className="h-3 w-3" />编辑</button>
           </div>
         </div>
       );
     }
     ```
   * An inline equivalent (representing the user message bubble wrapper) exists in `apps/desktop/src/features/agent/assistant-ui/Thread.tsx` (lines 746-750):
     ```tsx
     <div className="peer relative inline-block max-w-full whitespace-pre-wrap break-words rounded-[18px] rounded-tr-sm border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-left text-[15px] leading-relaxed text-[#1f2328] shadow-sm empty:hidden dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22)]">
       <div className="max-w-full whitespace-pre-wrap break-words">
         {visibleContent}
       </div>
     </div>
     ```

2. **AssistantMessage**
   * Defined locally in `apps/desktop/src/features/agent/components/AgentDebugConversationGallery.tsx` (lines 555-567):
     ```tsx
     function AssistantMessage({ children }: { children: ReactNode }) {
       return (
         <div className="w-full max-w-[760px] group flex flex-col items-start pt-1">
           <div className="text-[15px] leading-relaxed text-[#1f2328] dark:text-[#e4e7ee] w-full">{children}</div>
           <div className="mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100 justify-start">
             <div className="flex items-center gap-1.5 text-[#656d76] dark:text-[#8a94a6] mr-1">
               <span>gpt-5.4</span><span className="text-black/20 dark:text-white/20">|</span><span>思考: high</span>
             </div>
             <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><Copy className="h-3 w-3" />复制</button>
             <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"><RefreshCcw className="h-3 w-3" />重试</button>
           </div>
         </div>
       );
     }
     ```
   * An inline equivalent (representing the assistant message body wrapper) exists in `apps/desktop/src/features/agent/assistant-ui/Thread.tsx` (lines 704-707):
     ```tsx
     <div className="min-w-0 max-w-[760px] break-words text-[15px] leading-relaxed text-[#1f2328] dark:text-[#e4e7ee]">
       <RawMarkdownText>{visibleContent}</RawMarkdownText>
       {isTyping ? <span className="ml-1 inline-block h-4 w-1 animate-pulse rounded-sm bg-[#00a99a] align-[-2px] dark:bg-[#00c5b5]" /> : null}
     </div>
     ```
   * A static fallback primitive component named `AssistantMessage` also exists in `apps/desktop/src/features/agent/assistant-ui/Thread.tsx` (lines 1534-1560) for static rendering.

3. **PendingAssistantMessage**
   * Defined locally in `apps/desktop/src/features/agent/components/AgentDebugConversationGallery.tsx` (lines 570-585):
     ```tsx
     function PendingAssistantMessage() {
       return (
         <div className="flex w-full flex-col gap-1.5 py-1">
           <div className="flex items-center gap-2 text-[12px] text-[#656d76] dark:text-[#8a94a6]">
             <span className="flex items-center gap-1.5 rounded-full bg-black/5 px-2 py-0.5 font-medium dark:bg-white/10">
               <Settings className="h-3 w-3" /> gpt-5.5
             </span>
             <span>•</span>
             <span className="flex items-center gap-1.5">
               <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />
               嗒啦啦正在飞速运转小脑瓜...
             </span>
           </div>
         </div>
       );
     }
     ```
   * An inline equivalent exists in `apps/desktop/src/features/agent/assistant-ui/Thread.tsx` (lines 582-592):
     ```tsx
     <div className="flex w-full flex-col gap-1.5 py-1">
       <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#656d76] dark:text-[#8a94a6]">
         <span className="flex items-center gap-1.5 rounded-full bg-black/5 px-2 py-0.5 font-medium dark:bg-white/10">
           <SettingsIcon className="h-3 w-3" /> {formatRuntimeModel(message.metadata)}
         </span>
         <span className="text-black/25 dark:text-white/25">•</span>
         <span className="flex items-center gap-1.5">
           <Loader2Icon className="h-3.5 w-3.5 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />
           {stage}
         </span>
       </div>
     ```

4. **RuntimeErrorCard**
   * Not yet defined as a standalone component, but two nearly identical cards exist for representing Agent/Tool execution failures:
     * In `apps/desktop/src/features/agent/components/AgentDebugConversationGallery.tsx` as `ErrorBlock` (lines 968-998):
       ```tsx
       function ErrorBlock({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
         return (
           <div className="w-full max-w-[760px] overflow-hidden rounded-xl border border-rose-200 bg-[#fff5f5] dark:border-rose-900/50 dark:bg-[#2c1518] my-2">
             ...
           </div>
         );
       }
       ```
     * In `apps/desktop/src/features/agent/assistant-ui/Thread.tsx` as the inner card wrapper in `VirtualRuntimeErrorMessage` (lines 629-655):
       ```tsx
       <div className="my-2 w-full max-w-[760px] overflow-hidden rounded-xl border border-rose-200 bg-[#fff5f5] dark:border-rose-900/50 dark:bg-[#2c1518]">
         ...
       </div>
       ```

---

## 2. Logic Chain

1. The components `UserBubble`, `AssistantMessage`, `PendingAssistantMessage`, and the layout/styling of runtime error cards are shared in visual intent but duplicated across `Thread.tsx` and `AgentDebugConversationGallery.tsx`.
2. Extracting these into a single shared file `apps/desktop/src/features/agent/components/AgentChatUiComponents.tsx` satisfies the M2 milestone requirement to eliminate duplication and unify the base UI components.
3. The new components must support parameterization (such as custom actions, model names, controlled/uncontrolled expanded states, and optional CSS class names via `cn`) so that they seamlessly drop into both virtualized main chat (`Thread.tsx`) and mock gallery environments (`AgentDebugConversationGallery.tsx`).

---

## 3. Caveats

* *Name Collisions*: `Thread.tsx` currently defines local components named `UserMessage` and `AssistantMessage` for non-virtualized static messages. Renaming these static wrappers in `Thread.tsx` to `PrimitiveUserMessage` and `PrimitiveAssistantMessage` will prevent namespace collisions when importing the new shared `AssistantMessage` and `UserBubble` components.
* *Utility Helpers*: We assume standard Tailwind CSS styles and React context remain intact. The relative import path for the `cn` utility is `../../../lib/utils`.

---

## 4. Conclusion

We propose the following refactoring strategy:

### Step 1: Create `apps/desktop/src/features/agent/components/AgentChatUiComponents.tsx`

The proposed contents of the new file are as follows:

```tsx
import type { FC, ReactNode } from "react";
import { AlertTriangle, Copy, Loader2, Pencil, RefreshCcw, Settings, Wrench, X } from "lucide-react";
import { useState } from "react";
import { cn } from "../../../lib/utils";

// 1. UserBubble
export interface UserBubbleProps {
  children: ReactNode;
  className?: string;
  showActions?: boolean;
  onCopy?: () => void;
  onEdit?: () => void;
  copied?: boolean;
}

export const UserBubble: FC<UserBubbleProps> = ({
  children,
  className,
  showActions = false,
  onCopy,
  onEdit,
  copied = false,
}) => {
  return (
    <div className="flex flex-col items-end group w-full">
      <div className={cn(
        "w-fit max-w-[800px] whitespace-pre-wrap break-words rounded-[18px] rounded-tr-sm border border-black/10 bg-[#eef1f5] px-4 py-2.5 text-[15px] leading-relaxed text-[#1f2328] text-left shadow-sm dark:border-white/10 dark:bg-[#2b2d33] dark:text-[#f4f6fb] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22)]",
        className
      )}>
        {children}
      </div>
      {showActions && (
        <div className="mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100 justify-end">
          {onCopy && (
            <button
              type="button"
              className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
              onClick={onCopy}
            >
              <Copy className="h-3 w-3" />
              {copied ? "已复制" : "复制"}
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
              onClick={onEdit}
            >
              <Wrench className="h-3 w-3" />
              编辑
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// 2. AssistantMessage
export interface AssistantMessageProps {
  children: ReactNode;
  className?: string;
  showActions?: boolean;
  modelId?: string;
  reasoningEffort?: string;
  tokens?: { prompt: number; completion?: number } | null;
  onCopy?: () => void;
  onRetry?: () => void;
  copied?: boolean;
}

export const AssistantMessage: FC<AssistantMessageProps> = ({
  children,
  className,
  showActions = false,
  modelId,
  reasoningEffort,
  tokens,
  onCopy,
  onRetry,
  copied = false,
}) => {
  return (
    <div className={cn("w-full max-w-[760px] group flex flex-col items-start pt-1", className)}>
      <div className="text-[15px] leading-relaxed text-[#1f2328] dark:text-[#e4e7ee] w-full break-words">
        {children}
      </div>
      {showActions && (
        <div className="mt-2 flex min-h-7 items-center gap-2 text-[11px] text-agent-subtle opacity-0 transition group-hover:opacity-100 justify-start">
          {(modelId || reasoningEffort || tokens) && (
            <div className="flex items-center gap-1.5 text-[#656d76] dark:text-[#8a94a6] mr-1">
              {modelId && <span>{modelId}</span>}
              {modelId && (reasoningEffort || tokens) && <span className="text-black/20 dark:text-white/20">|</span>}
              {reasoningEffort && <span>思考: {reasoningEffort}</span>}
              {reasoningEffort && tokens && <span className="text-black/20 dark:text-white/20">|</span>}
              {tokens && <span>Tokens: {tokens.prompt}{tokens.completion !== undefined ? `+${tokens.completion}` : ''}</span>}
            </div>
          )}
          {onCopy && (
            <button
              type="button"
              className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
              onClick={onCopy}
            >
              <Copy className="h-3 w-3" />
              {copied ? "已复制" : "复制"}
            </button>
          )}
          {onRetry && (
            <button
              type="button"
              className="flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-black/5 hover:text-agent-text dark:hover:bg-white/5"
              onClick={onRetry}
            >
              <RefreshCcw className="h-3 w-3" />
              重试
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// 3. PendingAssistantMessage
export interface PendingAssistantMessageProps {
  model?: string;
  stage?: string;
}

export const PendingAssistantMessage: FC<PendingAssistantMessageProps> = ({
  model = "gpt-5.5",
  stage = "嗒啦啦正在飞速运转小脑瓜...",
}) => {
  return (
    <div className="flex w-full flex-col gap-1.5 py-1">
      <div className="flex items-center gap-2 text-[12px] text-[#656d76] dark:text-[#8a94a6]">
        <span className="flex items-center gap-1.5 rounded-full bg-black/5 px-2 py-0.5 font-medium dark:bg-white/10">
          <Settings className="h-3 w-3" /> {model}
        </span>
        <span>•</span>
        <span className="flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00a99a] dark:text-[#00c5b5]" />
          {stage}
        </span>
      </div>
    </div>
  );
};

// 4. RuntimeErrorCard
export interface RuntimeErrorCardProps {
  summary: string;
  detail?: string;
  stage?: string;
  iconType?: "x" | "warning";
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onRetry?: () => void;
}

export const RuntimeErrorCard: FC<RuntimeErrorCardProps> = ({
  summary,
  detail,
  stage = "Agent runtime 阶段",
  iconType = "x",
  expanded: controlledExpanded,
  onToggleExpanded,
  onRetry,
}) => {
  const [localExpanded, setLocalExpanded] = useState(false);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : localExpanded;
  const handleToggle = onToggleExpanded !== undefined ? onToggleExpanded : () => setLocalExpanded(prev => !prev);

  const Icon = iconType === "warning" ? AlertTriangle : X;

  return (
    <div className="my-2 w-full max-w-[760px] overflow-hidden rounded-xl border border-rose-200 bg-[#fff5f5] dark:border-rose-900/50 dark:bg-[#2c1518]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center text-rose-600 dark:text-rose-400">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="break-words text-[13px] font-semibold text-rose-900 dark:text-rose-200">
              {summary}
            </div>
            {stage && (
              <div className="mt-0.5 text-[12px] text-rose-600/80 dark:text-rose-400/80">
                发生于 {stage}
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
          {detail && (
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-[12px] font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
              onClick={handleToggle}
            >
              {isExpanded ? "收起日志" : "查看日志"}
            </button>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-[12px] font-medium text-rose-700 shadow-sm border border-rose-200 hover:bg-rose-50 dark:bg-[#3b1c21] dark:border-rose-800 dark:text-rose-300 dark:hover:bg-[#4a2329] transition-colors"
            >
              <RefreshCcw className="h-3.5 w-3.5" />
              重试
            </button>
          )}
        </div>
      </div>
      {detail && isExpanded && (
        <div className="border-t border-rose-200 bg-[#fdf5f5] p-4 dark:border-rose-900/50 dark:bg-black/40">
          <pre className="max-h-[200px] overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-rose-800 custom-scrollbar dark:text-rose-300">
            {detail}
          </pre>
        </div>
      )}
    </div>
  );
};
```

### Step 2: Integrate into `Thread.tsx`

1. Import the components:
   ```tsx
   import { UserBubble, AssistantMessage, PendingAssistantMessage, RuntimeErrorCard } from "../components/AgentChatUiComponents";
   ```
2. Update local fallback wrappers to avoid name clashes:
   * Rename `UserMessage` to `PrimitiveUserMessage`.
   * Rename `AssistantMessage` to `PrimitiveAssistantMessage`.
   * Update the render condition inside `ThreadMessage` (around line 891):
     ```tsx
     {isEditing ? <EditComposer /> : role === "user" ? <PrimitiveUserMessage /> : <PrimitiveAssistantMessage />}
     ```
3. Use components inside virtualized message renderers:
   * **In `VirtualUserMessage`**: Replace the bubble element (lines 746-750) with:
     ```tsx
     <UserBubble className="peer relative ml-auto w-fit max-w-[min(800px,82%)] shadow-sm empty:hidden">
       {visibleContent}
     </UserBubble>
     ```
   * **In `VirtualAssistantMessage`**: Replace the text element (lines 704-707) with:
     ```tsx
     <AssistantMessage>
       <RawMarkdownText>{visibleContent}</RawMarkdownText>
       {isTyping ? <span className="ml-1 inline-block h-4 w-1 animate-pulse rounded-sm bg-[#00a99a] align-[-2px] dark:bg-[#00c5b5]" /> : null}
     </AssistantMessage>
     ```
   * **In `VirtualRuntimePendingMessage`**: Replace lines 582-592 with:
     ```tsx
     <PendingAssistantMessage
       model={formatRuntimeModel(message.metadata)}
       stage={stage}
     />
     ```
   * **In `VirtualRuntimeErrorMessage`**: Replace the collapsible error `div` card (lines 629-655) with:
     ```tsx
     <RuntimeErrorCard
       summary={`Agent 运行失败：${summary}`}
       detail={rawDetail}
       stage="Agent runtime 阶段"
       iconType="x"
     />
     ```

### Step 3: Integrate into `AgentDebugConversationGallery.tsx`

1. Import the components from `./AgentChatUiComponents`:
   ```tsx
   import { UserBubble, AssistantMessage, PendingAssistantMessage, RuntimeErrorCard } from "./AgentChatUiComponents";
   ```
2. Remove the local implementations of:
   * `UserBubble` (line 543)
   * `AssistantMessage` (line 555)
   * `PendingAssistantMessage` (line 570)
3. Update `ErrorBlock` (line 968) to delegate to `RuntimeErrorCard`:
   ```tsx
   function ErrorBlock({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
     return (
       <RuntimeErrorCard
         summary="运行失败：codex exec timed out after 180000ms"
         detail={`报错了报错了: 终端指令去吃宵夜超时未归\n  at runTool (agent.ts:145:11)\n  at execute (runtime.ts:88:23)\n控制台最后喊了句:\n  正在翻箱倒柜...\n  努力编译中...\n最后它啥也没说就挂了:\n  未收到最后的心跳包`}
         stage="Tool 执行阶段"
         iconType="warning"
         expanded={expanded}
         onToggleExpanded={onToggle}
         onRetry={() => {}}
       />
     );
   }
   ```
4. Adjust references in the mock list:
   * For User messages requiring copy/edit actions in debug mode (e.g. `UserImageQuestion` or `UserAttachmentBubble`), use:
     `<UserBubble showActions onCopy={() => {}} onEdit={() => {}}>...</UserBubble>`.
   * For Assistant messages requiring metadata and actions:
     `<AssistantMessage showActions modelId="gpt-5.4" reasoningEffort="high" onCopy={() => {}} onRetry={() => {}}>...</AssistantMessage>`.

---

## 5. Verification Method

Once changes are made:
1. Run the TypeScript compiler check to verify type safety:
   ```bash
   npm run build
   ```
   or directly check the workspace project files using local build pipelines.
2. Launch the dev server:
   ```bash
   npm run dev
   ```
   Navigate to the component gallery and verify that both user/assistant bubble styles, the pending assistant spinner states, and error cards render exactly as before.
3. Interact with the chat interface to verify that message rendering, copy actions, retry actions, and expansion of logs work correctly.
