import { useEffect, useMemo, useRef, useState } from 'react';
import { diffAcceptRejectHunk, parseDiffFromFile } from '@pierre/diffs';
import type { DiffLineAnnotation, FileDiffMetadata } from '@pierre/diffs';
import { FileDiff } from '@pierre/diffs/react';
import { CHAPTERS, demoFiles } from './files';
import type { ChapterId, DemoFile } from './files';

type ThemeType = 'dark' | 'light';
type Altitude = 'chapters' | 'files';

interface NoteMetadata {
  author: string;
  body: string;
  kind: 'ai' | 'user' | 'composer';
}

type Note = DiffLineAnnotation<NoteMetadata>;

interface ComposerTarget {
  side: 'deletions' | 'additions';
  lineNumber: number;
}

const seedAnnotations: Record<number, Note[]> = {
  0: [
    {
      side: 'additions',
      lineNumber: 38,
      metadata: {
        author: 'review-agent',
        kind: 'ai',
        body: 'Sorting by confidence after severity means equally-severe comments jump around between runs when confidence ties. Consider a stable tiebreak on path + line.',
      },
    },
  ],
  1: [
    {
      side: 'additions',
      lineNumber: 48,
      metadata: {
        author: 'review-agent',
        kind: 'ai',
        body: 'The filter button label flips meaning depending on state, which is easy to misread. A persistent label with a pressed or checked state would be clearer.',
      },
    },
  ],
};

function hunkIsUnresolved(hunk: { hunkContent: { type: string }[] }): boolean {
  return hunk.hunkContent.some((c) => c.type !== 'context');
}

function allResolved(fileDiff: FileDiffMetadata): boolean {
  return fileDiff.hunks.every((h) => !hunkIsUnresolved(h));
}

function diffStats(fileDiff: FileDiffMetadata): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const hunk of fileDiff.hunks) {
    for (const content of hunk.hunkContent) {
      if (content.type === 'change') {
        added += content.additions;
        removed += content.deletions;
      }
    }
  }
  return { added, removed };
}

function statusOf(file: DemoFile): 'M' | 'A' | 'D' {
  if (file.oldContents == null) return 'A';
  if (file.newContents == null) return 'D';
  return 'M';
}

function splitPath(path: string): { dir: string; base: string } {
  const slash = path.lastIndexOf('/');
  return { dir: slash >= 0 ? path.slice(0, slash + 1) : '', base: path.slice(slash + 1) };
}

