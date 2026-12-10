import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(THIS_DIR, '../../../scripts/arc.mjs');
const PRE_COMMIT_HOOK = path.resolve(THIS_DIR, '../../../../.githooks/pre-commit');

interface LockRow {
  path: string;
  repoRel: string;
  arc: string;
  since: string;
  reason: string;
  rawLine: string;
}

interface IoOpts {
  root?: string;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
  today?: string;
}

interface ArcScript {
  normalizeLockPath(rawPath: string): string;
  toRepoRelPath(rawPath: string): string;
  pathsEqual(a: string, b: string): boolean;
  pathsOverlap(a: string, b: string): boolean;
  parseArcParameters(arcMd: string): {
    ownedPaths: string[];
    sharedPaths: string[];
    checkCommand: string;
  };
  parseProgress(progressMd: string): {
    state: string;
    isClosed: boolean;
    currentMilestone: string;
    nextAction: string;
    nextActionHeadingCount: number;
  };
  parseLocks(locksMd: string): LockRow[];
  addLockRow(
    locksMd: string,
    row: { path: string; arc: string; since: string; reason: string }
  ): string;
  removeLockRow(locksMd: string, arc: string, lockPath: string): string | null;
  countLines(text: string): number;
  evaluateCap(input: { relPath: string; content: string; headContent: string | null }): {
    ok: boolean;
    messages: string[];
  };
  parsePorcelainZ(buf: Buffer | string): Array<{ status: string; path: string; origPath?: string }>;
  isPathInScope(repoRelPath: string, scopeRepoRels: string[]): boolean;
  formatCommitMessage(message: string, agent: string): string;
  rewriteMovedMarkdown(content: string, arc: string, movedMap: Record<string, string>): string;
  runStatus(args: string[], opts?: IoOpts): number;
  runLock(args: string[], opts?: IoOpts): number;
  runUnlock(args: string[], opts?: IoOpts): number;
  runCheckCaps(args: string[], opts?: IoOpts): number;
  runCommit(args: string[], opts?: IoOpts): number;
  runArchive(args: string[], opts?: IoOpts): number;
}

let script: ArcScript;
const tempDirs: string[] = [];

beforeAll(async () => {
  script = (await import(/* @vite-ignore */ pathToFileURL(SCRIPT).href)) as ArcScript;
});

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  }
  return r.stdout;
}

function writeText(absPath: string, content: string): void {
  mkdirSync(path.dirname(absPath), { recursive: true });
  writeFileSync(absPath, content, 'utf8');
}

function makeTempRepo(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'hrifa-arc-cli-'));
  tempDirs.push(root);
  git(root, ['init']);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test User']);

  writeText(
    path.join(root, 'shell/arcs/LOCKS.md'),
    [
      '# LOCKS',
      '',
      '## Active locks',
      '| Path | Arc | Since | Reason |',
      '| ---- | --- | ----- | ------ |',
      '',
    ].join('\n')
  );
  writeText(path.join(root, 'shell/DECISIONS.md'), '# DECISIONS\n');
  writeText(path.join(root, 'shell/BACKLOG.md'), '# BACKLOG\n');
  writeText(path.join(root, 'shell/package.json'), '{"name":"hrifa"}\n');
  writeText(path.join(root, 'shell/src/theme/tokens.ts'), 'export const token = 1;\n');
  writeText(path.join(root, '.githooks/pre-commit'), '#!/bin/sh\nexit 0\n');

  writeText(
    path.join(root, 'shell/arcs/alpha/ARC.md'),
    [
      '# ARC: Alpha',
      '',
      '## Parameters',
      '- Owned paths: `arcs/alpha/`, `src/alpha/`.',
      '- Shared paths it may touch: `package.json`, `../.githooks/pre-commit`.',
      '- Check command: `corepack yarn check:alpha`.',
      '',
    ].join('\n')
  );
  writeText(
    path.join(root, 'shell/arcs/alpha/PROGRESS.md'),
    [
      '# PROGRESS',
      '',
      '## Status',
      '- Arc: alpha',
      '- State: Active (M1)',
      '',
      '## Next action',
      'Implement M1.',
      '',
    ].join('\n')
  );
  writeText(path.join(root, 'shell/arcs/alpha/DIGEST.md'), '# DIGEST\n\n- Alpha summary.\n');

  writeText(
    path.join(root, 'shell/arcs/closed-arc/ARC.md'),
    ['# ARC: Closed', '', '## Parameters', '- Owned paths: `src/closed/`.', ''].join('\n')
  );
  writeText(
    path.join(root, 'shell/arcs/closed-arc/PROGRESS.md'),
    [
      '# PROGRESS',
      '',
      '## Status',
      '- State: **Closed.** Human approved.',
      '',
      '## Next action',
      'None.',
      '',
    ].join('\n')
  );

  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'init']);
  return root;
}

