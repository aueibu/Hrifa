# PROGRESS

## Status
- Arc: onfinthes (`arcs/onfinthes`) — Arc 0 (Scaffold & Pure Engine Port)
- Current milestone: Closed
- State: done

## Log
| Milestone | Result | Test status | Notes / decisions made |
| --------- | ------ | ----------- | ---------------------- |
| Setup | done | pre-commit boundaries + caps | Human approved `old/ARC.arc0-engine-port.md` (2026-12-15); added `check:onfinthes`; committed `86338bfb`. |
| C0 | done | scout scan | Zero existing importers; confirmed reuse of `setharesPair`, `encodeWavPcm`, `REF_HZ_C4`. |
| M1 | done | 16/16 vitest, typecheck, oxfmt, oxlint | Pure core (`spectralCore`, `square`, `suggest`); `ONFINTHES-1`; committed `92421a81`; reviewed by: antigravity (Carbon, PASS). |
| M2 | done | 9/9 vitest, typecheck, oxfmt, oxlint | `bridges`, `bridgeSolver`, `exports`, `compassGeometry`, `index`; committed `789d1add`; reviewed by: antigravity (Carbon, PASS). |
| M3 | done | 1/1 vitest, typecheck, boundaries, lint | Minimal `/onfinthes` route, `applets.ts`, `ARCHITECTURE.md`, `ONFINTHES-2`; committed `539227c6`; reviewed by: antigravity (Carbon, PASS-WITH-HUMAN-CHECK). |
| M4 | done | 34/34 vitest (7 files), typecheck, boundaries, lint | All 8 mathematical-truth fixes + split bridge tables + `nearRatios` reuse + exhaustive 218/218 symmetric `worldOf` (`12/37/169/721`); `ONFINTHES-3`; committed `9f2eb1dd`; reviewed by: antigravity (Carbon, PASS). |
| Gate | done | `corepack yarn check:onfinthes` exit 0 (7 files, 34 tests) | Human approved gate (2026-12-15); receipt `e3b0c44298fc1c14` in `old/RECEIPTS.arc0-engine-port.md`; Arc 0 closed. |

## Shared touches (locks taken)
- `package.json`: taken 2026-12-15, released 2026-12-15 (`86338bfb`).
- `src/pages/Onfinthes.page.tsx`, `src/Router.tsx`, `src/data/applets.ts`: taken 2026-12-15, released 2026-12-15 (`539227c6`).

## Open questions for human
- None.

## Next action
Archive Arc 0 into `arcs/onfinthes/old/` via `node scripts/arc.mjs archive onfinthes arc0-engine-port` and draft Arc 1 (`Playable Interactive Workbench Slice`) `old/ARC.arc0-engine-port.md` for human approval.
