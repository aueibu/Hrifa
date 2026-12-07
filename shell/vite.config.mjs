import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Dev server only: serves the .sf2 files in a local folder (`local-soundfonts/`, or the folder named by
 * HRIFA_SOUNDFONT_DIR) at /Hrifa/local-soundfonts/, with a JSON listing at its root. The Scale Explorer loads
 * the file named by HRIFA_SOUNDFONT on start, or the only file when the folder holds just one, so a large SoundFont needs no picking after a refresh. The folder is gitignored and
 * is never part of a build.
 *
 * @returns {import('vite').Plugin}
 */
function localSoundfonts() {
  const mount = '/Hrifa/local-soundfonts';
  return {
    name: 'hrifa-local-soundfonts',
    apply: 'serve',
    configureServer(server) {
      const dir = resolve(process.env.HRIFA_SOUNDFONT_DIR ?? 'local-soundfonts');
      server.middlewares.use(mount, (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+/, '');
        const list = () =>
          existsSync(dir)
            ? readdirSync(dir)
                .filter((name) => name.toLowerCase().endsWith('.sf2'))
                .map((name) => ({ name, size: statSync(join(dir, name)).size }))
            : [];
        if (path === '' || path === 'index.json') {
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({ files: list(), preferred: process.env.HRIFA_SOUNDFONT ?? null })
          );
          return;
        }
        const file = resolve(dir, path);
        if (
          !file.startsWith(dir + sep) ||
          !file.toLowerCase().endsWith('.sf2') ||
          !existsSync(file)
        ) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', statSync(file).size);
        createReadStream(file).pipe(res);
      });
    },
  };
}

/** `.test.ts` files that need jsdom (window, document, localStorage, canvas, WebGL probes). */
const DOM_TESTS = [
  'src/pages/composition-workbench/compositionSettings.test.ts',
  'src/pages/composition-workbench/noteEditorPreferences.test.ts',
  'src/pages/composition-workbench/dataBlock.test.ts',
  'src/pages/composition-workbench/transport.test.ts',
  'src/pages/harmonic-field-lab/audio/plan.test.ts',
  'src/pages/harmonic-field-lab/components/webgl.test.ts',
  'src/pages/harmonic-field-lab/state/followups.test.ts',
  'src/pages/harmonic-field-lab/state/keysModes.test.ts',
  'src/pages/harmonic-field-lab/state/m6.test.ts',
  'src/pages/harmonic-field-lab/state/persist.test.ts',
  'src/pages/scale-explorer/useSoundfont.test.ts',
];

/** DOM tests that use module-level `vi.mock(...)` or singletons requiring worker isolation. */
const ISOLATED_DOM_TESTS = [
  'src/pages/composition-workbench/chordPanel.page.test.tsx',
  'src/pages/composition-workbench/components/ArrangerPanel.tools.test.tsx',
  'src/pages/composition-workbench/components/DataBlockUsage.test.tsx',
  'src/pages/composition-workbench/components/DeskView.memo.test.tsx',
  'src/pages/composition-workbench/components/NotesEditor.reveal.test.tsx',
  'src/pages/composition-workbench/components/m1c.stereoMetering.test.tsx',
  'src/pages/composition-workbench/dataBlockEditorSession.test.tsx',
  'src/pages/composition-workbench/dataBlockOperatorsPanel.test.tsx',
  'src/pages/composition-workbench/notesPanel.page.test.tsx',
  'src/pages/composition-workbench/redrawGuard.page.test.tsx',
  'src/pages/composition-workbench/runtime/nodeRuntime.page.test.tsx',
  'src/pages/composition-workbench/scene/SceneAudioSyncHost.panels.test.tsx',
  'src/pages/composition-workbench/scene/SceneAudioSyncHost.test.tsx',
  'src/pages/composition-workbench/workbenchSessions.page.test.tsx',
  'src/pages/harmonic-field-lab/HarmonicFieldLab.monzoPerf.test.tsx',
  'src/pages/harmonic-field-lab/HarmonicFieldLab.webgl.test.tsx',
  'src/pages/scale-explorer/useSoundfont.test.ts',
];

const domProjectBase = {
  environment: 'jsdom',
  setupFiles: './vitest.setup.mjs',
  // Some chord-input tests drive many keystrokes (about 2 s alone) and take over 5 s when the whole suite runs
  // in parallel; the 5 s default made them fail in full runs only.
  testTimeout: 20000,
  // React Flow is inlined so the d3-drag stub in vitest.setup.mjs reaches it.
  server: { deps: { inline: [/@xyflow/, /jest-dom/] } },
};

const envWorkers = Number(process.env.VITEST_MAX_WORKERS);
const defaultMaxWorkers =
  Number.isInteger(envWorkers) && envWorkers > 0
    ? envWorkers
    : Math.min(6, Math.max(1, availableParallelism() - 1));

export default defineConfig({
  base: '/Hrifa/',
  // Dev server only: lets a Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:5173`) reach it.
  server: { allowedHosts: ['.trycloudflare.com'] },
  plugins: [react(), localSoundfonts()],
  test: {
    globals: true,
    // Cap workers to physical cores (6 on this 12-thread machine) without needing $env:VITEST_MAX_WORKERS;
    // still honors VITEST_MAX_WORKERS when explicitly set and stays conservative on smaller CI runners.
    maxWorkers: defaultMaxWorkers,
    // Node 25+ ships an experimental global localStorage that shadows jsdom's.
    execArgv: ['--no-experimental-webstorage'],
    // Three projects: pure-logic `*.test.ts` run in plain Node (no jsdom, no setup file: about 3x faster),
    // shared-worker `dom` runs `*.test.tsx` + `DOM_TESTS` with `isolate: false` (`TESTSPEED-4`),
    // and `dom-isolated` runs the explicit `ISOLATED_DOM_TESTS` allowlist with `isolate: true`.
    // A new `.test.ts` runs in Node by default; if it needs window/document/localStorage, add it to
    // DOM_TESTS below (or write it as `.test.tsx`).
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          // Pure-logic tests share workers cleanly (`TESTSPEED-3`), avoiding 250+ module-graph reloads.
          isolate: false,
          include: ['src/**/*.test.ts'],
          exclude: DOM_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          ...domProjectBase,
          isolate: false,
          include: ['src/**/*.test.tsx', ...DOM_TESTS],
          exclude: ISOLATED_DOM_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: 'dom-isolated',
          ...domProjectBase,
          isolate: true,
          include: ISOLATED_DOM_TESTS,
        },
      },
    ],
  },

  resolve: {
    tsconfigPaths: true,
  },
});
