# Agent instructions (every tool: Claude, Antigravity, Gemini, Codex, ...)

All active work happens in `shell/` (React + Vite + Mantine, TypeScript, Yarn Berry via `corepack yarn`). `legacy/` is archived: never read, edit, or copy conventions from it unless asked.

## Read order
1. `CLAUDE.md` (repo root), "Repo layout" only.
2. `shell/CLAUDE.md`: file map, checks, environment notes. Orchestrators also read `shell/WORKFLOW.md`.
3. Active arc: run `node scripts/arc.mjs status <name>` (from `shell/`), then read `shell/arcs/<name>/DIGEST.md`, your milestone in `ARC.md`, and `PROGRESS.md` "Next action".
4. `shell/DECISIONS.md` and every `ARCHITECTURE.md`: grep by id or heading only (`git grep -n "^| GOVERNANCE-3 " shell/DECISIONS.md`), never whole. Read `shell/UI-RULES.md` before any UI work.

## Reading and counting
- File readers truncate large files: grep `DECISIONS.md` and `ARCHITECTURE.md` by id/heading, never read whole.
- Count with `git grep -c` (PowerShell `Select-String` does not recurse) and verify reported counts a second way.

## Safety rules
- Node 26 (`shell/.nvmrc`, `GOVERNANCE-21`): use system Node directly; never prefix commands with `$env:PATH` or `$env:VITEST_MAX_WORKERS`.
- Never bulk-format: no bare `oxfmt`, `format:write`, or `--fix` (`GOVERNANCE-16`). Fix formatting by hand; check with `oxfmt -c oxfmt.config.mjs --check <files>`.
- Never read or write repo files with PowerShell 5.1 `Get-Content`, `Set-Content`, or `WriteAllText` (corrupts UTF-8). Use editor tools.
- Never play audio without asking: it sounds on the user's machine.
- Never `git commit --no-verify`.

## Git & arcs (`GOVERNANCE-6`, `GOVERNANCE-12`, `WORKFLOWV2-1`)
- Once per checkout or worktree: `git config core.hooksPath .githooks` (`GOVERNANCE-6`).
- Use `node scripts/arc.mjs` (from `shell/`) for `status`, `lock`/`unlock`, `check-caps`, path-scoped `commit` (auto-releases clean locks after exit 0), and `archive` (`WORKFLOWV2-1`). Never `git add -A`, `git add .`, or bare `git commit`.
- Every commit message ends with `Agent: <tool>` (`claude-code`, `antigravity`, `codex`, `human`) (`GOVERNANCE-12`).
- Pre-commit enforces architecture boundaries, formatting, redraw guard, gate receipts (`GOVERNANCE-13`), and active arc note caps + ratchet (`WORKFLOWV2-1`).

## Checks (from `shell/`)
- After an edit, run only the literal test file(s) covering it: `corepack yarn vitest <file>` (never `yarn vitest run <file>`). Never pass barrels (`index.ts`, `texts.ts`, `ui.tsx`, `labState.ts`, `src/lib/harmonic-field/*`) to `check:fast`, `test:related`, or `vitest related` (`GOVERNANCE-19`).
- The arc gate (`corepack yarn check:<arc>`) runs ONLY at the END of an arc with explicit human permission (`GOVERNANCE-14`). `check:boundaries` runs inside every gate.
- Before ticking `[x]` in `ARC.md`, run `node scripts/gate-receipt.mjs check:<arc> --arc <name>` and stage `arcs/<name>/RECEIPTS.md` (`GOVERNANCE-13`).

## Review (`GOVERNANCE-13`, `GOVERNANCE-22`)
Highest available wins: (1) Claude `reviewer` agent; (2) a fresh session in another tool using `shell/.claude/agents/reviewer.md` given only the diff and criteria (never the builder's report); (3) none: log "built, unreviewed" in `PROGRESS.md`, keep off `main`, batch-review later. A session never reviews its own work. Log `reviewed by: <tool>`.
- **No self-certifying `FAIL` reviews (`GOVERNANCE-22`):** On any High or Medium finding, never commit as "fixed" on your own say-so. Either (a) send the fix diff + numbered findings back to the reviewer for a focused `PASS`, or (b) present a 1-to-1 finding-to-fix table (explicitly noting any deviation) for human sign-off before committing.

## Antigravity specifics
- **Model names & subagent tiers:** Say **Carbon** (~Opus), **Neon** (~Sonnet), and **Hydrogen** (~Haiku) to the human—never `"pro"` or `"flash"`. In `invoke_subagent`'s `Model` enum, pass `"pro"` for `reviewer`, `"flash"` for `builder`, and `"flash_lite"` for `scout`.
- **Read full source before proposing:** Read the full implementation and CSS of shared components, functions, operators, and UI panels being cited, wrapped, or extended (e.g. `src/components/PitchRing/ringMarks.module.css`, never from memory or `git grep` export lists) and match existing folder conventions (`dataBlocks/types/`, `scene/modifiers/defs/`).
- **Inspect live UI in a browser before handing off:** Never hand a UI change to the human from jsdom tests alone; render and visually check the real page (and any affected shared route such as `/composition-workbench`) for computed font sizes, clipping/overflow, and Dark/Light surface tiers first.
- **Translate prototypes, never copy verbatim:** Audit every ported surface against `THEMING.md` (`--panel-well` is ONLY for screens/plots/VU wells, never empty cells/tiles; never set `font-size` on `:root`/`html`), remove all abbreviations (`UI-RULES.md` §5), verify visual encodings scale to limitless inputs (42+/custom materials, N voices), and ask before inventing new color/shape grammars (`GOVERNANCE-23`).
- **Plain English to the human:** Ask choices in plain musician/user English with one concrete example where options differ—never dump code identifiers, field names, or file paths into user questions.
