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

## PHASE 3 — UGLY COMPLETE GAME: ✅ PASS
- Status: fully playable browser game, intentionally ugly. No three.js / Rapier /
  polish. Sim untouched architecturally (one clarification: rejection audit-log
  semantics documented in session contract; no rule change).
- Files changed: `index.html`, `src/main.ts`, `src/vite-env.d.ts`,
  `src/ui/session.ts` (Intent pipeline + auto-handoff privacy),
  `src/ui/app.ts` (setup/handoff/turn/gameover screens, legal-only actions,
  Thai feed, DEV debug panel), `src/ui/styles.css` (readability only),
  `src/sim/selectors.ts` (publicView: viewer keeps own cards — 1 real bugfix),
  `tests/session.test.ts` (6), `tests/browser/phase3.spec.ts` (4),
  `playwright.config.ts`, `package.json` (dev/build/preview/test:e2e),
  `.gitignore` (test-results), `docs/ROADMAP.md` (§5 record).
- Commands: `npm i -D vite @playwright/test`; `tsc --noEmit`; `npm run build`;
  `npm test`; `npx playwright test` (system Chrome via `channel:chrome`;
  official browser download failed in this env — documented fallback).
- Test results:
  - typecheck: clean. build: 26KB JS + CSS, 429ms.
  - vitest full suite: **53/53 pass** (sim core untouched, zero regressions;
    soak 10k re-run green inside the suite).
  - browser smoke: setup→handoff→turn renders, legalCount>0, zero pageerrors ✅
  - browser golden: 3P seed-777 full game via UI clicks only → game-over with
    winners ✅ (no state/code edits by hand).
  - browser invalid: PLACE_TILE@1 rejected with code, pipeline healthy after ✅
  - browser privacy: handoff hides #hand/#actions; no [data-secret-camel] in DOM;
    others panel shows counts only ✅
- Known bugs: none blocking. Notes: (1) Playwright uses system Chrome channel
  (download failed, env-specific, not a code issue). (2) UI dispatches directly on
  option click (confirm pattern deferred to Phase 5). (3) Exact-money display is a
  table-rule simplification (UI-level masking is Phase 5+).
- Gate: all 7 required checks green (typecheck, build, regression, smoke, golden,
  invalid, privacy) ✅. Next: **PHASE 4 — 3D DIGITAL TABLE (not started)**.

## PHASE 4 — 3D DIGITAL TABLE: ✅ PASS
- Status: Three.js tabletop renders the trusted sim as a pure adapter. Sim rules
  untouched (no gameplay code in any renderer module — grep-verifiable: renderer
  imports sim types/selectors for READS only, plus stacks for projection).
- Files: `src/renderer/{layout,project,board,camels,dice,pyramid,tickets,props,
  materials,loaders,camera,scene,table}.ts`; `src/ui/app.ts` (persistent gl-host,
  lazy TableApp, WebGL-fallback to DOM, 3D debug block, `__table` hook);
  `src/ui/styles.css` (canvas pane + perf readout); `tests/renderer-layout.test.ts`
  (8); `tests/browser/phase4.spec.ts` (4); `docs/ASSET_SPEC.md` (§6 as-built).
- Scene (all original procedural): desert table, 16-space loop, 7 box-meeple camels
  (stable IDs, stack order = sim order, crazy face opposite), stepped pyramid,
  6 tents + pip faces (public only) + neutral reserve, leg piles, pyramid stack,
  count-only secret overall decks, spectator tiles (green/red), coin stacks,
  start chip, finish arch, dunes. Camera: damped orbit, 6–30 distance, polar clamp.
- Boundary: `projectCamels(state)` → `applyProjection(views)`; `TableApp.sync()`
  is the only sync entry; clicks select/highlight display-only (no intents from 3D).
  `verifySync()` audits live mesh transforms vs fresh projection (browser-proven).
- Commands: `npm i three @types/three`; `tsc`; `npm test`; `npm run build`;
  `npx playwright test` (system Chrome; vite preview).
- Test results:
  - typecheck clean; build green (three chunk >500kB warning noted, deferred).
  - vitest: **61/61** (53 prior + 8 layout/adapter; soak re-run green, no sim change).
  - browser boot: canvas + 7 camels + 16 spaces + stats>0, zero pageerrors ✅
  - browser sync: verifySync ok at boot AND after 3 ROLL intents; worlds moved ✅
  - browser resize: 1600×900→900×700 canvas follows, scene survives, sync holds ✅
  - browser selection: center-click selects an object, display-only ✅
  - Phase 3 browser suite re-run: 4/4 (HUD unbroken by 3D) ✅
- Performance baseline (headless SwiftShader): 67 fps · 282 calls (shadow pass
  incl.) · 5.3k tris · 137 geo · 4 tex. Real GPUs will idle; reductions listed in
  ASSET_SPEC §6 for Phase 10 if ever needed.
- Known issues/limits: placeholders are abstract blocks (by design); coin/tray
  rings overlap visually at some angles (cosmetic); no cinematic cameras or 3D
  intents yet (Phase 5+); `__table`/`__camel.save` test hooks stay (documented).
- Gate: every acceptance bullet passes ✅ (scene, 16 spaces, 7 camels, pyramid+dice,
  HUD functional, sim-authoritative positions+stacks, bounded orbit/zoom, resize,
  green toolchain, smoke, no regression, no authoritative meshes).
- Next: **PHASE 5 — INTERACTION (not started)**.
