# shell/ working notes

Root `CLAUDE.md` still applies. Orchestrators read `shell/WORKFLOW.md` before any arc work and after every compaction (cited as `rule 7`, `rule 16`, `cost rules 7 to 9`); builders, reviewers, and scouts read `.claude/agents/`.

## Layout

- `ARCHITECTURE.md`: shell-level map (layers, shared components, contracts, consumers); distinct from per-page `ARCHITECTURE.md`.
- `UI-RULES.md`: standing UI rules (smooth/no flicker, fits window, reuse reference component, theme roles, plain words, thin slice then stop); read before UI work and point builders to it in briefs.
- `DECISIONS.md`: cross-project decisions log (grep by ID or heading only).
- `BACKLOG.md`: shared backlog tagged `[<workstream>]` or `[shared]`.
- `docs/`: user-facing manual (`modifiers/`, etc.). Builders never read/edit `docs/`; orchestrator updates affected pages at milestone end when user-visible behavior, parameters, or registered items change.
- `ARC.template.md`, `PROGRESS.template.md`: templates for `arcs/<name>/`.
- `arcs/<name>/DIGEST.md`: builder summary (`WORKFLOW.md`, cost rule 6).
- `arcs/LOCKS.md`: active shared-path locks.
- `scripts/arc.mjs`: deterministic arc CLI (`status`, `lock`, `unlock`, `check-caps`, `commit`, `archive`).

## Checks

- Scoped gate: run the arc's `Check command` (`check:<arc>`), never repo-wide `yarn test` (other areas carry unrelated failures).
- **Boundaries (`FOUNDATION-8`, `GOVERNANCE-15`):** `npm run check:boundaries` (`scripts/check-boundaries.mjs`) runs in `check:fast`, `build`, and every `check:<arc>`. Enforces zero cross-page imports, zero raw `AudioContext` outside `src/lib/audio/contextHost.ts`, frozen ratchets for legacy `requestAnimationFrame(` and raw `localStorage`, and a `40 KiB` cap on non-test `.ts`/`.tsx` files (`<= +1 KiB`/commit if already over at `HEAD`). Any new allowlist entry needs a valid `DECISIONS.md` ID in `reason`.
- **Fast loop:** `corepack yarn check:fast [files...]` (`scripts/check-fast.mjs`; `--types`, `--tests-only`) resolves Windows path casing before `vitest related` (raw `vitest related` mismatches lowercase cwd vs. on-disk casing and silently exits 0); not a gate.
- **Hard test-scope rule (`GOVERNANCE-19`, `guard_test_scope.py`):** After an edit, run ONLY literal covering test file(s) with `corepack yarn vitest <file>` (never `yarn vitest run <file>`, which adds `run` as a filter; never omit literal file names; never pass barrels/widely imported files — `texts.ts`, `ui.tsx`, `labState.ts`, `index.ts`, `src/lib/harmonic-field` — to `check:fast`, `test:related`, or `vitest related`). Look-only changes need at most the querying test; broad runs only when the human asks.
- **Format & lint (`GOVERNANCE-16`, `guard_formatter.py`):** Name touched files on `oxfmt -c oxfmt.config.mjs --check <files>` / `oxlint -c oxlint.config.mjs <files>`; never run whole-project format/lint/stylelint scripts or `oxfmt --write` (`--fix`).
- **Test-run policy:** Builders run named covering tests + `typecheck` once (never the gate). Reviewers read diffs + optional single test. Gate (`check:<arc>`) runs ONLY at arc end with explicit human permission (`GOVERNANCE-14`, `guard_gate.py`). Orchestrators do not repeat builder runs (`WORKFLOW.md` cost rule 5).
- **Test environments (`vite.config.mjs`):** `*.test.ts` run in Node (fast); `*.test.tsx` and `DOM_TESTS` run in jsdom (add DOM-dependent `.test.ts` to `DOM_TESTS` or use `.test.tsx`). Keep heavy page jsdom renders few and in separate files.
- **Workbench gate:** `corepack yarn check:workbench` (`npm run typecheck` is project-wide — see `WORKFLOW.md` rule 14 — plus scoped format, lint, stylelint, vitest). Fallback if `corepack` is not on PATH: `node .yarn/releases/yarn-4.18.0.cjs run check:<arc>`.
- **Webstorage & LF:** Keep `--no-experimental-webstorage` in `vite.config.mjs` (Node 25+ jsdom fix). Write LF line endings (`.editorconfig`, `.gitattributes`).

## Environment notes (Windows machine)

- **Node 26.13.0 (`GOVERNANCE-21`):** Pinned in `.nvmrc` (`engines.node: "26.x"`). Never prefix commands with `$env:PATH` or `$env:VITEST_MAX_WORKERS`; `corepack` is installed globally.
- **Workers & timeouts:** `vite.config.mjs` caps `maxWorkers` at `Math.min(6, availableParallelism() - 1)` (overridable via `VITEST_MAX_WORKERS`). Heavy suites (`composites2`, `roughness`, `HarmonicFieldLab.m8g`) use `vi.setConfig({ testTimeout: 30_000 })`; raise timeout before lowering workers if a page test times out.
- **Quoting & file I/O:** Never put backslashes, regexes, nested quotes, or multi-line code inline (`node -e`, `python -c`, `sed`, `echo >`); write a scratchpad script and run `node file.mjs <args>`. Use Read/Write/Edit tools (never PowerShell 5.1 `Get-Content`/`Set-Content`, which corrupt UTF-8). Use PowerShell single-quoted here-strings (`@'` ... `'@`) for multi-line args.
- **jest-dom:** `vite.config.mjs` inlines `@testing-library/jest-dom` for the `dom` project; keep it.
