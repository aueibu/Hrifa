# PROGRESS

Copy to `arcs/<name>/PROGRESS.md` (archive any prior arc via `node scripts/arc.mjs archive <arc> <topic>` first). Orchestrator only; keep <= 60 lines (hard ceiling 75, exactly one `## Next action`, `WORKFLOWV2-1`). Resume via `node scripts/arc.mjs status <arc>`.

## Status
- Arc: <name> (`arcs/<name>`)
- Current milestone: M?
- State: not started / building / in review / awaiting human / done

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |

## Shared touches (locks taken)
<One line per shared path edited: path, taken, released, `DECISIONS.md` id, commit hash. Managed by orchestrator (`node scripts/arc.mjs lock|commit`).>

## Open questions for human
-

## Next action
<One sentence: exact next step (overwrite in place; never stack sections).>
