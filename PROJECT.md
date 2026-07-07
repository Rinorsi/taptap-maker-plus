# Project: Refactor Agent IDE Chat UI and Process Timeline

## Architecture
The Agent IDE Chat UI consists of two main visual surfaces:
1. **Real Chat (`AgentChatSurface.tsx`)**: Renders live chat messages using the desktop Agent chat components under `apps/desktop/src/features/agent/chat`.
2. **Debug Chat (`AgentDebugConversationGallery.tsx`)**: Renders visual mockups and interactive components for layout debugging.

### Unified Component System
We will unify the rendering of chat bubbles, assistants, code blocks, tables, attachments, and progress timelines into a single shared components system:
- **`AgentChatUiComponents.tsx`**: Shared visual wrappers and layout elements:
  - `UserBubble`: Auto-fit right-aligned user bubbles with Copy/Edit action bars.
  - `AssistantMessage`: Left-aligned assistant message container with Copy/Retry/Model information footers.
  - `PendingAssistantMessage`: Compact loader showing typewriter thinking states.
  - `RuntimeErrorCard`: Collapsible error block for runtime errors (used by both timeline and main chat).
- **`AgentProcessTimeline.tsx`**: Universal execution process skeleton. Enhances event rendering:
  - Reasoning/Thinking (status, title, summary, expandedText)
  - File operations (action, path, collapsible detail preview)
  - Command execution (command, cwd, duration, exit code, stdout/stderr)
  - MCP / Tool calls (toolName, serverName, inputs, outputs, interactive `ToolApproval` component)
  - File modification summaries (added, modified, deleted, renamed states with stats)
  - Diffs (unified diff rendering and split side-by-side diff previews)
  - Collapsible error details

### Dark Mode Baseline
Both UIs will default to dark mode background `#121315` as defined in `tailwind.config.js` and `styles.css`.

## Code Layout
- **Real Chat Component**: `apps/desktop/src/features/agent/chat/AgentChatSurface.tsx`
- **Debug Gallery**: `apps/desktop/src/features/agent/components/AgentDebugConversationGallery.tsx`
- **Timeline Component**: `apps/desktop/src/features/agent/components/AgentProcessTimeline.tsx`
- **Shared Rich Parts**: `apps/desktop/src/features/agent/components/AgentRichParts.tsx`
- **Unified Chat UI Components**: `apps/desktop/src/features/agent/components/AgentChatUiComponents.tsx` (to be created)
- **E2E Test Suites**: `tests/` at project root (to be created)

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Setup E2E Test Suite | Create Playwright configuration and test cases (Tiers 1-4) verifying chat UI visual elements, dark mode, timeline events, and interactive approvals. Publish `TEST_READY.md`. | None | PLANNED |
| M2 | Unify Base UI Components | Extract `UserBubble`, `AssistantMessage`, `PendingAssistantMessage`, and `RuntimeErrorCard` into a shared component file `AgentChatUiComponents.tsx` and integrate them in both `AgentChatSurface.tsx` and `AgentDebugConversationGallery.tsx`. | M1 | PLANNED |
| M3 | Enhance Process Timeline | Enhance `AgentProcessTimeline.tsx` to handle file operations detail view, split diffs, interactive tool approvals, and styling refinements. | M2 | PLANNED |
| M4 | Integrate Data Binding | Bind `AgentChatSurface.tsx` to `message.metadata.timelineEvents` directly. Ensure typewriter effects, optimistic UI updates, and error flows are correctly visual-identical to the mockups. | M3 | PLANNED |
| M5 | Final E2E Pass & Hardening | Run all E2E tests, resolve gaps, and execute adversarial coverage testing (Tier 5) to verify UI robustness. | M4 | PLANNED |

## Interface Contracts
### Timeline Events Metadata Format
Timeline events parsed from `message.metadata.timelineEvents` conform to `AgentTimelineEvent` union type defined in `AgentProcessTimeline.tsx`.
- Missing fields must fallback gracefully.
- Do not mock timeline events if they are absent from the backend.
