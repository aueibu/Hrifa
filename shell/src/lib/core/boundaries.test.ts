import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const CHECK_SCRIPT = path.resolve(THIS_DIR, '../../../scripts/check-boundaries.mjs');
const DENSITY_SCRIPT = path.resolve(THIS_DIR, '../../../scripts/density-guard.mjs');

interface Result {
  violations: string[];
  warnings: string[];
}
interface Config {
  toneCtx: Record<string, unknown>;
  audioCtx: Record<string, { max: number; reason: string }>;
  rawWebAudio: Record<string, { max: number; reason: string }>;
  raf: Record<string, { max: number; reason: string }>;
  localStorage: Record<string, { max: number; reason: string }>;
  keydown: Record<string, { max: number; reason: string }>;
  dialogOverlay: Record<string, { max: number; reason: string }>;
  baseSizes: Record<string, number> | null;
  typography: Record<string, unknown>;
}
interface Script {
  stripComments(s: string): string;
  collectDecisionIds(s: string): Set<string>;
  checkAllowlistMetadata(name: string, table: Record<string, unknown>, ids: Set<string>): string[];
  analyzeSource(rel: string, text: string, size: number, config?: Config): Result;
  analyzeImports(rel: string, text: string): string[];
  baseSizesFromGit(lsTree: string, diff: string): Record<string, number>;
  gitEnvForShell(env: Record<string, string | undefined>): Record<string, string | undefined>;
  DEFAULT_CONFIG: Config;
}

interface DensityGuardScript {
  checkRouteDensities(routerSource: string, pageFiles: string[]): string[];
  countSizeXs(source: string): number;
  countDisallowedJsxFontSize(source: string): number;
  countDisallowedInlineFontSize(source: string): number;
  countDisallowedCanvasFont(source: string): number;
  countDisallowedCssFontSize(cssText: string): number;
  checkDensitySource(rel: string, text: string, baseline: Record<string, unknown>): Result;
  checkDensityCss(rel: string, text: string, baseline: Record<string, unknown>): Result;
}

let script: Script;
let densityGuard: DensityGuardScript;
beforeAll(async () => {
  // The path is a variable so TypeScript does not try to type the .mjs file.
  script = (await import(/* @vite-ignore */ pathToFileURL(CHECK_SCRIPT).href)) as Script;
  densityGuard = (await import(
    /* @vite-ignore */ pathToFileURL(DENSITY_SCRIPT).href
  )) as DensityGuardScript;
});

const emptyConfig = (): Config => ({
  toneCtx: {},
  audioCtx: {},
  rawWebAudio: {},
  raf: {},
  localStorage: {},
  keydown: {},
  dialogOverlay: {},
  baseSizes: {},
  typography: {},
});
const REL = 'src/pages/fixture/audio.ts';
const run = (text: string, config = emptyConfig()) =>
  script.analyzeSource(REL, text, text.length, config);
const rawAudio = (r: Result) => r.violations.filter((v) => v.startsWith('[raw-audio-context]'));

describe('architecture boundaries', () => {
  it('passes scripts/check-boundaries.mjs with zero violations', () => {
    const result = spawnSync(process.execPath, [CHECK_SCRIPT], { encoding: 'utf8' });
    const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    expect(result.status === 0 ? null : output).toBeNull();
  });
});

