# Original User Request

## Initial Request — 2026-07-04T09:33:27Z

# Teamwork Project Prompt — Draft

> Status: Launched
> Goal: Craft prompt → get user approval → delegate to teamwork_preview

Refactor the Agent IDE chat UI to unify the real `Thread.tsx` and mock `AgentDebugConversationGallery.tsx` into a single shared component system, implementing a robust `AgentProcessTimeline` based on the detailed UI information architecture and interaction rules provided.

Working directory: G:\TapTap_Maker\MCP
Integrity mode: development

## Requirements

### R1. Unify Shared Components
Both `Thread.tsx` (real chat) and `AgentDebugConversationGallery.tsx` (debug chat) must use the exact same underlying visual components. This includes backgrounds, UserBubbles, Assistant text, Markdown rendering, code blocks, tables, error cards, tool cards, and the timeline. Do not maintain two separate visual implementations.
- Markdown code blocks must resemble IDE file cards, avoiding plain black blocks.
- User bubbles must have self-adapting widths (auto-fit content) and must remain clearly visible.
- Dark mode must use `#121315` as the baseline background, mirroring the current debug page.
- Retain the existing typewriter effects, short error cards, and model pending displays.

### R2. AgentProcessTimeline Implementation
Enhance `AgentProcessTimeline.tsx` to serve as the universal execution process skeleton rather than building new components from scratch. It must support rendering states like:
- Reasoning / Thinking
- File read / Search
- Command execution / Shell output / Success/Failure states with duration
- MCP / Tool calls
- File modification summaries (New / Edit / Delete / Rename)
- Unified diff / Split diff
- Collapsible error details

### R3. Data Binding & Display Rules
In `Thread.tsx`, render timeline events directly from `message.metadata.timelineEvents`. Do not mock or hallucinate historical events if they are missing from the backend; only optimize the rendering of `pending` states and existing metadata. Ensure that final answers and artifacts are appropriately mixed with the timeline events according to the provided Interaction Rules list.

## Acceptance Criteria

### Core Functionality & UI
- [ ] `AgentDebugConversationGallery.tsx` and `Thread.tsx` share the same base UI components for messages and timelines.
- [ ] `AgentProcessTimeline.tsx` correctly parses and renders the specified event types (reasoning, tool calls, shell, diffs).
- [ ] Dark mode background correctly defaults to `#121315`.
- [ ] User bubbles cleanly resize based on content (not artificially constrained or overly wide for short text).

### Verification
- [ ] `npm run typecheck --workspace @taptap/desktop` passes with no new errors.
- [ ] `npm run build --workspace @taptap/desktop` compiles successfully.
- [ ] `git diff --check` shows no whitespace errors.
