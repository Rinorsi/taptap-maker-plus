import { useState, useMemo, useEffect, useRef } from 'react';
import { type ChatMessage } from '../../stores/chatStore';
import { ToolUseMsg } from './MessageBubble';
import { useT } from '../../lib/i18n';

interface Props {
  messages: ChatMessage[];
}

/** Build a summary like "Edit x2, Read, Bash" from a list of tool messages */
function buildToolSummary(messages: ChatMessage[]): string {
  const counts: Record<string, number> = {};
  for (const m of messages) {
    const name = m.toolName || 'Tool';
    counts[name] = (counts[name] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([name, count]) => count > 1 ? `${name} \u00d7${count}` : name)
    .join(', ');
}

/**
 * ToolGroup — collapsible wrapper for consecutive tool_use messages.
 *
 * - Auto-expands when tasks are running (shows step-by-step tree).
 * - Auto-collapses when all tasks have finished.
 */
export function ToolGroup({ messages }: Props) {
  const t = useT();

  // Check if all tools have results
  const allHaveResults = useMemo(
    () => messages.every((m) => m.toolCompleted || (m.toolResultContent && m.toolResultContent.length > 0)),
    [messages],
  );

  // Default to expanded if still running
  const [expanded, setExpanded] = useState(!allHaveResults);
  const prevAllHaveResultsRef = useRef(allHaveResults);

  // Auto expand/collapse based on completion status changes
  useEffect(() => {
    if (allHaveResults !== prevAllHaveResultsRef.current) {
      if (allHaveResults) {
        setExpanded(false); // Finished -> collapse
      } else {
        setExpanded(true); // Newly running -> expand
      }
      prevAllHaveResultsRef.current = allHaveResults;
    }
  }, [allHaveResults]);

  const summary = useMemo(() => buildToolSummary(messages), [messages]);
  const count = messages.length;

  // Check if this group is inside a sub-agent (first message determines depth)
  const depth = messages[0]?.subAgentDepth ?? 0;

  return (
    <div className={`ml-11 mb-2 ${depth > 0 ? 'ml-16 pl-3 border-l-2 border-accent/15' : ''}`}>
      {/* Summary header — acts as the root node of the tree */}
      <button
        onClick={() => setExpanded(!expanded)}
        className={`flex items-center gap-1.5 py-1 text-left group cursor-pointer w-fit pr-2 rounded-md transition-smooth
          ${!allHaveResults && !expanded ? 'bg-accent/5 animate-pulse-glow' : 'hover:bg-bg-tertiary/50'}`}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none"
          stroke="currentColor" strokeWidth="1.5"
          className={`flex-shrink-0 text-text-tertiary transition-transform
            duration-150 ${expanded ? 'rotate-90' : ''}`}>
          <path d="M3 2l4 3-4 3" />
        </svg>
        {/* Stacked tool icon */}
        <div className="relative flex items-center justify-center w-4 h-4">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none"
            stroke="currentColor" strokeWidth="1" className={`${allHaveResults ? 'text-text-tertiary' : 'text-accent'}`}>
            <rect x="2" y="2" width="7" height="7" rx="1.5" />
            <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" opacity="0.5" />
          </svg>
          {!allHaveResults && (
            <span className="absolute inset-0 rounded-full border border-accent/30 animate-ping opacity-75" style={{ animationDuration: '2s' }} />
          )}
        </div>
        <span className={`text-xs font-medium ${allHaveResults ? 'text-text-muted' : 'text-text-primary'}`}>
          {t('msg.toolGroup').replace('{n}', String(count))}
        </span>
        <span className="text-[11px] text-text-tertiary truncate max-w-[300px]">
          ({summary})
        </span>
        {/* All-complete indicator */}
        {allHaveResults && !expanded && (
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none"
            stroke="currentColor" strokeWidth="1.5" className="text-success flex-shrink-0 ml-0.5">
            <path d="M2.5 6l2.5 2.5 4.5-4.5" />
          </svg>
        )}
      </button>

      {/* Expanded: individual tool messages with tree connector */}
      {expanded && (
        <div className="relative mt-1 ml-[5px] pl-3 animate-line-grow">
          {/* Vertical tree line */}
          <div className="absolute left-[3px] top-0 bottom-2 w-px bg-border-subtle" />
          {/* The active glow line if running */}
          {!allHaveResults && (
            <div className="absolute left-[3px] top-0 bottom-2 w-px bg-gradient-to-b from-accent to-transparent opacity-50" />
          )}

          <div className="space-y-1">
            {messages.map((msg, idx) => {
              const isLast = idx === messages.length - 1;
              return (
                <div key={msg.id} className="relative -ml-[19px]">
                  {/* Branch connector line */}
                  <div className="absolute left-[3px] top-[14px] w-3 h-px bg-border-subtle" />
                  {isLast && (
                    <div className="absolute left-[2px] top-[15px] bottom-0 w-1 bg-bg-chat" />
                  )}
                  <ToolUseMsg message={msg} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
