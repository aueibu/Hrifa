# PROGRESS

## Status
- Arc: workflow-v2 (`arcs/workflow-v2`)
- Current milestone: Setup -> C0
- State: building

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | Done | n/a | Approved `ARC.md`, added `check:workflow-v2` in `package.json`, created `DIGEST.md` |

## Shared touches (locks taken)
- `package.json`: taken 2026-12-08, releasing after setup commit (add `check:workflow-v2`).

## Open questions for human
- None.

## Next action
Commit setup (`arcs/workflow-v2/` + `package.json`), release `package.json` lock, then run C0 context scan and launch M1 builder.
