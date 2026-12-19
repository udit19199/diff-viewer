import { generateFiles } from './filegen';

export type ChapterId = 'schema' | 'runtime' | 'sandbox' | 'ui' | 'noise';
export type Risk = 'critical' | 'high' | 'medium' | 'low' | 'noise';

export interface Entity {
  name: string;
  kind: 'modified' | 'added' | 'renamed' | 'deleted';
}

export interface DemoFile {
  path: string;
  oldContents: string | null;
  newContents: string | null;
  chapterId: ChapterId;
  risk: Risk;
  intent: string;
  entities: Entity[];
}

export interface Chapter {
  id: ChapterId;
  step: number;
  title: string;
  risk: Risk;
  intent: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'schema',
    step: 1,
    title: 'Protocol & Storage Schema',
    risk: 'high',
    intent: 'Adds structured hunk-review payloads and snapshot IDs so downstream runtime and UI share one contract.',
  },
  {
    id: 'runtime',
    step: 2,
    title: 'Agent Runtime & Review Logic',
    risk: 'critical',
    intent: 'Changes review ranking, retry behavior, and hunk application order — verify determinism and edge cases.',
  },
  {
    id: 'sandbox',
    step: 3,
    title: 'Sandbox & Secret Isolation',
    risk: 'critical',
    intent: 'Tightens environment redaction and workspace boundaries before tool output reaches the thread.',
  },
  {
    id: 'ui',
    step: 4,
    title: 'Diff & Sidebar Interface',
    risk: 'medium',
    intent: 'Wires unified char-diff views, filter controls, and inline review state.',
  },
  {
    id: 'noise',
    step: 5,
    title: 'Tests, Config & Formatting',
    risk: 'noise',
    intent: 'Routine test fixtures, tsconfig/package bumps, and formatting updates — folded by default.',
  },
];

function chapterFor(path: string): ChapterId {
  if (path.endsWith('.json')) return 'noise';
  if (path.startsWith('packages/protocol/') || path.startsWith('packages/storage/')) return 'schema';
  if (path.startsWith('src/agent/') || path.startsWith('src/runtime/')) return 'runtime';
  if (path.startsWith('src/sandbox/')) return 'sandbox';
  if (path.startsWith('src/ui/')) return 'ui';
  return 'noise';
}