export default function App() {
  const [fileIndex, setFileIndex] = useState(0);
  const [themeType, setThemeType] = useState<ThemeType>('dark');
  const [wrap, setWrap] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [filter, setFilter] = useState('');
  const [altitude, setAltitude] = useState<Altitude>('chapters');
  const [foldNoise, setFoldNoise] = useState(true);
  const [expandedChapters, setExpandedChapters] = useState<Record<ChapterId, boolean>>({
    schema: false,
    runtime: true,
    sandbox: false,
    ui: false,
    noise: false,
  });

  const baseDiffs = useMemo(
    () =>
      demoFiles.map((f) =>
        parseDiffFromFile(
          f.oldContents == null ? null : { name: f.path, contents: f.oldContents },
          f.newContents == null ? null : { name: f.path, contents: f.newContents },
          { context: 3 },
        ),
      ),
    [],
  );
  const stats = useMemo(() => baseDiffs.map(diffStats), [baseDiffs]);

  const [overrides, setOverrides] = useState<Record<number, FileDiffMetadata>>({});
  const [decisions, setDecisions] = useState<Record<string, 'accept' | 'reject'>>({});
  const [viewed, setViewed] = useState<Record<number, boolean>>({});
  const [annotationsByFile, setAnnotationsByFile] = useState<Record<number, Note[]>>(seedAnnotations);
  const [composer, setComposer] = useState<ComposerTarget | null>(null);
  const [noTransitions, setNoTransitions] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [payloadOpen, setPayloadOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const diffFor = (i: number) => overrides[i] ?? baseDiffs[i];

  const fileDiff = diffFor(fileIndex);
  const hunks = fileDiff.hunks;
  const unresolved = hunks.map(hunkIsUnresolved);
  const remainingCount = unresolved.filter(Boolean).length;
  const dirty = overrides[fileIndex] != null;

  const isReviewed = (i: number) => viewed[i] === true || allResolved(diffFor(i));
  const reviewedCount = demoFiles.reduce((n, _, i) => n + (isReviewed(i) ? 1 : 0), 0);
  const chapterFiles = useMemo(() => {
    const map = new Map<ChapterId, number[]>();
    for (const c of CHAPTERS) map.set(c.id, []);
    demoFiles.forEach((f, i) => map.get(f.chapterId)?.push(i));
    return map;
  }, []);

  const chapterStats = useMemo(() => {
    const out = new Map<ChapterId, { added: number; removed: number; reviewed: number; total: number }>();
    for (const c of CHAPTERS) {
      const indexes = chapterFiles.get(c.id) ?? [];
      out.set(c.id, {
        added: indexes.reduce((n, i) => n + stats[i].added, 0),
        removed: indexes.reduce((n, i) => n + stats[i].removed, 0),
        reviewed: indexes.filter((i) => isReviewed(i)).length,
        total: indexes.length,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterFiles, stats, overrides, viewed]);

  const noiseCount = chapterFiles.get('noise')?.length ?? 0;

  const visibleIndexes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return demoFiles
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => {
        if (foldNoise && f.risk === 'noise') return false;
        return q === '' || f.path.toLowerCase().includes(q);
      })
      .map(({ i }) => i);
  }, [filter, foldNoise]);

  const folderTree = useMemo(() => {
    const groups: { dir: string; indexes: number[] }[] = [];
    const byDir = new Map<string, number[]>();
    for (const i of visibleIndexes) {
      const { dir } = splitPath(demoFiles[i].path);
      let list = byDir.get(dir);
      if (!list) {
        list = [];
        byDir.set(dir, list);
        groups.push({ dir, indexes: list });
      }
      list.push(i);
    }
    return groups;
  }, [visibleIndexes]);

  const rowRefs = useRef(new Map<number, HTMLButtonElement>());

  useEffect(() => {
    rowRefs.current.get(fileIndex)?.scrollIntoView({ block: 'nearest' });
  }, [fileIndex]);

  const selectFile = (i: number) => {
    setFileIndex(i);
    setComposer(null);
  };

  const navOrder = useMemo(() => {
    if (altitude === 'files') return visibleIndexes;
    const order: number[] = [];
    for (const c of CHAPTERS) {
      for (const i of chapterFiles.get(c.id) ?? []) {
        if (foldNoise && demoFiles[i].risk === 'noise') continue;
        order.push(i);
      }
    }
    return order;
  }, [altitude, visibleIndexes, chapterFiles, foldNoise]);

  const stepFile = (delta: number) => {
    if (navOrder.length === 0) return;
    const pos = navOrder.indexOf(fileIndex);
    const nextPos = pos < 0 ? 0 : (pos + delta + navOrder.length) % navOrder.length;
    selectFile(navOrder[nextPos]);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'j' || event.key === 'ArrowDown') {
        event.preventDefault();
        stepFile(1);
      } else if (event.key === 'k' || event.key === 'ArrowUp') {
        event.preventDefault();
        stepFile(-1);
      } else if (event.key === '[') {
        setSidebarOpen((open) => !open);
      } else if (event.key === 'Escape' && payloadOpen) {
        setPayloadOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const recordDecision = (i: number, hunkIndex: number, action: 'accept' | 'reject') => {
    setDecisions((prev) => ({ ...prev, [`${i}:${hunkIndex}`]: action }));
  };

  const actOnHunk = (hunkIndex: number, action: 'accept' | 'reject') => {
    setOverrides((prev) => ({
      ...prev,
      [fileIndex]: diffAcceptRejectHunk(prev[fileIndex] ?? baseDiffs[fileIndex], hunkIndex, action),
    }));
    recordDecision(fileIndex, hunkIndex, action);
  };

  const acceptAll = () => {
    setOverrides((prev) => {
      const current = prev[fileIndex] ?? baseDiffs[fileIndex];
      return {
        ...prev,
        [fileIndex]: current.hunks.reduce(
          (acc, hunk, hunkIndex) =>
            hunkIsUnresolved(hunk) ? diffAcceptRejectHunk(acc, hunkIndex, 'accept') : acc,
          current,
        ),
      };
    });
    hunks.forEach((hunk, hunkIndex) => {
      if (hunkIsUnresolved(hunk)) recordDecision(fileIndex, hunkIndex, 'accept');
    });
  };

  const reset = () => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[fileIndex];
      return next;
    });
    setDecisions((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${fileIndex}:`)) delete next[key];
      }
      return next;
    });
  };

  const switchTheme = (next: ThemeType) => {
    setNoTransitions(true);
    setThemeType(next);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setNoTransitions(false));
    });
  };

  const saveNote = (body: string) => {
    if (!composer || body.trim().length === 0) {
      setComposer(null);
      return;
    }
    const note: Note = {
      side: composer.side,
      lineNumber: composer.lineNumber,
      metadata: { author: 'you', kind: 'user', body: body.trim() },
    };
    setAnnotationsByFile((prev) => ({
      ...prev,
      [fileIndex]: [...(prev[fileIndex] ?? []), note],
    }));
    setComposer(null);
  };

  const removeNote = (target: Note) => {
    setAnnotationsByFile((prev) => {
      const next: Record<number, Note[]> = {};
      for (const [key, list] of Object.entries(prev)) {
        next[Number(key)] = list.filter((n) => n !== target);
      }
      return next;
    });
  };

  const notes = annotationsByFile[fileIndex] ?? [];
  const annotations: Note[] = [
    ...notes,
    ...(composer
      ? [
          {
            side: composer.side,
            lineNumber: composer.lineNumber,
            metadata: { author: '', body: '', kind: 'composer' as const },
          },
        ]
      : []),
  ];

  const payload = useMemo(() => {
    const acceptedHunks: { path: string; hunk: number }[] = [];
    const rejectedHunks: { path: string; hunk: number }[] = [];
    for (const [key, action] of Object.entries(decisions).sort()) {
      const [fileStr, hunkStr] = key.split(':');
      const entry = { path: demoFiles[Number(fileStr)].path, hunk: Number(hunkStr) + 1 };
      if (action === 'accept') acceptedHunks.push(entry);
      else rejectedHunks.push(entry);
    }
    const comments = Object.entries(annotationsByFile).flatMap(([fileStr, list]) =>
      list
        .filter((n) => n.metadata?.kind === 'user')
        .map((n) => ({
          path: demoFiles[Number(fileStr)].path,
          side: n.side,
          line: n.lineNumber,
          body: n.metadata?.body ?? '',
        })),
    );
    const summary = `${acceptedHunks.length} hunk${acceptedHunks.length === 1 ? '' : 's'} accepted, ${rejectedHunks.length} rejected, ${comments.length} inline comment${comments.length === 1 ? '' : 's'} across ${demoFiles.length} files`;
    return { summary, acceptedHunks, rejectedHunks, comments };
  }, [decisions, annotationsByFile]);

  const decisionCount =
    Object.keys(decisions).length +
    Object.values(annotationsByFile).flat().filter((n) => n.metadata?.kind === 'user').length;

  const copyPayload = () => {
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const selectChapter = (chapterId: ChapterId) => {
    if (chapterId === 'noise' && foldNoise) {
      setFoldNoise(false);
      setExpandedChapters((prev) => ({ ...prev, noise: true }));
      return;
    }
    const expanding = !expandedChapters[chapterId];
    setExpandedChapters((prev) => ({ ...prev, [chapterId]: expanding }));
    if (expanding) {
      const indexes = chapterFiles.get(chapterId) ?? [];
      if (!indexes.includes(fileIndex) && indexes.length > 0) {
        selectFile(indexes[0]);
      }
    }
  };

  const { dir: activeDir, base: activeBase } = splitPath(demoFiles[fileIndex].path);
  const filtering = filter.trim() !== '';

  const renderFileRow = (i: number, indent: boolean) => {
    const { base } = splitPath(demoFiles[i].path);
    const status = statusOf(demoFiles[i]);
    return (
      <button
        key={i}
        ref={(el) => {
          if (el) rowRefs.current.set(i, el);
          else rowRefs.current.delete(i);
        }}
        className={`file-row${i === fileIndex ? ' active' : ''}${indent ? ' chapter-indent' : ''}`}
        title={demoFiles[i].path}
        onClick={() => selectFile(i)}
      >
        <span className={`status-badge status-${status.toLowerCase()}`}>{status}</span>
        <span className="file-name">{base}</span>
        <span className="file-stats">
          <span className="stat-add">+{stats[i].added}</span>{' '}
          <span className="stat-remove">−{stats[i].removed}</span>
        </span>
        {isReviewed(i) && (
          <span className="row-check" aria-label="Reviewed">
            ✓
          </span>
        )}
      </button>
    );
  };

  const renderHunkControls = () => (
    <span className="hunk-controls">
      {hunks.map((hunk, i) =>
        unresolved[i] ? (
          <span key={i} className="hunk-control">
            <span className="hunk-control-label">H{i + 1}</span>
            <button className="hunk-accept" aria-label={`Accept hunk ${i + 1}`} title={`Accept hunk ${i + 1}`} onClick={() => actOnHunk(i, 'accept')}>
              ✓
            </button>
            <button className="hunk-reject" aria-label={`Reject hunk ${i + 1}`} title={`Reject hunk ${i + 1}`} onClick={() => actOnHunk(i, 'reject')}>
              ✕
            </button>
          </span>
        ) : (
          <span key={i} className="hunk-control resolved">
            <span className="hunk-control-label">H{i + 1}</span>
            <span className="hunk-done" aria-hidden>
              ✓
            </span>
          </span>
        ),
      )}
      {remainingCount > 1 && (
        <button className="quiet-button accept-all" onClick={acceptAll}>
          Accept all
        </button>
      )}
      <button
        className={`quiet-button${viewed[fileIndex] ? ' active' : ''}`}
        aria-pressed={viewed[fileIndex] === true}
        onClick={() => setViewed((prev) => ({ ...prev, [fileIndex]: !prev[fileIndex] }))}
      >
        Viewed
      </button>
      {dirty && (
        <button className="quiet-button" onClick={reset}>
          Reset
        </button>
      )}
    </span>
  );

  return (
    <div className={`app theme-${themeType}${noTransitions ? ' no-transitions' : ''}`}>
      {sidebarOpen && (
        <aside className="sidebar">
          <div className="sidebar-header">
            <div className="altitude-tabs" role="group" aria-label="Altitude">
              {(['chapters', 'files'] as const).map((a) => (
                <button key={a} className={`altitude-tab${a === altitude ? ' active' : ''}`} onClick={() => setAltitude(a)}>
                  {a === 'chapters' ? 'Chapters' : 'Files'}
                </button>
              ))}
              <span className="reviewed-count">{reviewedCount}/{demoFiles.length}</span>
            </div>
            {altitude === 'files' && (
              <>
                <input
                  className="filter-input"
                  placeholder="Filter files…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <button
                  className={`quiet-button fold-toggle${foldNoise ? ' active' : ''}`}
                  aria-pressed={foldNoise}
                  onClick={() => setFoldNoise(!foldNoise)}
                >
                  Fold noise ({noiseCount})
                </button>
              </>
            )}
          </div>
          <nav className="file-tree">
            {altitude === 'chapters' ? (
              <>
                {CHAPTERS.map((chapter) => {
                  if (chapter.id === 'noise' && foldNoise) {
                    return (
                      <button key={chapter.id} className="noise-fold-row" onClick={() => selectChapter('noise')}>
                        <span className="noise-fold-label">{noiseCount} routine files folded</span>
                        <span className="noise-fold-show">Show</span>
                      </button>
                    );
                  }
                  const cs = chapterStats.get(chapter.id)!;
                  const expanded = expandedChapters[chapter.id];
                  const indexes = chapterFiles.get(chapter.id) ?? [];
                  return (
                    <div key={chapter.id} className="chapter">
                      <button
                        className={`chapter-row${expanded ? ' expanded' : ''}`}
                        onClick={() => selectChapter(chapter.id)}
                      >
                        {chapter.risk === 'critical' && <span className="critical-dot" aria-label="Critical risk" />}
                        <span className="chapter-title">{chapter.title}</span>
                        <span className="chapter-progress">
                          {cs.reviewed}/{cs.total}
                        </span>
                      </button>
                      {expanded && indexes.map((i) => renderFileRow(i, true))}
                    </div>
                  );
                })}
              </>
            ) : (
              <>
                {folderTree.map(({ dir, indexes }) => {
                  const collapsed = !filtering && collapsedFolders[dir] === true;
                  return (
                    <div key={dir} className="folder">
                      <button
                        className="folder-row"
                        onClick={() => setCollapsedFolders((prev) => ({ ...prev, [dir]: !(prev[dir] === true) }))}
                      >
                        <span className={`folder-chevron${collapsed ? ' collapsed' : ''}`} aria-hidden>
                          ▾
                        </span>
                        <span className="folder-name">{dir}</span>
                        <span className="folder-count">{indexes.length}</span>
                      </button>
                      {!collapsed && indexes.map((i) => renderFileRow(i, false))}
                    </div>
                  );
                })}
                {folderTree.length === 0 && <div className="tree-empty">No files match.</div>}
                {foldNoise && noiseCount > 0 && (
                  <button className="noise-fold-row" onClick={() => setFoldNoise(false)}>
                    <span className="noise-fold-label">{noiseCount} routine files folded</span>
                    <span className="noise-fold-show">Show</span>
                  </button>
                )}
              </>
            )}
          </nav>
        </aside>
      )}

      <main className="main-pane">
        <header className="topbar">
          <button
            className="icon-button"
            aria-label="Toggle sidebar"
            title="Toggle sidebar ([)"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            ☰
          </button>
          <span className="crumb" title={demoFiles[fileIndex].path}>
            <span className="crumb-dir">{activeDir}</span>
            <span className="crumb-base">{activeBase}</span>
          </span>
          <span className="file-stats topbar-stats">
            <span className="stat-add">+{stats[fileIndex].added}</span>{' '}
            <span className="stat-remove">−{stats[fileIndex].removed}</span>
          </span>
          <button className="icon-button" aria-label="Previous file" title="Previous file (k)" onClick={() => stepFile(-1)}>
            ↑
          </button>
          <button className="icon-button" aria-label="Next file" title="Next file (j)" onClick={() => stepFile(1)}>
            ↓
          </button>
          <div className="controls">
            <button className="quiet-button" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
              {wrap ? 'No wrap' : 'Wrap'}
            </button>
            <button className="quiet-button" onClick={() => switchTheme(themeType === 'dark' ? 'light' : 'dark')}>
              {themeType === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button className="review-button" onClick={() => setPayloadOpen(!payloadOpen)}>
              Review{decisionCount > 0 ? ` · ${decisionCount}` : ''}
            </button>
          </div>
        </header>

        <div className="summary-strip">
          <span className="intent-text">
            {demoFiles[fileIndex].intent}
            <span className="entity-list">
              {'  '}
              {demoFiles[fileIndex].entities.map((entity) => entity.name.replace(/^(fn|type|component|interface|hook|suite|config) /, '')).join(' · ')}
            </span>
          </span>
          {renderHunkControls()}
        </div>

        <div className="diff-scroll">
          <FileDiff<NoteMetadata, undefined>
            fileDiff={fileDiff}
            lineAnnotations={annotations}
            renderAnnotation={(annotation) => {
              if (annotation.metadata?.kind === 'composer') {
                return (
                  <div className="composer">
                    <input
                      autoFocus
                      className="composer-input"
                      placeholder="Write a review note…"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') saveNote(event.currentTarget.value);
                        if (event.key === 'Escape') setComposer(null);
                      }}
                      onBlur={(event) => {
                        if (event.currentTarget.value.trim().length > 0) {
                          saveNote(event.currentTarget.value);
                        }
                      }}
                    />
                    <span className="composer-hint">Enter to save · Esc to cancel</span>
                  </div>
                );
              }
              const note = notes.find(
                (n) =>
                  n.side === annotation.side &&
                  n.lineNumber === annotation.lineNumber &&
                  n.metadata?.body === annotation.metadata?.body,
              );
              return (
                <div className={`note note-${annotation.metadata?.kind ?? 'user'}`}>
                  <div className="note-header">
                    <span className="note-author">{annotation.metadata?.author}</span>
                    {annotation.metadata?.kind === 'user' && note && (
                      <button className="note-dismiss" aria-label="Remove note" onClick={() => removeNote(note)}>
                        ×
                      </button>
                    )}
                  </div>
                  <div className="note-body">{annotation.metadata?.body}</div>
                </div>
              );
            }}
            options={{
              diffStyle: 'unified',
              lineDiffType: 'char',
              overflow: wrap ? 'wrap' : 'scroll',
              themeType,
              theme: { dark: 'pierre-dark', light: 'pierre-light' },
              hunkSeparators: 'line-info',
              expandUnchanged: true,
              onLineClick: (props) => {
                if (props.lineType === 'context') return;
                setComposer({ side: props.annotationSide, lineNumber: props.lineNumber });
              },
            }}
          />
        </div>
      </main>

      {payloadOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setPayloadOpen(false)} />
          <aside className="payload-drawer">
            <div className="drawer-header">
              <span className="drawer-title">Agent review payload</span>
              <button className="copy-button" onClick={copyPayload}>
                {copied ? 'Copied ✓' : 'Copy JSON'}
              </button>
              <button className="icon-button" aria-label="Close payload" onClick={() => setPayloadOpen(false)}>
                ×
              </button>
            </div>
            <pre className="payload-json">{JSON.stringify(payload, null, 2)}</pre>
          </aside>
        </>
      )}
    </div>
  );
}
