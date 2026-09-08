# IMPLEMENTATION STATUS — Gauntlet log (updated per gate)

> Required status file. One row per phase: status, files, tests, results,
> known issues, acceptance gate, next gate. Never "complete" unless the gate passes.

## PHASE 0 — RULE TRUST GATE: ✅ PASS
- Status: all 13 baseline `[VERIFY]` + 3 discovered items resolved against the
  official Lookout 2nd Ed rulebook. `RULES_BIBLE.md` has `[VERIFY] = 0`.
- Files: `docs/RULES_BIBLE.md`, `docs/DECISION_LOG.md` (D1–D16),
  `docs/RULE_TEST_MATRIX.md` (all pass), `docs/DETERMINISM_BOUNDARY.md`,
  `docs/INPUT_MODEL.md`, `docs/EVENT_MODEL.md`, `docs/ANIMATION_STATE_MACHINE.md`.
- Baseline corrections (Wayfinder → Bible): grey = die-face color (not chooser);
  leg = 5 ticket-gated reveals; crazy setup 16/15/14; leg piles [5,3,2,2];
  overall ladder 8/5/3/2/1+; partnerships = leg-long copy-one-ticket pairs
  (not team pools); tiles return to hand each leg; no below-1 clamp (backward
  crossing ends race); multiple overall bets allowed (hand of 5).
- Tests run: n/a (docs gate; verified by Phase 2 matrix, all pass).
- Known issues: none blocking. Rejected readings logged in DECISION_LOG.
- Gate: `[VERIFY]=0` ✅. Next: Phase 1.

## PHASE 1 — PURE SIMULATION: ✅ PASS
- Status: `src/sim` implements the full Bible with zero imports of three/DOM/
  browser/animation/physics (only `node:`-free pure TS; tests use node:fs, sim doesn't).
- Files: `src/sim/{rng,config,types,setup,movement,scoring,actions,selectors,serialize,index}.ts`,
  `package.json`, `tsconfig.json` (strict), `.gitignore`.
- Architecture: humans/bots/network all submit `Intent` → `dispatch` validates →
  atomic commit → `GameEvent[]`. `tryDispatch` converts rejections to
  `ACTION_REJECTED` (state untouched). `publicView` masks hands + overall colors.
- Tests run: `tsc --noEmit` clean.
- Known issues: none. `publicView` exposes exact money (UI-level masking is Phase 5+).
- Gate: full Bible playable headlessly ✅ (proven by Phase 2). Next: Phase 2 (run together).

## PHASE 2 — HEADLESS TRUST: ✅ PASS
- Status: Vitest suite covers every Bible rule + all D-resolutions.
- Files: `tests/{invariants,sim,scoring,edge,golden,soak}.test.ts`,
  `tests/golden/golden-3p.json` (seed 7, 3P, first-legal: 4 legs, 124 events,
  shared win P2+P1 @10EP, hash 12f96e35).
- Tests run: `npx vitest run` — **47/47 pass** (45 unit + golden + soak).
  Soak: 10,000 games (3–8P cycling) = 2,514,645 turns @907 games/s,
  S-01..S-06 failures=0, 20/20 sampled replays byte-identical.
- Bugs found by tests (all fixed): `publicView` masked viewer's own overall bets;
  6 fixture errors (parked-camel collisions, GAME_OVER conservation scope,
  reject-log snapshot timing) — all test-side, sim untouched except publicView.
- Gate: 10k soak clean + golden stable + 100% matrix pass ✅.
- Next gate: **PHASE 3 — UGLY COMPLETE GAME** (Vite + DOM shell over sim, no polish).
  STOP — do not start Phase 3+3D until authorized; sim needs no changes for it.

## PHASES 3–11: ⏸ NOT STARTED (gated behind explicit authorization)
