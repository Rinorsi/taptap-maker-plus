import { useEffect, useMemo, useState } from 'react';
import { getAgentGitDiffSnapshot, type AgentGitDiffScope, type AgentGitDiffSnapshot } from '../../../../api';
import { useT } from '../../lib/i18n';

const scopes: Array<{ id: AgentGitDiffScope; label: string }> = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'project', label: 'Project' },
];

export function DiffPanel() {
  const t = useT();
  const [scope, setScope] = useState<AgentGitDiffScope>('project');
  const [snapshot, setSnapshot] = useState<AgentGitDiffSnapshot>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function refresh(nextScope = scope) {
    setLoading(true);
    setError('');
    try {
      setScope(nextScope);
      setSnapshot(await getAgentGitDiffSnapshot({ scope: nextScope }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(scope);
  }, []);

  const body = useMemo(() => {
    if (!snapshot) return '';
    return [
      snapshot.status ? `# git status\n${snapshot.status}` : '# git status\n<empty>',
      snapshot.stat ? `# git diff --stat\n${snapshot.stat}` : '# git diff --stat\n<empty>',
      snapshot.diff ? `# git diff\n${snapshot.diff}` : '# git diff\n<empty>',
      snapshot.truncated ? '# note\nDiff was truncated by Agent snapshot limits.' : '',
      snapshot.stderr ? `# stderr\n${snapshot.stderr}` : '',
    ].filter(Boolean).join('\n\n');
  }, [snapshot]);

  const statusLines = snapshot?.status.split('\n').filter(Boolean).length ?? 0;
  const hasChanges = Boolean(snapshot?.status.trim() || snapshot?.stat.trim() || snapshot?.diff.trim());

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-primary text-text-primary">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="border-b border-border-subtle px-3 py-3">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="m-0 truncate text-[13px] font-semibold text-text-primary">Diff</h3>
              <p className="m-0 mt-0.5 truncate text-[11px] text-text-tertiary">
                {snapshot?.cwd || 'git snapshot'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh(scope)}
              disabled={loading}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-secondary px-2 text-[11px] text-text-muted transition-smooth hover:text-text-primary disabled:opacity-60"
            >
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" className={loading ? 'animate-spin' : ''}>
                <path d="M12 7a5 5 0 11-1.46-3.54" />
                <path d="M12 2.5v3h-3" />
              </svg>
              {t('files.refresh')}
            </button>
          </div>
          <div className="mb-3 flex rounded-lg border border-border-subtle bg-bg-secondary p-0.5">
            {scopes.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void refresh(item.id)}
                disabled={loading}
                className={`h-7 flex-1 rounded-md px-2 text-[11px] font-medium transition-smooth ${scope === item.id ? 'bg-bg-primary text-text-primary shadow-sm' : 'text-text-tertiary hover:text-text-primary'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-border-subtle bg-bg-secondary">
            <Metric label="Status" value={String(statusLines)} tone={statusLines > 0 ? 'warn' : 'ok'} />
            <Metric label="Diff" value={hasChanges ? 'Available' : 'Empty'} tone={hasChanges ? 'ok' : 'muted'} />
            <Metric label="Time" value={snapshot ? `${snapshot.durationMs}ms` : '-'} tone="muted" />
          </div>
        </div>

        {error ? (
          <div className="m-3 rounded-lg border border-error/25 bg-error/8 p-3 text-[12px] leading-5 text-error">
            {error}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto p-3">
          <pre className="min-h-full whitespace-pre-wrap break-words rounded-lg border border-border-subtle bg-bg-secondary/70 p-3 font-mono text-[11px] leading-5 text-text-muted">
            {body || (loading ? 'Loading diff...' : '# git diff\n<empty>')}
          </pre>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: 'ok' | 'warn' | 'muted' }) {
  const toneClass = tone === 'ok' ? 'text-accent' : tone === 'warn' ? 'text-warning' : 'text-text-muted';
  return (
    <div className="border-r border-border-subtle px-2 py-2 last:border-r-0">
      <div className="text-[9px] uppercase tracking-normal text-text-tertiary">{label}</div>
      <div className={`mt-1 truncate text-[12px] font-semibold ${toneClass}`} title={value}>{value}</div>
    </div>
  );
}
