import type { ReactNode } from "react";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function splitInlineCode(text: string): ReactNode[] {
  return text.split(/(`[^`]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index} className="rounded bg-bg-secondary px-1.5 py-0.5 text-[0.9em] text-accent">{part.slice(1, -1)}</code>;
    }
    return <span key={index}>{part}</span>;
  });
}

function renderLine(line: string, index: number) {
  if (!line.trim()) return <br key={index} />;
  if (/^#{1,6}\s/.test(line)) {
    const text = line.replace(/^#{1,6}\s/, "");
    return <div key={index} className="mt-2 font-semibold text-text-primary">{splitInlineCode(text)}</div>;
  }
  if (/^[-*]\s/.test(line)) {
    return <div key={index} className="ml-4 list-item">{splitInlineCode(line.replace(/^[-*]\s/, ""))}</div>;
  }
  return <p key={index} className="my-1 whitespace-pre-wrap break-words">{splitInlineCode(line)}</p>;
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  const chunks = content.split(/(```[\s\S]*?```)/g).filter(Boolean);
  return (
    <div className={`prose prose-sm max-w-none text-text-primary ${className || ""}`}>
      {chunks.map((chunk, index) => {
        if (chunk.startsWith("```") && chunk.endsWith("```")) {
          const code = chunk.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
          return <pre key={index} className="my-3 overflow-auto rounded-xl border border-border-subtle bg-bg-secondary p-4 text-[12px] leading-relaxed"><code>{code}</code></pre>;
        }
        return <div key={index}>{chunk.split(/\r?\n/).map(renderLine)}</div>;
      })}
    </div>
  );
}
