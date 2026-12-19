export interface GeneratedFile {
  path: string;
  oldContents: string | null;
  newContents: string | null;
  symbols: { fn: string; type: string };
  kind: 'ts' | 'tsx' | 'json' | 'test';
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

type Edit = 'imports' | 'config' | 'types' | 'main' | 'second';

function pickEdits(rand: () => number): Edit[] {
  const all: Edit[] = ['imports', 'config', 'types', 'main', 'second'];
  const count = 2 + Math.floor(rand() * 2);
  const shuffled = [...all].sort(() => rand() - 0.5);
  return shuffled.slice(0, count);
}

function tsModule(name: string, kind: string, edits: Edit[]): { old: string; new: string } {
  const Type = capitalize(name).replace(/-(.)/g, (_, c) => c.toUpperCase());
  const fn = name.replace(/-(.)/g, (_, c) => c.toUpperCase());
  const blocks: { oldLines: string[]; newLines: string[] }[] = [];
  const push = (oldLines: string[], newLines = oldLines) => blocks.push({ oldLines, newLines });

  const importOld = [
    `import { createLogger } from '../runtime/logger';`,
    `import type { ${Type}Options } from './types';`,
  ];
  const importNew = edits.includes('imports')
    ? [
        `import { createLogger } from '../runtime/logger';`,
        `import { invariant } from '../runtime/invariant';`,
        `import type { ${Type}Options } from './types';`,
      ]
    : importOld;
  push(importOld, importNew);

  push([
    `const logger = createLogger('${kind}/${name}');`,
    ``,
    edits.includes('config')
      ? `const MAX_ATTEMPTS = 5;`
      : `const MAX_ATTEMPTS = 3;`,
  ], edits.includes('config')
    ? [
        `const logger = createLogger('${kind}/${name}');`,
        ``,
        `const MAX_ATTEMPTS = 5;`,
      ]
    : undefined);

  const typeOld = [
    `export interface ${Type}Result {`,
    `  ok: boolean;`,
    `  attempts: number;`,
    `}`,
  ];
  const typeNew = edits.includes('types')
    ? [
        `export interface ${Type}Result {`,
        `  ok: boolean;`,
        `  attempts: number;`,
        `  durationMs: number;`,
        `  warnings: string[];`,
        `}`,
      ]
    : typeOld;
  push(typeOld, typeNew);

  push([
    `function readOptions(options: ${Type}Options | undefined): Required<${Type}Options> {`,
    `  return {`,
    `    retries: options?.retries ?? MAX_ATTEMPTS,`,
    `    timeout: options?.timeout ?? 5000,`,
    `    verbose: options?.verbose ?? false,`,
    `  };`,
    `}`,
  ]);

  const mainOld = [
    `export function ${fn}(input: string, options?: ${Type}Options): ${Type}Result {`,
    `  const opts = readOptions(options);`,
    `  let attempts = 0;`,
    `  while (attempts < opts.retries) {`,
    `    attempts += 1;`,
    `    if (input.length > 0) {`,
    `      return { ok: true, attempts };`,
    `    }`,
    `  }`,
    `  return { ok: false, attempts };`,
    `}`,
  ];
  const mainNew = edits.includes('main')
    ? [
        `export function ${fn}(input: string, options?: ${Type}Options): ${Type}Result {`,
        `  const opts = readOptions(options);`,
        `  const started = performance.now();`,
        `  let attempts = 0;`,
        `  const warnings: string[] = [];`,
        `  while (attempts < opts.retries) {`,
        `    attempts += 1;`,
        `    if (input.length === 0 && attempts === opts.retries) {`,
        `      warnings.push('empty input on final attempt');`,
        `    }`,
        `    if (input.length > 0) {`,
        `      return { ok: true, attempts, durationMs: performance.now() - started, warnings };`,
        `    }`,
        `  }`,
        `  return { ok: false, attempts, durationMs: performance.now() - started, warnings };`,
        `}`,
      ]
    : mainOld;
  push(mainOld, mainNew);

  push([
    `export function describe${Type}(result: ${Type}Result): string {`,
    `  if (result.ok) {`,
    `    return 'completed in ' + result.attempts + ' attempts';`,
    `  }`,
    `  return 'failed after ' + result.attempts + ' attempts';`,
    `}`,
  ]);

  const secondOld = [
    `export function reset${Type}(): void {`,
    `  logger.info('resetting module state');`,
    `}`,
  ];
  const secondNew = edits.includes('second')
    ? [
        `export function reset${Type}(): void {`,
        `  logger.info('resetting module state');`,
        `  logger.debug('attempt counter and cache cleared');`,
        `}`,
      ]
    : secondOld;
  push(secondOld, secondNew);

  const build = (key: 'oldLines' | 'newLines') =>
    blocks.map((b) => b[key].join('\n')).join('\n\n') + '\n';
  return { old: build('oldLines'), new: build('newLines') };
}

function tsxComponent(name: string, edits: Edit[]): { old: string; new: string } {
  const Type = capitalize(name).replace(/-(.)/g, (_, c) => c.toUpperCase());
  const blocks: { oldLines: string[]; newLines: string[] }[] = [];
  const push = (oldLines: string[], newLines = oldLines) => blocks.push({ oldLines, newLines });

  const importOld = [`import { useState } from 'react';`];
  const importNew = edits.includes('imports')
    ? [`import { useEffect, useState } from 'react';`]
    : importOld;
  push(importOld, importNew);

  push([
    `interface ${Type}Props {`,
    `  title: string;`,
    `  onSelect: (id: string) => void;`,
    `}`,
  ], edits.includes('types')
    ? [
        `interface ${Type}Props {`,
        `  title: string;`,
        `  badge?: number;`,
        `  onSelect: (id: string) => void;`,
        `}`,
      ]
    : undefined);

  push([
    `export function ${Type}Empty() {`,
    `  return (`,
    `    <div className="${name}-empty">`,
    `      <p>Nothing to show yet.</p>`,
    `    </div>`,
    `  );`,
    `}`,
  ]);

  const mainOld = [
    `export function ${Type}(props: ${Type}Props) {`,
    `  const [open, setOpen] = useState(false);`,
    `  return (`,
    `    <section className="${name}">`,
    `      <h3>{props.title}</h3>`,
    `      <button onClick={() => setOpen(!open)}>Toggle</button>`,
    `      {open && <div>content</div>}`,
    `    </section>`,
    `  );`,
    `}`,
  ];
  const mainNew = edits.includes('main')
    ? [
        `export function ${Type}(props: ${Type}Props) {`,
        `  const [open, setOpen] = useState(true);`,
        `  useEffect(() => {`,
        `    document.title = props.title;`,
        `  }, [props.title]);`,
        `  return (`,
        `    <section className="${name}" data-open={open}>`,
        `      <h3>`,
        `        {props.title}`,
        `        {props.badge != null && <span className="badge">{props.badge}</span>}`,
        `      </h3>`,
        `      <button onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>`,
        `      {open && <div>content</div>}`,
        `    </section>`,
        `  );`,
        `}`,
      ]
    : mainOld;
  push(mainOld, mainNew);

  push([
    `export function use${Type}Keyboard(onClose: () => void) {`,
    `  if (typeof window === 'undefined') return;`,
    `  window.addEventListener('keydown', (event) => {`,
    `    if (event.key === 'Escape') onClose();`,
    `  });`,
    `}`,
  ]);

  const build = (key: 'oldLines' | 'newLines') =>
    blocks.map((b) => b[key].join('\n')).join('\n\n') + '\n';
  return { old: build('oldLines'), new: build('newLines') };
}

function jsonFile(name: string, edits: Edit[]): { old: string; new: string } {
  const oldLines = [
    `{`,
    `  "name": "${name}",`,
    `  "version": "1.4.0",`,
    `  "private": true,`,
    `  "type": "module",`,
    `  "scripts": {`,
    `    "build": "tsc -p tsconfig.json",`,
    `    "test": "vitest run",`,
    `    "lint": "eslint src"`,
    `  },`,
    `  "dependencies": {`,
    `    "zod": "^3.23.0"`,
    `  }`,
    `}`,
  ];
  const newLines = [...oldLines];
  if (edits.includes('config') || edits.includes('main')) {
    newLines[2] = `  "version": "1.5.0",`;
    newLines.splice(9, 0, `    "typecheck": "tsc --noEmit",`);
  }
  if (edits.includes('types') || edits.includes('second')) {
    newLines.push(``);
    newLines[newLines.length - 2] = `    "zod": "^3.23.0",`;
    newLines.splice(newLines.length - 2, 0, `    "semver": "^7.6.0"`);
  }
  return { old: oldLines.join('\n') + '\n', new: newLines.join('\n') + '\n' };
}

function testFile(name: string, edits: Edit[]): { old: string; new: string } {
  const fn = name.replace(/-(.)/g, (_, c) => c.toUpperCase());
  const blocks: { oldLines: string[]; newLines: string[] }[] = [];
  const push = (oldLines: string[], newLines = oldLines) => blocks.push({ oldLines, newLines });

  push([
    `import { describe, expect, it } from 'vitest';`,
    `import { ${fn} } from '../../src/runtime/${name}';`,
  ]);

  push([
    `describe('${fn}', () => {`,
    edits.includes('main')
      ? `  it('retries until input is non-empty', () => {`
      : `  it('succeeds on non-empty input', () => {`,
    `    const result = ${fn}('payload');`,
    `    expect(result.ok).toBe(true);`,
    `  });`,
  ], edits.includes('main')
    ? [
        `describe('${fn}', () => {`,
        `  it('retries until input is non-empty', () => {`,
        `    const result = ${fn}('payload');`,
        `    expect(result.ok).toBe(true);`,
        `    expect(result.attempts).toBeGreaterThan(0);`,
        `    expect(result.durationMs).toBeGreaterThanOrEqual(0);`,
        `  });`,
      ]
    : undefined);

  push([
    `  it('fails on empty input', () => {`,
    `    const result = ${fn}('');`,
    `    expect(result.ok).toBe(false);`,
    `  });`,
  ]);

  const tailOld = [
    `  it('respects the retries option', () => {`,
    `    const result = ${fn}('', { retries: 1 });`,
    `    expect(result.attempts).toBe(1);`,
    `  });`,
    `});`,
  ];
  const tailNew = edits.includes('second')
    ? [
        `  it('respects the retries option', () => {`,
        `    const result = ${fn}('', { retries: 1 });`,
        `    expect(result.attempts).toBe(1);`,
        `  });`,
        ``,
        `  it('collects warnings on final attempt', () => {`,
        `    const result = ${fn}('', { retries: 2 });`,
        `    expect(result.warnings.length).toBeGreaterThan(0);`,
        `  });`,
        `});`,
      ]
    : tailOld;
  push(tailOld, tailNew);

  const build = (key: 'oldLines' | 'newLines') =>
    blocks.map((b) => b[key].join('\n')).join('\n\n') + '\n';
  return { old: build('oldLines'), new: build('newLines') };
}

interface Spec {
  dir: string;
  kind: 'ts' | 'tsx' | 'json' | 'test';
  names: string[];
}

const SPECS: Spec[] = [
  { dir: 'src/agent', kind: 'ts', names: ['planner', 'tool-router', 'context-builder', 'memory-index', 'critic', 'summarize-diff', 'prompt-compiler'] },
  { dir: 'src/runtime', kind: 'ts', names: ['worker-pool', 'task-queue', 'ipc-channel', 'rate-limiter', 'snapshot-loader', 'event-bus', 'retry-policy', 'clock'] },
  { dir: 'src/sandbox', kind: 'ts', names: ['exec-command', 'mount-workspace', 'net-policy', 'fs-guard', 'cleanup', 'seccomp-profile'] },
  { dir: 'src/ui/diff', kind: 'tsx', names: ['hunk-header', 'line-number', 'gutter-marker', 'inline-note', 'expand-row', 'diff-toolbar'] },
  { dir: 'src/ui/sidebar', kind: 'tsx', names: ['file-tree', 'folder-row', 'status-badge', 'filter-input'] },
  { dir: 'packages/protocol', kind: 'ts', names: ['messages', 'envelope', 'versioning', 'codec', 'stream-frames'] },
  { dir: 'packages/storage', kind: 'ts', names: ['sqlite-adapter', 'blob-store', 'migrations', 'keyspace', 'backup', 'write-ahead-log'] },
  { dir: 'tests/unit', kind: 'test', names: ['worker-pool.test', 'task-queue.test', 'exec-command.test', 'messages.test', 'blob-store.test', 'rate-limiter.test'] },
];

const CONFIG_JSON = { dir: 'packages/protocol', kind: 'json' as const, names: ['package'] };
const CONFIG_JSON2 = { dir: 'packages/storage', kind: 'json' as const, names: ['tsconfig.base'] };

export function generateFiles(): GeneratedFile[] {
  const out: GeneratedFile[] = [];
  let index = 0;
  const allSpecs = [...SPECS, CONFIG_JSON, CONFIG_JSON2];
  for (const spec of allSpecs) {
    for (const name of spec.names) {
      index += 1;
      const rand = mulberry32(index * 7919);
      const edits = pickEdits(rand);
      const roll = rand();
      const ext = spec.kind === 'tsx' ? '.tsx' : spec.kind === 'json' ? '.json' : spec.kind === 'test' ? '.ts' : '.ts';
      const fileName = spec.kind === 'test' ? `${name}.ts` : `${name}${ext}`;
      const path = `${spec.dir}/${fileName}`;
      let pair: { old: string; new: string };
      if (spec.kind === 'tsx') pair = tsxComponent(name, edits);
      else if (spec.kind === 'json') pair = jsonFile(name, edits);
      else if (spec.kind === 'test') pair = testFile(name.replace(/\.test$/, ''), edits);
      else pair = tsModule(name, spec.dir.split('/').pop() ?? 'core', edits);

      const baseName = spec.kind === 'test' ? name.replace(/\.test$/, '') : name;
      const symbols = {
        fn: baseName.replace(/-(.)/g, (_, c) => c.toUpperCase()),
        type: capitalize(baseName).replace(/-(.)/g, (_, c) => c.toUpperCase()),
      };
      const status = roll < 0.12 ? 'added' : roll < 0.2 ? 'deleted' : 'modified';
      out.push({
        path,
        oldContents: status === 'added' ? null : pair.old,
        newContents: status === 'deleted' ? null : pair.new,
        symbols,
        kind: spec.kind,
      });
    }
  }
  return out;
}
