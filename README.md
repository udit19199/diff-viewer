# diff-viewer

Unified, character-level code diff reviewer built with React, TypeScript, and `@pierre/diffs`.

## Features

- Unified diff only with character-level inline highlights (`diffStyle: 'unified'`, `lineDiffType: 'char'`)
- Dark and light modes using native `pierre-dark` and `pierre-light` themes
- Scales to 50+ files with a collapsible sidebar: dependency-ordered Concept Chapters (with noise folding) and searchable folder tree
- Per-hunk accept/reject, inline line-level review notes, keyboard navigation (`j`/`k`, `[`), and structured JSON review payload export

## Run locally

```bash
pnpm install
pnpm dev
```

## Build

```bash
pnpm build
```