function riskFor(chapter: ChapterId, path: string): Risk {
  if (chapter === 'noise') return 'noise';
  if (chapter === 'runtime' || chapter === 'sandbox') {
    return path.includes('worker-pool') || path.includes('exec-command') || path.includes('review') ? 'critical' : 'high';
  }
  if (chapter === 'schema') return path.endsWith('.json') ? 'noise' : 'high';
  if (chapter === 'ui') return 'medium';
  return 'low';
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function intentFor(chapter: ChapterId, path: string, kind: string, name: string, status: 'M' | 'A' | 'D'): string {
  const action = status === 'A' ? 'Adds' : status === 'D' ? 'Removes' : 'Updates';
  if (kind === 'test') return `${action} unit coverage for retry, warning, and edge-case behavior in ${name}.`;
  if (kind === 'json') return `${action} package metadata, scripts, and dependency ranges for ${name}.`;
  if (chapter === 'schema') return `${action} the ${name} contract so runtime and storage share one typed payload shape.`;
  if (chapter === 'runtime') return `${action} retry counting, timeout defaults, and result typing in the ${name} module.`;
  if (chapter === 'sandbox') return `${action} execution boundaries and cleanup ordering in ${name} before output leaves the sandbox.`;
  if (chapter === 'ui') return `${action} the ${name} component state handling and rendering for the review interface.`;
  return `${action} ${name}.`;
}

function entitiesFor(kind: string, symbols: { fn: string; type: string }, status: 'M' | 'A' | 'D', path: string): Entity[] {
  const entityKind: Entity['kind'] = status === 'A' ? 'added' : status === 'D' ? 'deleted' : 'modified';
  const varied = status === 'M' && hashString(path) % 2 === 0;
  if (kind === 'tsx') {
    return [
      { name: `component ${symbols.type}`, kind: entityKind },
      { name: `hook use${symbols.type}Keyboard`, kind: varied ? 'added' : entityKind },
    ];
  }
  if (kind === 'test') {
    return [{ name: `suite ${symbols.fn}`, kind: entityKind }];
  }
  if (kind === 'json') {
    return [{ name: `config ${symbols.fn}`, kind: entityKind }];
  }
  return [
    { name: `fn ${symbols.fn}`, kind: entityKind },
    { name: `type ${symbols.type}Result`, kind: varied ? 'added' : entityKind },
    { name: `fn describe${symbols.type}`, kind: entityKind },
  ];
}

function statusOfContents(oldContents: string | null, newContents: string | null): 'M' | 'A' | 'D' {
  if (oldContents == null) return 'A';
  if (newContents == null) return 'D';
  return 'M';
}

function enrich(gen: { path: string; oldContents: string | null; newContents: string | null; symbols: { fn: string; type: string }; kind: 'ts' | 'tsx' | 'json' | 'test' }): DemoFile {
  const chapterId = chapterFor(gen.path);
  const status = statusOfContents(gen.oldContents, gen.newContents);
  return {
    path: gen.path,
    oldContents: gen.oldContents,
    newContents: gen.newContents,
    chapterId,
    risk: riskFor(chapterId, gen.path),
    intent: intentFor(chapterId, gen.path, gen.kind, gen.symbols.fn, status),
    entities: entitiesFor(gen.kind, gen.symbols, status, gen.path),
  };
}

const reviewOld = `import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export interface ReviewComment {
  path: string;
  line: number;
  body: string;
  severity: 'info' | 'warning';
}

export interface ReviewResult {
  comments: ReviewComment[];
  summary: string;
}

const MAX_DIFF_BYTES = 64 * 1024;

export function collectDiff(base: string, head: string): string {
  const diff = execSync(\`git diff \${base} \${head}\`, {
    encoding: 'utf8',
    maxBuffer: MAX_DIFF_BYTES,
  });
  return diff;
}

export function loadStyleRules(path: string): string[] {
  const raw = readFileSync(path, 'utf8');
  return raw.split('\\n').filter((line) => line.trim().length > 0);
}

export function rankComments(comments: ReviewComment[]): ReviewComment[] {
  return comments.sort((a, b) => a.line - b.line);
}

export function formatSummary(result: ReviewResult): string {
  const count = result.comments.length;
  return \`review finished with \${count} comments\`;
}

export function postProcess(result: ReviewResult): ReviewResult {
  return {
    comments: rankComments(result.comments),
    summary: formatSummary(result),
  };
}
`;

const reviewNew = `import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export interface ReviewComment {
  path: string;
  line: number;
  body: string;
  severity: 'info' | 'warning' | 'blocking';
  confidence: number;
}

export interface ReviewResult {
  comments: ReviewComment[];
  summary: string;
  model: string;
}

const MAX_DIFF_BYTES = 256 * 1024;

export function collectDiff(base: string, head: string): string {
  const diff = execFileSync('git', ['diff', base, head], {
    encoding: 'utf8',
    maxBuffer: MAX_DIFF_BYTES,
  });
  return diff;
}

export function loadStyleRules(path: string): string[] {
  const raw = readFileSync(path, 'utf8');
  return raw
    .split('\\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

export function rankComments(comments: ReviewComment[]): ReviewComment[] {
  const weight = { blocking: 0, warning: 1, info: 2 } as const;
  return [...comments].sort((a, b) => {
    const bySeverity = weight[a.severity] - weight[b.severity];
    return bySeverity !== 0 ? bySeverity : b.confidence - a.confidence;
  });
}

export function formatSummary(result: ReviewResult): string {
  const count = result.comments.length;
  const blocking = result.comments.filter((c) => c.severity === 'blocking').length;
  if (blocking > 0) {
    return \`\${blocking} blocking issue\${blocking === 1 ? '' : 's'} out of \${count} comments\`;
  }
  return \`review finished with \${count} comments\`;
}

export function postProcess(result: ReviewResult): ReviewResult {
  return {
    comments: rankComments(result.comments),
    summary: formatSummary(result),
    model: result.model,
  };
}
`;

const panelOld = `import { useState } from 'react';
import { ReviewResult } from '../agent/review';

interface DiffPanelProps {
  result: ReviewResult;
  onClose: () => void;
}

export function lineAnchor(path: string, line: number): string {
  const cleaned = path.split('/').filter(Boolean).join(':');
  return \`\${cleaned}#L\${line}\`;
}

export function useEscapeKey(onClose: () => void) {
  // registered by the shell; kept here so the panel stays self-contained
  if (typeof window === 'undefined') return;
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onClose();
  });
}

export function EmptyState() {
  return (
    <div className="empty-state">
      <p>No review comments yet.</p>
      <p>Run the agent on a diff to populate this panel.</p>
    </div>
  );
}

export function DiffPanel({ result, onClose }: DiffPanelProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="diff-panel">
      <header>
        <h2>Review</h2>
        <button onClick={onClose}>Close</button>
      </header>
      <p>{result.summary}</p>
      <ul>
        {result.comments.map((comment) => (
          <li key={lineAnchor(comment.path, comment.line)}>
            <span>{comment.path}</span>
            <span>{comment.line}</span>
            <p>{comment.body}</p>
          </li>
        ))}
      </ul>
      <footer>
        <button onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </footer>
    </div>
  );
}
`;

const panelNew = `import { useMemo, useState } from 'react';
import { ReviewResult, ReviewComment } from '../agent/review';

interface DiffPanelProps {
  result: ReviewResult;
  onClose: () => void;
  onApplyFix?: (comment: ReviewComment) => void;
}

export function lineAnchor(path: string, line: number): string {
  const cleaned = path.split('/').filter(Boolean).join(':');
  return \`\${cleaned}#L\${line}\`;
}

export function useEscapeKey(onClose: () => void) {
  // registered by the shell; kept here so the panel stays self-contained
  if (typeof window === 'undefined') return;
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onClose();
  });
}

export function EmptyState() {
  return (
    <div className="empty-state">
      <p>No review comments yet.</p>
      <p>Run the agent on a diff to populate this panel.</p>
    </div>
  );
}

export function DiffPanel({ result, onClose, onApplyFix }: DiffPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState<'all' | 'blocking'>('all');

  const visible = useMemo(() => {
    if (filter === 'blocking') {
      return result.comments.filter((c) => c.severity === 'blocking');
    }
    return result.comments;
  }, [result.comments, filter]);

  return (
    <div className="diff-panel" data-expanded={expanded}>
      <header>
        <h2>Review</h2>
        <div className="header-actions">
          <button onClick={() => setFilter(filter === 'all' ? 'blocking' : 'all')}>
            {filter === 'all' ? 'Blocking only' : 'Show all'}
          </button>
          <button onClick={onClose}>Close</button>
        </div>
      </header>
      <p>{result.summary}</p>
      <ul>
        {visible.map((comment) => (
          <li key={lineAnchor(comment.path, comment.line)} data-severity={comment.severity}>
            <span>{comment.path}</span>
            <span>{comment.line}</span>
            <p>{comment.body}</p>
            {onApplyFix && (
              <button onClick={() => onApplyFix(comment)}>Apply fix</button>
            )}
          </li>
        ))}
      </ul>
      <footer>
        <span>model: {result.model}</span>
        <button onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </footer>
    </div>
  );
}
`;

export const demoFiles: DemoFile[] = [
  {
    path: 'src/agent/review.ts',
    oldContents: reviewOld,
    newContents: reviewNew,
    chapterId: 'runtime',
    risk: 'critical',
    intent: 'Ranks review comments by severity and confidence, and switches diff collection to shell-safe execFile.',
    entities: [
      { name: 'fn rankComments', kind: 'modified' },
      { name: 'fn collectDiff', kind: 'modified' },
      { name: 'type ReviewComment', kind: 'modified' },
    ],
  },
  {
    path: 'src/ui/DiffPanel.tsx',
    oldContents: panelOld,
    newContents: panelNew,
    chapterId: 'ui',
    risk: 'medium',
    intent: 'Adds a blocking-only filter, per-comment fix actions, and model attribution to the review panel.',
    entities: [
      { name: 'component DiffPanel', kind: 'modified' },
      { name: 'interface DiffPanelProps', kind: 'modified' },
    ],
  },
  ...generateFiles().map(enrich),
];
