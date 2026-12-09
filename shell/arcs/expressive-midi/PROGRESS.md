# PROGRESS

Orchestrator only; keep <= 60 lines (hard ceiling 75, exactly one `## Next action`, `WORKFLOWV2-1`). Resume via `node scripts/arc.mjs status expressive-midi`.

## Status
- Arc: expressive-midi (`arcs/expressive-midi`)
- Current milestone: setup (rule 16)
- State: active, approved 2026-12-09 ("yes add row and approve arc and begin"; Humdrum row added to M4)

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Draft | `ARC.md`, `PROGRESS.md`, `HANDOFF.md` drafted 2026-12-09 | none run | Human: "Lets do this via a proper arc itself - can you draft the arc + handoff and then I will start a new conversation" |
| Draft answers | 2026-12-09, open questions closed | none run | Name: "expressive midi is fine". Scope: "chorales for now as a proof - others later". Data: samples plus manifest ("sounds good"). Compute: "we can run on my pc for now". Eclectic: "the text in handoff is the intended text" (plain `.onnx` files usable for reference and training) |

## Shared touches (locks taken)
None yet.

## Open questions for human
None.

## Next action
Rule 16 setup (lock `package.json`, add `check:expressive-midi`, setup commit), then C0.