describe('check-boundaries negative fixtures', () => {
  it('does not let a // or /* inside a string hide real code', () => {
    const url = `const u = 'https://example.com/x'; const c = new AudioContext();`;
    expect(rawAudio(run(url))).toHaveLength(1);
    const glob = `const g = 'audio/*';\nconst c = new AudioContext();\n/* later comment */`;
    expect(rawAudio(run(glob))).toHaveLength(1);
    expect(script.stripComments(`a; // note\nb; /* x\ny */ c;`)).toBe('a; \nb; \n c;');
  });

  it('rejects constructor aliasing (const Ctor = w.AudioContext ?? ...; new Ctor())', () => {
    const text = `const w = window as any;
const Ctor = w.AudioContext ?? w.webkitAudioContext;
const ctx = new Ctor();`;
    expect(rawAudio(run(text))).toHaveLength(1);
  });

  it('rejects new OfflineAudioContext(, self./globalThis. forms and the parenthesized form', () => {
    expect(rawAudio(run('const c = new OfflineAudioContext(2, 100, 44100);'))).toHaveLength(1);
    expect(rawAudio(run('const c = new self.AudioContext();'))).toHaveLength(1);
    expect(rawAudio(run('const c = new globalThis.webkitAudioContext();'))).toHaveLength(1);
    expect(
      rawAudio(run('const c = new (window.AudioContext || window.webkitAudioContext)();'))
    ).toHaveLength(1);
    expect(rawAudio(run("const C = globalThis['AudioContext'];"))).toHaveLength(1);
  });

  it('ignores a match that exists only inside comments', () => {
    const text = `// const c = new AudioContext();
/* const d = new OfflineAudioContext(1, 1, 1);
   w.AudioContext */
const ok = 1;`;
    expect(run(text).violations).toEqual([]);
  });

  it('does not trip on type-only usage or instanceof', () => {
    const text = `import type { AudioContextLike } from './x';
let a: AudioContext | null = null;
type T = typeof AudioContext;
const f = (c: OfflineAudioContext, d: AudioContextLike) => c instanceof AudioContext;`;
    expect(rawAudio(run(text))).toEqual([]);
  });

  it('rejects an unknown DECISIONS id and accepts a known one', () => {
    const ids = script.collectDecisionIds('| FOUNDATION-1 | 2026 | x |\n| W-5 | 2026 | y |\n');
    expect(ids.has('FOUNDATION-1')).toBe(true);
    const bad = script.checkAllowlistMetadata('T', { 'a.ts': { reason: 'NOPE-99: why' } }, ids);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('unknown DECISIONS.md id NOPE-99');
    const missing = script.checkAllowlistMetadata('T', { 'a.ts': { reason: 'no id here' } }, ids);
    expect(missing).toHaveLength(1);
    expect(script.checkAllowlistMetadata('T', { 'a.ts': { reason: 'W-5: ok' } }, ids)).toEqual([]);
  });

  it('every reason in the real tables cites an id that exists in DECISIONS.md', () => {
    const ids = script.collectDecisionIds(
      readFileSync(path.resolve(THIS_DIR, '../../../DECISIONS.md'), 'utf8')
    );
    for (const table of [
      script.DEFAULT_CONFIG.audioCtx,
      script.DEFAULT_CONFIG.rawWebAudio,
      script.DEFAULT_CONFIG.raf,
      script.DEFAULT_CONFIG.localStorage,
      script.DEFAULT_CONFIG.keydown,
      script.DEFAULT_CONFIG.dialogOverlay,
    ]) {
      expect(script.checkAllowlistMetadata('real', table, ids)).toEqual([]);
    }
    expect(ids.has('AUDITFIXES-1')).toBe(true);
    expect(ids.has('AUDITFIXES-2')).toBe(true);
  });

  it('rejects a count over max for rAF, localStorage and keydown, and a new file at zero', () => {
    const cfg = emptyConfig();
    cfg.raf[REL] = { max: 1, reason: 'FOUNDATION-2: x' };
    cfg.localStorage[REL] = { max: 1, reason: 'FOUNDATION-1: x' };
    cfg.keydown[REL] = { max: 1, reason: 'AUDITFIXES-1: x' };
    const text = `requestAnimationFrame(a); requestAnimationFrame(b);
localStorage.getItem('a'); localStorage.setItem('a', 'b');
window.addEventListener('keydown', f); document.addEventListener("keydown", g);`;
    const r = run(text, cfg);
    expect(r.violations.filter((v) => v.startsWith('[raw-raf]'))).toHaveLength(1);
    expect(r.violations.filter((v) => v.startsWith('[raw-local-storage]'))).toHaveLength(1);
    expect(r.violations.filter((v) => v.startsWith('[raw-keydown]'))).toHaveLength(1);
    const fresh = run('window.addEventListener("keydown", f);');
    expect(fresh.violations.filter((v) => v.startsWith('[raw-keydown]'))).toHaveLength(1);
  });

  it('catches global listen(window|document, keydown) while allowing element-scoped listen (GOVERNANCE-22)', () => {
    const winListen = run(`listen(window, 'keydown', onKey, true);`);
    expect(winListen.violations.filter((v) => v.startsWith('[raw-keydown]'))).toHaveLength(1);
    const docMultiline = run(`listen(\n  document,\n  "keydown",\n  onKey\n);`);
    expect(docMultiline.violations.filter((v) => v.startsWith('[raw-keydown]'))).toHaveLength(1);
    const localEl = run(`listen(scroller, 'keydown', onKey);`);
    expect(localEl.violations.filter((v) => v.startsWith('[raw-keydown]'))).toEqual([]);
  });

  it('requires every JSX role="dialog" to declare aria-modal or data-non-modal-overlay (GOVERNANCE-22)', () => {
    const dialogViolations = (r: Result) =>
      r.violations.filter((v) => v.startsWith('[dialog-overlay-classification]'));
    const unclassified = run(
      `export const A = () => <div role="dialog" aria-label="Tool" onClick={(e) => e.stopPropagation()} />;`
    );
    expect(dialogViolations(unclassified)).toHaveLength(1);

    const nonModal = run(
      `export const B = () => <div role="dialog" onClick={(e) => e.stopPropagation()} data-non-modal-overlay="true" />;`
    );
    expect(dialogViolations(nonModal)).toEqual([]);

    const modal = run(`export const C = () => <div role="dialog" aria-modal="true" />;`);
    expect(dialogViolations(modal)).toEqual([]);

    const selectorOnly = run(`const q = document.querySelector<HTMLElement>('[role="dialog"]');`);
    expect(dialogViolations(selectorOnly)).toEqual([]);
  });

  it('accepts counts at max and warns (not fails) when the max is stale', () => {
    const cfg = emptyConfig();
    cfg.raf[REL] = { max: 3, reason: 'FOUNDATION-2: x' };
    const r = script.analyzeSource(REL, 'requestAnimationFrame(a);', 100, cfg);
    expect(r.violations).toEqual([]);
    expect(r.warnings.some((w) => w.includes('lower max from 3 to 1'))).toBe(true);
    cfg.raf[REL] = { max: 2, reason: 'FOUNDATION-2: x' };
    const none = script.analyzeSource(REL, 'const a = 1;', 100, cfg);
    expect(none.warnings.some((w) => w.includes('no matches left'))).toBe(true);
  });

  it('file size: 40 KiB cap unless over the cap at the last commit, then +1024 B per commit', () => {
    const sizeViolations = (size: number, baseSizes: Record<string, number> | null) => {
      const cfg = emptyConfig();
      cfg.baseSizes = baseSizes;
      return script
        .analyzeSource(REL, 'const a = 1;', size, cfg)
        .violations.filter((v) => v.startsWith('[file-size]'));
    };
    // New file (no size at the last commit): the 40 KiB cap.
    expect(sizeViolations(40960, {})).toEqual([]);
    expect(sizeViolations(40961, {})).toHaveLength(1);
    // Under the cap at the last commit: still the cap.
    expect(sizeViolations(41000, { [REL]: 30000 })).toHaveLength(1);
    // Over the cap at the last commit: frozen, may grow up to 1024 B, and may shrink.
    expect(sizeViolations(51024, { [REL]: 50000 })).toEqual([]);
    expect(sizeViolations(51025, { [REL]: 50000 })).toHaveLength(1);
    expect(sizeViolations(45000, { [REL]: 50000 })).toEqual([]);
    // No git baseline: over-cap files warn, never fail.
    expect(sizeViolations(99999, null)).toEqual([]);
  });

  it('reads sizes at the last commit from git and follows renames', () => {
    const lsTree = [
      '100644 blob 3b9089112490c347adbf5d4b4bc1ef4c81d8de15   75591\tsrc/a/Big.tsx',
      '100644 blob 1b9089112490c347adbf5d4b4bc1ef4c81d8de15    1200\tsrc/a/small.ts',
    ].join('\n');
    const diff = ['M\tsrc/a/small.ts', 'R097\tsrc/a/Big.tsx\tsrc/b/Big.tsx'].join('\n');
    expect(script.baseSizesFromGit(lsTree, diff)).toEqual({
      'src/a/Big.tsx': 75591,
      'src/a/small.ts': 1200,
      'src/b/Big.tsx': 75591,
    });
  });

  it('git baseline ignores GIT_DIR and GIT_WORK_TREE (a worktree hook exports them)', () => {
    // With GIT_DIR set, `git ls-tree HEAD src` run from shell/ matched nothing and every
    // over-cap file was refused as new (worktree commits, 2026-12-02).
    expect(
      script.gitEnvForShell({ GIT_DIR: '/r/.git/worktrees/x', GIT_WORK_TREE: '/r', PATH: '/bin' })
    ).toEqual({ PATH: '/bin' });
    const shellRoot = path.resolve(THIS_DIR, '../../..');
    const gitDir = spawnSync('git', ['rev-parse', '--absolute-git-dir'], {
      cwd: shellRoot,
      encoding: 'utf8',
    }).stdout.trim();
    const lsTree = (env: Record<string, string | undefined>) =>
      spawnSync('git', ['ls-tree', '-r', '-l', 'HEAD', 'src'], {
        cwd: shellRoot,
        encoding: 'utf8',
        env,
      }).stdout;
    const hookEnv = { ...process.env, GIT_DIR: gitDir };
    expect(lsTree(script.gitEnvForShell(hookEnv))).toContain('src/lib/core/boundaries.test.ts');
  });

  it('raw-web-audio: flags create* and new *Node( outside src/lib/audio/, not inside it', () => {
    const webAudio = (rel: string, text: string, cfg = emptyConfig()) =>
      script
        .analyzeSource(rel, text, text.length, cfg)
        .violations.filter((v) => v.startsWith('[raw-web-audio]'));
    expect(webAudio('src/pages/x/a.ts', 'const g = ctx.createGain();')).toHaveLength(1);
    expect(webAudio('src/pages/x/a.ts', 'const g = new GainNode(ctx);')).toHaveLength(1);
    expect(webAudio('src/lib/audio/a.ts', 'ctx.createGain(); new GainNode(ctx);')).toEqual([]);
    const commented = '// ctx.createGain(); new GainNode(ctx)\n/* ctx.createDelay( */';
    expect(webAudio('src/pages/x/a.ts', commented)).toEqual([]);
  });

  it('raw-web-audio: an allowlisted file passes at its max and fails above it', () => {
    const rel = 'src/pages/x/a.ts';
    const cfg = emptyConfig();
    cfg.rawWebAudio[rel] = { max: 2, reason: 'GOVERNANCE-3: x' };
    const two = 'ctx.createGain(); new GainNode(ctx);';
    expect(script.analyzeSource(rel, two, two.length, cfg).violations).toEqual([]);
    const three = `${two} ctx.createOscillator();`;
    const r = script.analyzeSource(rel, three, three.length, cfg);
    expect(r.violations.some((v) => v.startsWith('[raw-web-audio]'))).toBe(true);
  });

  it('layer-import: src/ui, src/components, src/theme never import src/pages', () => {
    const rel = script.analyzeImports('src/ui/Foo.tsx', "import { a } from '../pages/bar/baz';");
    expect(rel).toHaveLength(1);
    expect(rel[0]).toContain('[layer-import]');
    const alias = script.analyzeImports('src/ui/Foo.tsx', "import { a } from '@/pages/bar/baz';");
    expect(alias).toHaveLength(1);
    expect(alias[0]).toContain('[layer-import]');
    const theme = script.analyzeImports('src/theme/t.ts', "export * from '../pages/x/y';");
    expect(theme).toHaveLength(1);
    const okLib = script.analyzeImports('src/ui/Foo.tsx', "import { a } from '../lib/x';");
    expect(okLib).toEqual([]);
    const lib = script.analyzeImports('src/lib/x.ts', "import { a } from '../pages/x/y';");
    expect(lib).toEqual([]);
  });

  it('cross-page-import: resolves the @/ alias', () => {
    const bad = script.analyzeImports('src/pages/a/x.ts', "import { y } from '@/pages/b/y';");
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('[cross-page-import]');
    const same = script.analyzeImports('src/pages/a/x.ts', "import { y } from '@/pages/a/y';");
    expect(same).toEqual([]);
    const rel = script.analyzeImports('src/pages/a/x.ts', "import { y } from '../b/y';");
    expect(rel).toHaveLength(1);
  });

  it('dnd-kit-import: only inside src/components/Sortable/', () => {
    // Split so this test file does not itself contain the import the rule forbids.
    const text = ["import { useSortable } from '@dnd-", "kit/sortable';"].join('');
    const bad = script.analyzeImports('src/pages/a/x.tsx', text);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('[dnd-kit-import]');
    expect(script.analyzeImports('src/components/Sortable/Sortable.tsx', text)).toEqual([]);
  });

  it('route-density: requires densityRoute(...) with literal DensityMode for every page entry (GOVERNANCE-23)', () => {
    const validRouter = `
      import { NotFoundPage } from './pages/NotFound.page';
      const router = createBrowserRouter([
        densityRoute('/', 'general', lazyPage(() => import('./pages/Home.page'), 'HomePage')),
        densityRoute('/lab', 'daw', lazyPage(() => import('./pages/Lab.page'), 'LabPage')),
        densityRoute('*', 'reader', <NotFoundPage />, false),
      ]);
    `;
    expect(
      densityGuard.checkRouteDensities(validRouter, [
        'src/pages/Home.page.tsx',
        'src/pages/Lab.page.tsx',
        'src/pages/NotFound.page.tsx',
      ])
    ).toEqual([]);

    // Missing page entry in Router
    expect(
      densityGuard.checkRouteDensities(validRouter, [
        'src/pages/Home.page.tsx',
        'src/pages/Lab.page.tsx',
        'src/pages/NotFound.page.tsx',
        'src/pages/Unregistered.page.tsx',
      ])
    ).toHaveLength(1);

    // Raw object literal bypassing densityRoute
    const rawRouteRouter = `
      const router = createBrowserRouter([
        { path: '/', element: lazyPage(() => import('./pages/Home.page'), 'HomePage') },
      ]);
    `;
    const rawViolations = densityGuard.checkRouteDensities(rawRouteRouter, [
      'src/pages/Home.page.tsx',
    ]);
    expect(rawViolations.some((v) => v.includes('must use densityRoute'))).toBe(true);

    // Dynamic/non-literal or invalid density mode
    const dynamicRouter = `
      const router = createBrowserRouter([
        densityRoute('/', someVar, lazyPage(() => import('./pages/Home.page'), 'HomePage')),
        densityRoute('/bad', 'compact', lazyPage(() => import('./pages/Lab.page'), 'LabPage')),
      ]);
    `;
    const dynViolations = densityGuard.checkRouteDensities(dynamicRouter, [
      'src/pages/Home.page.tsx',
      'src/pages/Lab.page.tsx',
    ]);
    expect(dynViolations.filter((v) => v.includes('literal DensityMode'))).toHaveLength(2);

    // Typed helper functions + errorElement DensityScope validation
    const badErrorRouter = `
      import { NotFoundPage } from './pages/NotFound.page';
      function lazyHome(): ReactNode { return lazyPage(() => import('./pages/Home.page'), 'HomePage'); }
      function densityRoute(path: string, density: DensityMode, element: ReactNode) {
        return { path, element, errorElement: <NotFoundPage /> };
      }
      const router = createBrowserRouter([
        densityRoute('/', 'general', lazyHome()),
        densityRoute('*', 'reader', <NotFoundPage />),
      ]);
    `;
    const errViolations = densityGuard.checkRouteDensities(badErrorRouter, [
      'src/pages/Home.page.tsx',
      'src/pages/NotFound.page.tsx',
    ]);
    expect(errViolations.some((v) => v.includes('errorElement must wrap in <DensityScope'))).toBe(
      true
    );
  });

  it('control-size-xs: flags size="xs" including generics, template literals, as const, and after JSX apostrophes (GOVERNANCE-23)', () => {
    const bad = `
      export const View = () => (
        <div>
          <Button size="xs">Go</Button>
          <Select<Option> size={'xs'} data={[]} />
          <SegmentedControl size={\`xs\`} data={[]} />
          <Text>It's <Button size={'xs' as const}>Now</Button> https://example.com</Text>
        </div>
      );
    `;
    expect(densityGuard.countSizeXs(bad)).toBe(4);

    const ok = `
      export const View = () => (
        <div>
          <Button size="sm">Go</Button>
          <Button size="compact-xs">Dense</Button>
          <span>{'size="xs"'}</span>
        </div>
      );
    `;
    expect(densityGuard.countSizeXs(ok)).toBe(0);
  });

  it('svg-font-size & inline-font-size: catches generic JSX, font-size, fz, quoted/computed/shorthand keys, DOM style, and multiline math (GOVERNANCE-23)', () => {
    const okJsx = `
      export const Svg = () => (
        <svg>
          <text fontSize={densityFontPx('daw', 'caption')}>A</text>
          <text font-size="var(--type-secondary)">B</text>
          <text fontSize={'var(--type-page)'}>C</text>
          <Text fz="md">D</Text>
          <Text fz="sm">E</Text>
        </svg>
      );
    `;
    expect(densityGuard.countDisallowedJsxFontSize(okJsx)).toBe(0);

    const badJsx = `
      export const Svg = () => (
        <svg>
          <Axis<Datum> fontSize={10} />
          <text font-size="11">B</text>
          <text font-size={10}>C</text>
          <Text fz="xs">D</Text>
          <Title fz={11}>E</Title>
          <Box fz="10px">F</Box>
          <text fontSize={rowHeight * 0.6}>G</text>
          <text fontSize={densityFontPx('daw', 'caption') - 2}>H</text>
        </svg>
      );
    `;
    expect(densityGuard.countDisallowedJsxFontSize(badJsx)).toBe(8);

    const okInline = `
      import type { CSSProperties } from 'react';
      interface Opts { fontSize: CSSProperties['fontSize']; size2: 12 | 14; }
      const s = { fontSize: 'var(--type-body)' };
      const s2 = { fontSize: densityFontPx('daw', 'body') };
      el.style.fontSize = 'var(--type-caption)';
    `;
    expect(densityGuard.countDisallowedInlineFontSize(okInline)).toBe(0);

    const badInline = `
      const fontSize = 11;
      const a = { fontSize: 11 };
      const b = { 'fontSize': 'var(--mantine-font-size-xs)' };
      const c = { ['fontSize']: 10 };
      const d = { fontSize };
      const e = {
        fontSize: densityFontPx('daw', 'caption')
          - 1,
      };
      el.style.fontSize = '11px';
      el.style['fontSize'] = '10px';
    `;
    expect(densityGuard.countDisallowedInlineFontSize(badInline)).toBe(7);
  });

  it('canvas-font & css-font-size: catches computed ctx["font"], multiline chaining, stylelint-disable, and CSS font shorthand (GOVERNANCE-23)', () => {
    const okCanvas = `ctx.font = densityCanvasFont('daw', 'caption', 'mono');`;
    expect(densityGuard.countDisallowedCanvasFont(okCanvas)).toBe(0);

    const badCanvas = `
      ctx.font = '11px monospace';
      ctx['font'] = '11px sans-serif';
      ctx.font = \`\${sz}px sans-serif\`;
      ctx.font = densityCanvasFont('daw', 'caption')
        .replace('12px', '10px');
    `;
    expect(densityGuard.countDisallowedCanvasFont(badCanvas)).toBe(4);

    const okCss = `
      .a { font-size: var(--type-page); }
      .b { font-size: var(--type-body); }
      .c { font-size: var(--type-caption); }
      .d { font-size: var(--mantine-font-size-md); }
      .e { font-size: var(--mantine-font-size-sm); }
      .f { font-size: inherit; }
      .g { font: inherit; }
    `;
    expect(densityGuard.countDisallowedCssFontSize(okCss)).toBe(0);

    const badCss = `
      .a { font-size: var(--mantine-font-size-xs); }
      .b {
        /* stylelint-disable-next-line declaration-property-value-allowed-list */
        font-size: 11px;
      }
      .c { font-size: var(--mantine-font-size-lg); }
      .d { font: 11px sans-serif; }
    `;
    expect(densityGuard.countDisallowedCssFontSize(badCss)).toBe(4);
  });
});
