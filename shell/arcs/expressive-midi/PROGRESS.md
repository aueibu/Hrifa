# PROGRESS

Orchestrator only; keep <= 60 lines (hard ceiling 75, exactly one `## Next action`, `WORKFLOWV2-1`). Resume via `node scripts/arc.mjs status expressive-midi`.

## Status
- Arc: expressive-midi (`arcs/expressive-midi`)
- Current milestone: none (draft)
- State: awaiting human (approval of the draft `ARC.md`)

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft | `ARC.md`, `PROGRESS.md`, `HANDOFF.md` drafted 2026-12-09 | none run | Human: "Lets do this via a proper arc itself - can you draft the arc + handoff and then I will start a new conversation" |

## Shared touches (locks taken)
None yet.

## Open questions for human
- Folder and workstream name: `expressive-midi`, or another?
- All Python, pytest included, on the VM (proposed), or allow quick unit tests on the PC?
- M1 scope: Bach chorales only (proposed), or add other music21 corpus sets now?
- Committed data: small samples plus manifest (proposed); size decided at M1.

## Next action
Human reviews `ARC.md` and the open questions above; on approval run rule 16 setup (lock `package.json`, add `check:expressive-midi`, setup commit), then C0.
