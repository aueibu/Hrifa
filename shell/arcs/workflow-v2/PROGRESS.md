# PROGRESS

## Status
- Arc: workflow-v2 (`arcs/workflow-v2`)
- Current milestone: M3
- State: building

## C0 Scan (2026-12-08)
- Locks: `src/theme/` held by `theme-dark-ramp` (dirty in working tree; untouched by `workflow-v2`).
- Active/paused arcs: `interval-placement` (M3 pending), `pitch-output` (paused), `ratio-rhythm` (k7 done, awaiting human); closed: `foundation`, `stage`, `structure`, `test-speed`.
- Relevant decisions: `GOVERNANCE-6`, `8`, `12`–`22`; `FOUNDATION-1`–`8`. No cross-page imports touched.

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done (`a3800da`) | pre-commit ok | Approved `ARC.md`, added `check:workflow-v2`, released `package.json` lock |
| C0 | Done | n/a | Context scan recorded above |
| M1 | Done (`2354ab8`) | `arcCli.test.ts` 17/17; `tsc`/`oxfmt`/`oxlint` 0 | Built `scripts/arc.mjs`; reviewed by: antigravity (Carbon) PASS |
| M2 | Done (committing) | `arcCli.test.ts` 19/19 (unsandboxed hook + `MERGE_HEAD`); `oxfmt`/`oxlint` 0 | Wired `check-caps --check-staged` into `.githooks/pre-commit` + `WORKFLOWV2-1`; reviewed by: antigravity (Carbon) PASS |

## Shared touches (locks taken)
- `package.json`: taken 2026-12-08, released 2026-12-08 (`a3800da`, added `check:workflow-v2`).
- `../.githooks/pre-commit`: taken 2026-12-08, auto-releasing on M2 commit (`WORKFLOWV2-1`).

## Open questions for human
- None.

## Next action
Commit M2, then lock workflow docs and run M3 (full prose cleanup + rule-by-rule audit), pausing at the M3 human checkpoint.