function captureIo(root: string, today = '2026-12-08') {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    opts: {
      root,
      today,
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
    },
  };
}

describe('pure helpers', () => {
  it('normalizes lock paths and converts to repo-relative paths', () => {
    expect(script.normalizeLockPath('./src/theme/')).toBe('src/theme/');
    expect(script.normalizeLockPath('shell/package.json')).toBe('package.json');
    expect(script.normalizeLockPath('..\\.githooks\\pre-commit')).toBe('../.githooks/pre-commit');
    expect(script.toRepoRelPath('package.json')).toBe('shell/package.json');
    expect(script.toRepoRelPath('../.githooks/pre-commit')).toBe('.githooks/pre-commit');
    expect(() => script.normalizeLockPath('../../outside')).toThrow();
    expect(() => script.normalizeLockPath('shell/')).toThrow();
    expect(() => script.normalizeLockPath('shell')).toThrow();
    expect(() => script.normalizeLockPath('C:\\foo\\bar.ts')).toThrow();
    expect(() => script.normalizeLockPath('d:/bar.ts')).toThrow();
    expect(() => script.normalizeLockPath('\\\\server\\share\\file.ts')).toThrow();
    expect(() => script.normalizeLockPath('//server/share/file.ts')).toThrow();
  });

  it('formats commit messages with case-sensitive Agent trailer matching commit-msg hook', () => {
    expect(script.formatCommitMessage('feat: ok', 'antigravity')).toBe(
      'feat: ok\n\nAgent: antigravity'
    );
    expect(script.formatCommitMessage('feat: ok\n\nagent: foo', 'antigravity')).toBe(
      'feat: ok\n\nagent: foo\n\nAgent: antigravity'
    );
    expect(script.formatCommitMessage('feat: ok\n\nAgent:foo', 'antigravity')).toBe(
      'feat: ok\n\nAgent:foo\n\nAgent: antigravity'
    );
    expect(script.formatCommitMessage('feat: ok\n\nAgent: claude-code', 'antigravity')).toBe(
      'feat: ok\n\nAgent: claude-code'
    );
  });

  it('detects exact and ancestor/descendant path overlaps without sibling false positives', () => {
    expect(script.pathsOverlap('shell/src/theme', 'shell/src/theme/')).toBe(true);
    expect(script.pathsOverlap('shell/src/theme/', 'shell/src/theme/tokens.ts')).toBe(true);
    expect(script.pathsOverlap('shell/src/theme/tokens.ts', 'shell/src/theme')).toBe(true);
    expect(script.pathsOverlap('shell/src/theme', 'shell/src/themes')).toBe(false);
  });

  it('parses ARC.md parameters and PROGRESS.md state/Next action', () => {
    const arcMd = [
      '- Owned paths: `arcs/workflow-v2/`, `scripts/arc.mjs`, `src/lib/core/arcCli.test.ts`.',
      '- Shared paths it may touch: `package.json`, `../.githooks/pre-commit`, `src/components/` (shared).',
      '- Check command: `corepack yarn check:workflow-v2` (end of arc).',
    ].join('\n');
    expect(script.parseArcParameters(arcMd)).toEqual({
      ownedPaths: ['arcs/workflow-v2/', 'scripts/arc.mjs', 'src/lib/core/arcCli.test.ts'],
      sharedPaths: ['package.json', '../.githooks/pre-commit', 'src/components/'],
      checkCommand: '`corepack yarn check:workflow-v2` (end of arc).',
    });

    const closed = script.parseProgress('- State: **Closed.** Done.\n\n## Next action\nNone.\n');
    expect(closed.isClosed).toBe(true);
    expect(closed.nextActionHeadingCount).toBe(1);
    expect(closed.nextAction).toBe('None.');

    const twoNext = script.parseProgress('## Next action\nA\n## Next action\nB\n');
    expect(twoNext.isClosed).toBe(false);
    expect(twoNext.nextActionHeadingCount).toBe(2);
  });

  it('parses real-world ARC.md formats (bolding, parentheticals, semicolons, sub-bullets)', () => {
    const intervalPlacement = [
      '- **Owned paths:** `src/lib/consonance/` (new: pure TS), `src/lib/interval-placement/` (new), `arcs/interval-placement/`.',
      '- **Shared paths it may touch** (row in `arcs/LOCKS.md`): `package.json` (Setup); `src/Router.tsx` (M3).',
      '- **Check command:** `corepack yarn check:interval-placement`.',
    ].join('\n');
    expect(script.parseArcParameters(intervalPlacement)).toEqual({
      ownedPaths: [
        'src/lib/consonance/',
        'src/lib/interval-placement/',
        'arcs/interval-placement/',
      ],
      sharedPaths: ['package.json', 'src/Router.tsx'],
      checkCommand: '`corepack yarn check:interval-placement`.',
    });

    const pitchOutput = [
      '- Owned paths: `arcs/pitch-output/`, `src/lib/pitch-output/` (code, tests, `README.md`).',
      '- Shared paths it may touch (each needs a `LOCKS.md` row):',
      '  - `src/pages/composition-workbench/audio/` (`types.ts`) and `PerformanceEvent`s: `dataBlocks/auditionPlans.ts`',
      "  - The lab's `Send.tsx` and `sendMode.ts` are NOT touched: internal only",
      '  - `package.json` (script only), `DECISIONS.md`',
    ].join('\n');
    expect(script.parseArcParameters(pitchOutput)).toEqual({
      ownedPaths: ['arcs/pitch-output/', 'src/lib/pitch-output/'],
      sharedPaths: [
        'src/pages/composition-workbench/audio/',
        'dataBlocks/auditionPlans.ts',
        'package.json',
        'DECISIONS.md',
      ],
      checkCommand: '',
    });

    const ratioRhythm = [
      '- Owned paths: `src/lib/ratio-rhythm/`, `arcs/ratio-rhythm/`; outside `shell/`: `research/ji-z-partners/data/` and `research/ji-z-partners/catalog.py` (D1).',
    ].join('\n');
    expect(script.parseArcParameters(ratioRhythm).ownedPaths).toEqual([
      'src/lib/ratio-rhythm/',
      'arcs/ratio-rhythm/',
      'research/ji-z-partners/data/',
      'research/ji-z-partners/catalog.py',
    ]);

    const testSpeed = [
      '- Owned paths: `arcs/test-speed/`.',
      '- Shared paths it may touch (lock per milestone):',
      '  - `vite.config.mjs`, `vitest.setup.mjs` (M1)',
      '  - `src/pages/composition-workbench/components/{ScenePanels,ScenePanels.redraw}.test.tsx` (M3)',
      "  - Workbench UI `.test.tsx` files migrating off `vi.mock('./audio/AudioEngineProvider')`",
    ].join('\n');
    expect(script.parseArcParameters(testSpeed)).toEqual({
      ownedPaths: ['arcs/test-speed/'],
      sharedPaths: [
        'vite.config.mjs',
        'vitest.setup.mjs',
        'src/pages/composition-workbench/components/{ScenePanels,ScenePanels.redraw}.test.tsx',
      ],
      checkCommand: '',
    });
  });

  it('evaluates caps, ratchet, and PROGRESS.md Next action structure', () => {
    const okProgress = Array.from({ length: 50 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    expect(
      script.evaluateCap({
        relPath: 'shell/arcs/a/PROGRESS.md',
        content: okProgress,
        headContent: null,
      }).ok
    ).toBe(true);

    const zeroNext = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n');
    expect(
      script.evaluateCap({
        relPath: 'shell/arcs/a/PROGRESS.md',
        content: zeroNext,
        headContent: zeroNext,
      }).ok
    ).toBe(false);

    const headOver = Array.from({ length: 82 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    const shrunk = Array.from({ length: 80 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    const grown = Array.from({ length: 83 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');

    expect(
      script.evaluateCap({
        relPath: 'shell/arcs/a/PROGRESS.md',
        content: shrunk,
        headContent: headOver,
      }).ok
    ).toBe(true);
    expect(
      script.evaluateCap({
        relPath: 'shell/arcs/a/PROGRESS.md',
        content: grown,
        headContent: headOver,
      }).ok
    ).toBe(false);
  });

  it('parses porcelain -z including renames and spaces', () => {
    const raw =
      ' M shell/my file.ts\0R  shell/new name.ts\0shell/old name.ts\0?? shell/untracked.ts\0';
    expect(script.parsePorcelainZ(raw)).toEqual([
      { status: ' M', path: 'shell/my file.ts' },
      { status: 'R ', path: 'shell/new name.ts', origPath: 'shell/old name.ts' },
      { status: '??', path: 'shell/untracked.ts' },
    ]);
  });

  it('rewrites moved markdown links without double-prefixing old/', () => {
    const input = [
      'See ARC.md, `./PROGRESS.md`, and `arcs/alpha/DIGEST.md`.',
      'Keep old/ARC.prior.md and old/ARC.md and arcs/other/ARC.md intact.',
    ].join('\n');
    const out = script.rewriteMovedMarkdown(input, 'alpha', {
      'ARC.md': 'old/ARC.m1.md',
      'PROGRESS.md': 'old/PROGRESS.m1.md',
      'DIGEST.md': 'old/DIGEST.m1.md',
    });
    expect(out).toBe(
      [
        'See old/ARC.m1.md, `./old/PROGRESS.m1.md`, and `arcs/alpha/old/DIGEST.m1.md`.',
        'Keep old/ARC.prior.md and old/ARC.md and arcs/other/ARC.md intact.',
      ].join('\n')
    );
  });
});

describe('temp-git-repo integration', () => {
  it('status lists active arcs excluding closed arcs, and prints detailed view for one arc', () => {
    const root = makeTempRepo();
    const summaryIo = captureIo(root);
    expect(script.runStatus([], summaryIo.opts)).toBe(0);
    const summary = summaryIo.out.join('\n');
    expect(summary).toContain('alpha: Active (M1)');
    expect(summary).not.toContain('closed-arc');

    const detailIo = captureIo(root);
    expect(script.runStatus(['alpha'], detailIo.opts)).toBe(0);
    const detail = detailIo.out.join('\n');
    expect(detail).toContain('Owned paths: arcs/alpha/, src/alpha/');
    expect(detail).toContain('Next action: Implement M1.');
  });

  it('lock/unlock enforce collisions, idempotency, closed-arc allowance, and dirty-path refusal', () => {
    const root = makeTempRepo();
    writeText(
      path.join(root, 'shell/arcs/beta/ARC.md'),
      ['# ARC: Beta', '', '## Parameters', '- Owned paths: `src/beta/`.', ''].join('\n')
    );
    writeText(
      path.join(root, 'shell/arcs/beta/PROGRESS.md'),
      ['# PROGRESS', '', '- State: Active', '', '## Next action', 'Work.', ''].join('\n')
    );

    const io1 = captureIo(root);
    expect(script.runLock(['alpha', 'src/theme/', '--reason', 'palette work'], io1.opts)).toBe(0);
    expect(readFileSync(path.join(root, 'shell/arcs/LOCKS.md'), 'utf8')).toContain(
      '| src/theme/ | alpha | 2026-12-08 | palette work |'
    );

    // Idempotent re-lock by same arc
    const ioIdem = captureIo(root);
    expect(script.runLock(['alpha', './src/theme', '--reason', 'palette work'], ioIdem.opts)).toBe(
      0
    );

    // Overlapping lock for the same arc (non-exact) must be refused
    const ioSameArcOverlap = captureIo(root);
    expect(
      script.runLock(
        ['alpha', 'src/theme/tokens.ts', '--reason', 'narrower lock'],
        ioSameArcOverlap.opts
      )
    ).toBe(1);
    expect(ioSameArcOverlap.err.join('\n')).toContain('overlapping lock already held by "alpha"');

    // Missing --reason returns usage error (exit 2) without mis-slicing positional args
    expect(script.runLock(['alpha', 'package.json'], captureIo(root).opts)).toBe(2);

    // Overlap collision with another arc's lock
    const ioLockCollide = captureIo(root);
    expect(
      script.runLock(['beta', 'src/theme/tokens.ts', '--reason', 'edit token'], ioLockCollide.opts)
    ).toBe(1);
    expect(ioLockCollide.err.join('\n')).toContain('collision');

    // Overlap collision with another active arc's owned path
    const ioOwnedCollide = captureIo(root);
    expect(
      script.runLock(['alpha', 'src/beta/file.ts', '--reason', 'steal'], ioOwnedCollide.opts)
    ).toBe(1);
    expect(ioOwnedCollide.err.join('\n')).toContain('overlaps "beta" owned path');

    // Closed arc's former owned path is allowed
    const ioClosedOk = captureIo(root);
    expect(
      script.runLock(['alpha', 'src/closed/file.ts', '--reason', 'reuse'], ioClosedOk.opts)
    ).toBe(0);

    // Dirty unlock must be refused
    writeText(path.join(root, 'shell/src/theme/tokens.ts'), 'export const token = 2;\n');
    const ioDirtyUnlock = captureIo(root);
    expect(script.runUnlock(['alpha', 'src/theme/'], ioDirtyUnlock.opts)).toBe(1);
    expect(ioDirtyUnlock.err.join('\n')).toContain('dirty');

    // Clean unlock succeeds
    git(root, ['checkout', '--', 'shell/src/theme/tokens.ts']);
    const ioCleanUnlock = captureIo(root);
    expect(script.runUnlock(['alpha', 'src/theme'], ioCleanUnlock.opts)).toBe(0);
    expect(readFileSync(path.join(root, 'shell/arcs/LOCKS.md'), 'utf8')).not.toContain(
      'src/theme/'
    );
  });

  it('check-caps --check-staged enforces caps, ratchet, Next action count, old/, and MERGE_HEAD', () => {
    const root = makeTempRepo();

    // New over-cap PROGRESS.md staged -> fail
    const overLines = Array.from({ length: 76 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/PROGRESS.md'), `${overLines}\n`);
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const ioFail = captureIo(root);
    expect(script.runCheckCaps(['--check-staged'], ioFail.opts)).toBe(1);

    // Commit it with --no-verify to simulate legacy over-cap HEAD
    git(root, ['commit', '--no-verify', '-m', 'legacy over cap']);

    // Shrinking by 1 line (75 <= 76? Wait: 78->77 stays over 75 ceiling)
    const head78 = Array.from({ length: 78 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/PROGRESS.md'), `${head78}\n`);
    git(root, ['commit', '--no-verify', '-am', 'set HEAD to 78']);

    const shrink77 = Array.from({ length: 77 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/PROGRESS.md'), `${shrink77}\n`);
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const ioRatchetPass = captureIo(root);
    expect(script.runCheckCaps(['--check-staged'], ioRatchetPass.opts)).toBe(0);

    // Growing by 1 line above HEAD (79 > 78) -> fail
    const grow79 = Array.from({ length: 79 }, (_, i) =>
      i === 0 ? '## Next action' : `line ${i}`
    ).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/PROGRESS.md'), `${grow79}\n`);
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const ioRatchetFail = captureIo(root);
    expect(script.runCheckCaps(['--check-staged'], ioRatchetFail.opts)).toBe(1);

    // old/ is ignored even if > 200 lines
    const bigOld = Array.from({ length: 220 }, (_, i) => `old ${i}`).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/old/PROGRESS.m0.md'), `${bigOld}\n`);
    git(root, ['reset', 'HEAD', 'shell/arcs/alpha/PROGRESS.md']);
    git(root, ['checkout', '--', 'shell/arcs/alpha/PROGRESS.md']);
    git(root, ['add', 'shell/arcs/alpha/old/PROGRESS.m0.md']);
    const ioOld = captureIo(root);
    expect(script.runCheckCaps(['--check-staged'], ioOld.opts)).toBe(0);

    // MERGE_HEAD skips check-caps
    writeText(path.join(root, 'shell/arcs/alpha/PROGRESS.md'), `${grow79}\n`);
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const gitDir = git(root, ['rev-parse', '--git-dir']).trim();
    writeText(path.resolve(root, gitDir, 'MERGE_HEAD'), '0'.repeat(40));
    const ioMerge = captureIo(root);
    expect(script.runCheckCaps(['--check-staged'], ioMerge.opts)).toBe(0);
    expect(ioMerge.out.join('\n')).toContain('MERGE_HEAD');

    // Rename (git mv) of over-cap file into ARC.md is caught by --diff-filter=ACMR
    rmSync(path.resolve(root, gitDir, 'MERGE_HEAD'));
    git(root, ['reset', 'HEAD', 'shell/arcs/alpha/PROGRESS.md']);
    git(root, ['checkout', '--', 'shell/arcs/alpha/PROGRESS.md']);
    const overArc = Array.from({ length: 185 }, (_, i) => `line ${i}`).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/DRAFT.md'), `${overArc}\n`);
    git(root, ['add', 'shell/arcs/alpha/DRAFT.md']);
    git(root, ['commit', '--no-verify', '-m', 'add draft']);
    git(root, ['mv', '-f', 'shell/arcs/alpha/DRAFT.md', 'shell/arcs/alpha/ARC.md']);
    const ioRenameFail = captureIo(root);
    expect(script.runCheckCaps(['--check-staged'], ioRenameFail.opts)).toBe(1);
    expect(ioRenameFail.err.join('\n')).toContain('exceeds ceiling 180');
  });

  it('check-caps checks working-tree files for a specific arc or all arcs', () => {
    const root = makeTempRepo();
    expect(script.runCheckCaps(['alpha'], captureIo(root).opts)).toBe(0);
    expect(script.runCheckCaps([], captureIo(root).opts)).toBe(0);

    const overArc = Array.from({ length: 185 }, (_, i) => `line ${i}`).join('\n');
    writeText(path.join(root, 'shell/arcs/alpha/ARC.md'), `${overArc}\n`);
    const ioFailOne = captureIo(root);
    expect(script.runCheckCaps(['alpha'], ioFailOne.opts)).toBe(1);
    expect(ioFailOne.err.join('\n')).toContain('exceeds ceiling 180');
    expect(script.runCheckCaps([], captureIo(root).opts)).toBe(1);
  });

  it('commit stages only in-scope files, skips stray edits, formats Agent, and auto-releases locks after exit 0', () => {
    const root = makeTempRepo();

    // Lock package.json for alpha
    expect(
      script.runLock(['alpha', 'package.json', '--reason', 'add script'], captureIo(root).opts)
    ).toBe(0);

    // Make in-scope edits (owned, held lock, domain backlog, arc doc) + out-of-scope stray edit
    writeText(path.join(root, 'shell/src/alpha/mod.ts'), 'export const a = 1;\n');
    writeText(path.join(root, 'shell/package.json'), '{"name":"hrifa","v":2}\n');
    writeText(path.join(root, 'shell/backlog/alpha.md'), '# Alpha backlog\n');
    writeText(path.join(root, 'shell/src/stray.ts'), 'export const stray = true;\n');

    // Dry run must leave git and LOCKS.md untouched
    const dryIo = captureIo(root);
    expect(
      script.runCommit(
        ['alpha', '-m', 'M1 alpha', '--agent', 'antigravity', '--dry-run'],
        dryIo.opts
      )
    ).toBe(0);
    expect(dryIo.out.join('\n')).toContain('Skipped (outside arc scope): shell/src/stray.ts');
    expect(dryIo.out.join('\n')).toContain('Agent: antigravity');
    expect(readFileSync(path.join(root, 'shell/arcs/LOCKS.md'), 'utf8')).toContain('package.json');

    // Real commit
    const commitIo = captureIo(root);
    expect(
      script.runCommit(['alpha', '-m', 'M1 alpha', '--agent', 'antigravity'], commitIo.opts)
    ).toBe(0);
    expect(commitIo.out.join('\n')).toContain('Released locks: package.json');

    // Verify stray file stayed uncommitted and untouched
    const statusAfter = git(root, ['status', '--porcelain', '-uall']);
    expect(statusAfter).toContain('shell/src/stray.ts');
    expect(statusAfter).not.toContain('shell/src/alpha/mod.ts');
    expect(statusAfter).not.toContain('shell/package.json');
    expect(statusAfter).not.toContain('shell/backlog/alpha.md');

    // Verify commit message includes Agent trailer
    const logMsg = git(root, ['log', '-1', '--pretty=%B']);
    expect(logMsg).toContain('Agent: antigravity');

    // Verify lock was removed from LOCKS.md after commit
    expect(readFileSync(path.join(root, 'shell/arcs/LOCKS.md'), 'utf8')).not.toContain(
      'package.json'
    );

    // Keep-locks flag retains lock
    expect(
      script.runLock(['alpha', '../.githooks/pre-commit', '--reason', 'hook'], captureIo(root).opts)
    ).toBe(0);
    writeText(path.join(root, '.githooks/pre-commit'), '#!/bin/sh\necho hi\n');
    const keepIo = captureIo(root);
    expect(
      script.runCommit(
        ['alpha', '-m', 'M2 hook', '--agent', 'claude-code', '--keep-locks'],
        keepIo.opts
      )
    ).toBe(0);
    expect(readFileSync(path.join(root, 'shell/arcs/LOCKS.md'), 'utf8')).toContain(
      '../.githooks/pre-commit'
    );
  });

  it('archive moves core + artifact files into old/ via git mv and rewrites basename links', () => {
    const root = makeTempRepo();
    writeText(
      path.join(root, 'shell/arcs/alpha/PROGRESS.md'),
      [
        '# PROGRESS',
        '- State: Closed',
        'See ARC.md, DIGEST.md, SCENARIOS.md, and old/ARC.prev.md.',
        '## Next action',
        'None.',
        '',
      ].join('\n')
    );
    writeText(path.join(root, 'shell/arcs/alpha/SCENARIOS.md'), '# Scenarios\n');
    git(root, ['add', 'shell/arcs/alpha/']);
    git(root, ['commit', '-m', 'prep archive']);

    // Invalid topic rejected
    expect(script.runArchive(['alpha', 'Bad_Topic'], captureIo(root).opts)).toBe(1);

    // Valid archive
    const arcIo = captureIo(root);
    expect(script.runArchive(['alpha', 'phase-1'], arcIo.opts)).toBe(0);
    expect(existsSync(path.join(root, 'shell/arcs/alpha/ARC.md'))).toBe(false);
    expect(existsSync(path.join(root, 'shell/arcs/alpha/old/ARC.phase-1.md'))).toBe(true);
    expect(existsSync(path.join(root, 'shell/arcs/alpha/old/PROGRESS.phase-1.md'))).toBe(true);
    expect(existsSync(path.join(root, 'shell/arcs/alpha/old/DIGEST.phase-1.md'))).toBe(true);
    expect(existsSync(path.join(root, 'shell/arcs/alpha/old/SCENARIOS.md'))).toBe(true);

    const movedProgress = readFileSync(
      path.join(root, 'shell/arcs/alpha/old/PROGRESS.phase-1.md'),
      'utf8'
    );
    expect(movedProgress).toContain('old/ARC.phase-1.md');
    expect(movedProgress).toContain('old/DIGEST.phase-1.md');
    expect(movedProgress).toContain('old/SCENARIOS.md');
    expect(movedProgress).toContain('old/ARC.prev.md');
    expect(movedProgress).not.toContain('old/old/');

    // Committing right after archive (with git mv renames) must succeed without git add exit 128
    const commitAfterArchive = captureIo(root);
    expect(
      script.runCommit(
        ['alpha', '-m', 'archive phase-1', '--agent', 'antigravity'],
        commitAfterArchive.opts
      )
    ).toBe(0);
    expect(git(root, ['status', '--porcelain', '-uall'])).toBe('');
  });

  it('commit succeeds with staged deletions (git rm) and skips git add when nothing on disk needs adding', () => {
    const root = makeTempRepo();
    writeText(path.join(root, 'shell/src/alpha/temp.ts'), 'export const t = 1;\n');
    git(root, ['add', 'shell/src/alpha/temp.ts']);
    git(root, ['commit', '-m', 'add temp']);

    git(root, ['rm', 'shell/src/alpha/temp.ts']);
    const rmIo = captureIo(root);
    expect(
      script.runCommit(['alpha', '-m', 'remove temp', '--agent', 'antigravity'], rmIo.opts)
    ).toBe(0);
    expect(git(root, ['status', '--porcelain', '-uall'])).toBe('');
  });

  it('rejects path-traversal or malformed arc names across subcommands', () => {
    const root = makeTempRepo();
    for (const badArc of ['../x', 'alpha/old', 'BadArc']) {
      expect(script.runStatus([badArc], captureIo(root).opts)).toBe(1);
      expect(script.runLock([badArc, 'package.json', '--reason', 'x'], captureIo(root).opts)).toBe(
        1
      );
      expect(script.runUnlock([badArc, 'package.json'], captureIo(root).opts)).toBe(1);
      expect(script.runCheckCaps([badArc], captureIo(root).opts)).toBe(1);
      expect(
        script.runCommit([badArc, '-m', 'msg', '--agent', 'antigravity'], captureIo(root).opts)
      ).toBe(1);
      expect(script.runArchive([badArc, 'phase-1'], captureIo(root).opts)).toBe(1);
    }
  });

  it('runs end-to-end as a CLI process via main-guard', () => {
    const root = makeTempRepo();
    const res = spawnSync(process.execPath, [SCRIPT, 'status'], {
      cwd: path.join(root, 'shell'),
      encoding: 'utf8',
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('alpha: Active (M1)');
  });

  it('wires check-caps --check-staged into .githooks/pre-commit and enforces ratchet via CLI', () => {
    const hookText = readFileSync(PRE_COMMIT_HOOK, 'utf8');
    expect(hookText).toContain('shell/arcs/*) arc_count=$((arc_count + 1)) ;;');
    expect(hookText).toContain(
      'if [ "$arc_count" -gt 0 ] && [ "$in_merge" -eq 0 ] && ! node shell/scripts/arc.mjs check-caps --check-staged; then'
    );

    const root = makeTempRepo();
    const lines = (n: number, headings = 1): string => {
      const body = Array.from({ length: n }, (_, i) =>
        i < headings ? '## Next action' : `line ${i}`
      ).join('\n');
      return `${body}\n`;
    };

    const progressPath = path.join(root, 'shell/arcs/alpha/PROGRESS.md');
    writeText(progressPath, lines(78));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    git(root, ['commit', '-m', 'seed over-cap HEAD']);

    const runStagedCheck = () =>
      spawnSync(process.execPath, [SCRIPT, 'check-caps', '--check-staged'], {
        cwd: root,
        encoding: 'utf8',
      });

    // Growing over-cap PROGRESS.md by 1 line (79 > 78) -> refused
    writeText(progressPath, lines(79));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    expect(runStagedCheck().status).toBe(1);

    // Adding a second ## Next action heading -> refused
    writeText(progressPath, lines(20, 2));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    expect(runStagedCheck().status).toBe(1);

    // Shrinking over-cap PROGRESS.md (77 <= 78) -> allowed
    writeText(progressPath, lines(77));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    expect(runStagedCheck().status).toBe(0);
    git(root, ['commit', '-m', 'shrink over cap']);

    // Editing archived old/PROGRESS.topic.md > 75 lines -> allowed
    writeText(path.join(root, 'shell/arcs/alpha/old/PROGRESS.topic.md'), lines(120));
    git(root, ['add', 'shell/arcs/alpha/old/PROGRESS.topic.md']);
    expect(runStagedCheck().status).toBe(0);
  });

  it('pre-commit hook enforces arc check-caps ratchet, Next action count, and old/ exemption', (ctx) => {
    const root = makeTempRepo();
    const hookTarget = path.join(root, '.githooks/pre-commit');
    writeText(hookTarget, readFileSync(PRE_COMMIT_HOOK, 'utf8'));
    chmodSync(hookTarget, 0o755);
    writeText(path.join(root, 'shell/scripts/arc.mjs'), readFileSync(SCRIPT, 'utf8'));
    writeText(path.join(root, 'shell/scripts/check-boundaries.mjs'), 'process.exit(0);\n');
    writeText(path.join(root, 'shell/scripts/gate-receipt.mjs'), 'process.exit(0);\n');

    const lines = (n: number, headings = 1): string => {
      const body = Array.from({ length: n }, (_, i) =>
        i < headings ? '## Next action' : `line ${i}`
      ).join('\n');
      return `${body}\n`;
    };

    // Seed an already-over-cap (78 lines) PROGRESS.md at HEAD before enabling the hook
    const progressPath = path.join(root, 'shell/arcs/alpha/PROGRESS.md');
    writeText(progressPath, lines(78));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md', '.githooks/pre-commit', 'shell/scripts/']);
    git(root, ['commit', '-m', 'seed over-cap HEAD and hook scripts']);
    git(root, ['config', 'core.hooksPath', '.githooks']);

    const tryCommit = (msg: string) =>
      spawnSync('git', ['commit', '-m', msg], { cwd: root, encoding: 'utf8' });

    // Growing over-cap PROGRESS.md by 1 line (79 > 78) -> refused
    writeText(progressPath, lines(79));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const growRes = tryCommit('grow over cap');
    if (growRes.stderr.includes('NtCreateDirectoryObject')) {
      // Restricted Windows sandboxes block MSYS2 sh.exe used by git hooks; the test above still verifies wiring + CLI.
      ctx.skip();
      return;
    }
    expect(growRes.status).not.toBe(0);
    expect(growRes.stderr).toContain('pre-commit: refused');

    // Adding a second ## Next action heading -> refused
    writeText(progressPath, lines(20, 2));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const twoNextRes = tryCommit('two next actions');
    expect(twoNextRes.status).not.toBe(0);
    expect(twoNextRes.stderr).toContain('pre-commit: refused');

    // Shrinking over-cap PROGRESS.md (77 <= 78) -> allowed
    writeText(progressPath, lines(77));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const shrinkRes = tryCommit('shrink over cap');
    expect(shrinkRes.status).toBe(0);

    // Editing archived old/PROGRESS.topic.md > 75 lines -> allowed
    writeText(path.join(root, 'shell/arcs/alpha/old/PROGRESS.topic.md'), lines(120));
    git(root, ['add', 'shell/arcs/alpha/old/PROGRESS.topic.md']);
    const oldRes = tryCommit('archive over 75 lines');
    expect(oldRes.status).toBe(0);

    // Growing over-cap PROGRESS.md while MERGE_HEAD is present -> bypassed by pre-commit
    const headSha = git(root, ['rev-parse', 'HEAD']).trim();
    writeText(path.join(root, '.git/MERGE_HEAD'), `${headSha}\n`);
    writeText(progressPath, lines(85));
    git(root, ['add', 'shell/arcs/alpha/PROGRESS.md']);
    const mergeRes = tryCommit('merge commit over cap');
    expect(mergeRes.status).toBe(0);
  }, 15_000);
});
