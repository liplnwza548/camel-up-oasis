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
- Next: **PHASE 5 — INTERACTION ✅ PASS (see below)**.

## PHASE 5 — 3D INTERACTION: ✅ PASS
- Status: the tabletop is genuinely interactive; sim remains sole authority (no
  rules in meshes/handlers; renderer imports sim for READS + intent types only).
- Files: `src/renderer/interact.ts` (pure `translatePick`/`buildConfirmIntent` +
  `legalTileTargets` + `InteractionController`: PointerEvents, tap/drag 7px split,
  1-hover-raycast/frame, pooled rings + ghost, input lock, turn-key invalidation,
  `CameraCue` hooks, `screenOfKind`/`markers`/`verify` accessors);
  `src/renderer/table.ts` (owns controller, `attachInteraction`, hint line,
  delegates selection); `src/renderer/{tickets,props}.ts` (logical-id userData);
  `src/ui/app.ts` (confirm bar, arm buttons, side/cat toggles, `__interact` hook,
  cue in debug); `src/ui/styles.css` (hint + confirm bar);
  `tests/interact.test.ts` (12); `tests/browser/phase5.spec.ts` (11);
  `tests/browser/phase4.spec.ts` (selection test updated for intent world).
  Docs: INPUT_MODEL + ANIMATION_STATE_MACHINE annexes, UI_UX_SPEC §5 as-built.
- Bugs found by tests (all fixed): (1) Playwright drops functions in returned
  hooks → in-page call pattern; (2) DOM clicks scroll canvas out of view →
  re-anchor before 3D clicks (also hardened test 9 against vacuous pass);
  (3) tall stacks occlude ring targets → targeting-mode ray preference for
  actionable kinds (real UX fix, not test-only).
- Commands: `tsc`; `vitest`; `npm run build`; `npx playwright test` (system Chrome).
- Test results:
  - typecheck clean; build green.
  - vitest: **73/73** (61 prior + 12 translator; soak re-run green, sim untouched).
  - browser: **19/19** (4+4 prior suites + 11 interaction: pyramid ROLL, rings,
    illegal-target, tile preview/confirm, cancel-clean, leg-bet intent, orbit≠game,
    tap≠camera, handoff lock, overall secrecy, sync audit). Zero pageerrors.
  - picking perf: tap raycasts event-driven; idle hover 0 raycasts/frame when
    pointer still (measured PERF_PICK in suite log).
- Known issues/limits: placeholders still abstract (by design); ring/tray visual
  overlap at some angles (cosmetic); no cinematic cameras/movement (Phase 6+);
  test hooks (`__camel/__table/__interact`) stay, documented.
- Gate: every acceptance bullet passes ✅.
- Next: **PHASE 6 — PRESENTATION ✅ PASS (see below)**.

## PHASE 6 — PRESENTATION / ANIMATION SYSTEM: ✅ PASS
- Status: event-driven presentation over the untouched sim (no rule, RNG, or
  scoring code in any renderer module — planner takes events+targets only).
- Files: `src/renderer/{tween,present,presenter,audio,fx}.ts`;
  `src/renderer/table.ts` (split sync/playEvents, presenter owner, speed/RM/mute
  prefs, dust, dt loop); `src/renderer/camera.ts` (target/enabled API);
  `src/ui/app.ts` (present-bar on turn/handoff/gameover, speed/skip/mute/RM
  buttons, `__present` hook, presentation-aware sync); `tests/present.test.ts`
  (12: planner purity/determinism + golden scenarios A–H from REAL sim events);
  `tests/browser/phase6.spec.ts` (10 tests covering the 13 required checks);
  `tests/browser/phase5.spec.ts` (2 tests updated to presentation-aware
  equivalents — camera-restores, wait-IDLE sync; strictly stronger).
  Docs: ANIMATION_SYSTEM §9, ANIMATION_STATE_MACHINE + INPUT_MODEL annexes (P5),
  UI_UX_SPEC §5, ASSET_SPEC §4/§6, ROADMAP §5.
- Bugs found by tests (all fixed): (1) `onStart` fired while still IDLE → skip
  button never rendered (order fix); (2) present-bar missing on handoff/gameover
  screens where sequences actually play (shared bar); (3) planner claimed first
  shot (dice) over finish priority (finish now overrides); (4) actionTimeout absent
  hid a hang as a 300s stall (20s cap in config).
- Commands: `tsc`; `vitest`; `npm run build`; `npx playwright test` (system Chrome).
- Test results:
  - typecheck clean; build green.
  - vitest: **85/85** (73 prior + 12 planner/scenarios; soak re-run green).
  - browser: **29/29** (4+4+11 prior + 10 presentation: dice completion, skip,
    fast, camera-return, skip-purity/no-dup, visuals+stack-order, spectator ±1
    hunts, full-race finish, reduced motion). Zero pageerrors.
  - perf: NORMAL roll ≤ ~2s (budget 4s), FAST ≈ 0.9s, skip instant; FX pool
    capped (telemetered peak); tweens bounded per plan; no per-frame allocation
    (freelist + shared temps); no measurable fps regression vs Phase 5 baseline.
- Known issues/limits: motion is clean-tween, not cinematic-curve (Phase 7 may
  refine); dice tumble is pop+pulse, not ballistic (Rapier still gated OUT);
  scoring has no dedicated camera (feed/HUD carry it — readability choice);
  test hooks stay, documented.
- Gate: every acceptance bullet passes ✅ (12 event patterns, safe skip/fast,
  authoritative sim, reliable camera return, exact stack visuals, ±1 effects,
  readable finish, green sim suite, green browser suite, green build, no perf
  regression, no rules in animation).
- Next: **PHASE 7 — PREMIUM TABLETOP FEEL ✅ PASS (see below)**.

## PHASE 7 — PREMIUM TABLETOP FEEL: ✅ PASS
- Status: polish only — planner/presenter/sim architectures unchanged, sim
  untouched (verified: `git diff ebdea0c..HEAD` shows zero changes under
  `src/sim` and all Phase 0–2 sim tests).
- Files: `src/renderer/present.ts` (tumble/under/pulseCoins/gold-fx beats);
  `src/renderer/presenter.ts` (anticipation/travel/waddle/land phases, deterministic
  steps, pyramid wobble, tumble spin/drop, coin bounce, tighter framings);
  `src/renderer/audio.ts` (`step`); `src/renderer/{materials,dice}.ts` (coin metal,
  cached faces/materials, shared die geo — leak fix); `src/renderer/{scene,board,
  camels}.ts` (fill light, trim, stripe-count identity); `src/renderer/table.ts`
  (`camelParts`, `dustPeak` hooks); `src/ui/styles.css` (hierarchy, Thai-safe type,
  vignette, focus states); `tests/present.test.ts` (+8: scenario I, new beats,
  tween/audio smoke); `tests/browser/phase7.spec.ts` (10 tests / 16 checks).
  Docs: all six updated (event-vs-presentation distinction explicit).
- Bugs found by measurement/tests (all fixed): per-turn GPU leak (31→12 tex);
  `under` paired to the WRONG landing (log order is STACK_LANDED *before*
  CAMEL_MOVED — look-behind fix, caught by new unit test, would have shown
  rise-from-below on wrong moves).
- Commands: `tsc`; `vitest`; `npm run build`; `npx playwright test` (system Chrome).
- Test results:
  - typecheck clean; build green.
  - vitest: **93/93** (85 prior + 8 new; soak re-run green).
  - browser: **39/39** (29 prior + 10 premium: motion/stack final-state,
    under-order, tumble plan+landing, scoring ceremony, full finish, camera,
    fast/skip/RM exactness, mute persistence, a11y cues, skip-mid-tumble purity).
    Zero pageerrors.
- Performance (measured, headless): 5P mid-game **76 fps · 348 calls · 6.0k tris
  · 153 geo · 12 tex** vs Phase 4 **67 · 282 · 5.3k · 137 · 4** — delta explained
  (stripes/trim × shadow pass), tris ~2% of budget, textures now bounded. No
  unacceptable regression; nothing removed for perf reasons.
- Known issues/limits: motion is polished-tween (no ragdoll/nothing physical —
  by rule); dice tumble scripted (Rapier stays OUT); scoring has no traveling
  camera (readability choice); test hooks stay, documented.
- Gate: every acceptance bullet passes ✅.
- Next: **PHASE 8 — AI OPPONENTS ✅ PASS (see below)**.

## PHASE 8 — AI OPPONENTS + AI EVALUATION: ✅ PASS
- Status: three bot policies as pure Intent producers over masked views with
  independent RNG. Sim untouched (verified empty diff over `src/sim` + sim tests).
- Files: `src/ai/{policy,easy,normal,rollout,index}.ts`; `src/ui/session.ts`
  (seats, botClock, name-riding kinds); `src/ui/app.ts` (seat selectors, bot
  driver with generation-guarded timer, thinking handoff variant, bot→bot visual
  skip, abandon path, `__ai` hook, trace in debug); `src/ui/styles.css`
  (thinking); `tests/ai.test.ts` (22: contracts 1–10 incl. hidden-permute +
  RNG-cursor proofs, games 11–14, golden A–H); `tests/ai-bench.test.ts`
  (AI_BENCH=1 harness + JSON report); `tests/browser/phase8.spec.ts` (6);
  docs AI_PLAN (as-built) + AI_EVALUATION (new).
- Benchmark (520 games, ~4.3 min): Normal 95.8% ±3.6 vs Easy; Hard 96.3% vs
  Easy and 40.0% ±10.7 per-seat vs Normal (directional, in noise — kept with
  honest docs: +40ms for race-rollout overall play). Timeouts 0, illegal 0,
  deadlocks 0. p95 think: easy 1ms / normal 14ms / hard 55ms ⇒ NO worker
  (measured decision, threshold documented).
- Hard verdict: implemented as a budgeted preset (N=80, jitter 0, race rollout
  for overall); exposed with the marginal-vs-Normal caveat in AI_EVALUATION.
- Commands: `tsc`; `vitest`; `AI_BENCH=1 vitest run tests/ai-bench.test.ts`;
  `npm run build`; `npx playwright test` (system Chrome).
- Test results:
  - typecheck clean; build green.
  - vitest: **115/115 + 1 gated bench** (93 prior + 22 AI; soak re-run green).
  - browser: **45/45** (39 prior + 6 AI: seat config, AI-vs-human full game,
    AI-vs-AI full game, abandon-cancel, bot-hand privacy via MutationObserver,
    6P smoke). Zero pageerrors.
- Known issues/limits: dice-only rollouts (documented); Normal overall is
  positional (Hard covers via race rollout); no opponent modeling/partnership
  coordination; HNN n=80 underpowers the Hard claim (stated as directional);
  bot chain adds ~30ms/turn paint yields (UX, no game effect).
- Gate: every acceptance bullet passes ✅ (Hard included with evidence).
- Next: **PHASE 9 — HOT-SEAT VISIBILITY BOUNDARY ✅ PASS (see below)**.

## PHASE 9 — HOT-SEAT / PLAYER VISIBILITY BOUNDARY: ✅ PASS
- Status: visibility is now a provable invariant. Canonical `playerView` in sim
  (`publicView` kept as the identical AI-contract alias); turn screen renders
  EXCLUSIVELY from the masked view (own secrets identical, others' structurally
  absent); handoff explicit with zero-secret DOM; ownership markers + focus +
  aria throughout; DEV debug masked too.
- Files: `src/sim/selectors.ts` (`playerView` + contract), `src/sim/index.ts`
  (export); `src/ui/app.ts` (masked-only turn render, `data-active-player`,
  `data-owner`, `role=status`, `aria-live`, focus-on-ownership-change);
  `docs/VISIBILITY_MODEL.md` (new canonical doc + test map);
  `tests/visibility.test.ts` (7); `tests/browser/phase9.spec.ts` (8).
- Bugs found (all fixed): (1) test expected hands revealed at GAME_OVER —
  rules say unplayed cards stay hidden (placed decks reveal); spec+code now say
  so explicitly. No app bugs: the audit confirmed templates were already clean;
  Phase 9 makes that STRUCTURAL (masked source object) instead of careful.
- Commands: `tsc`; `vitest`; `npm run build`; `npx playwright test`.
- Test results:
  - typecheck clean; build green.
  - vitest: **122/122 + 1 gated bench** (115 prior + 7 visibility).
  - browser: **53/53** (45 prior + 8 privacy: 3P ownership loop, planted-secret
    full-game observer audit, 4P mixed, AI-trace DOM scan, rematch freshness,
    abandon clearance, 6P smoke, a11y roles/focus). Zero pageerrors.
- Known issues/limits: `__camel.save` test hook stays (documented non-player
  surface; DOM-audited, JS memory out of hot-seat threat model); duplicate
  setup names share seat kinds (documented edge); keyboard-only full-game path
  still aspirational (focus management landed, full flow untested).
- Gate: every acceptance bullet passes ✅.
- Next: **PHASE 10 — QA / PERFORMANCE (not started)**.

## PHASE 10 — PLAYER-READY REDESIGN (layout · Thai-first · tutorial · toy art · solo vs bots): ✅ PASS (engineering gates) — ⚠ REAL-PLAYER TRIAL NOT RUN
- Status: the "ugly playable" DOM shell was replaced by a full-screen game HUD per
  `UI_UX_SPEC.md §2`: top bar (turn banner, phase chip, ซีด, วิธีเล่น, presentation
  controls) · left rail (standings, dice/tickets, leg piles, compact DOM board) ·
  center 3D table (persistent `#gl-host`, 832×732 at 1440×900) · right rail (me:
  money/tickets/hand/overall + contextual actions + turn hint) · bottom feed.
  Sim/AI/privacy untouched: `git diff` shows zero changes under `src/sim`, `src/ai`
  and the existing browser suites (Phase 3–9) pass without edits.
- Files changed: `src/ui/styles.css` (rewritten), `src/ui/app.ts` (viewSetup /
  viewHandoff / viewTurn / viewGameOver markup, Thai event feed, tutorial state,
  quick-solo, turn hint, wiring), `index.html` (title), `src/renderer/camels.ts`
  (toy camel rebuild: merged body geometry + stripe bands + eyes, shared geos),
  `src/renderer/materials.ts` (`toyMat`, refreshed camel palette),
  `src/renderer/board.ts` (beveled toy tiles, warmer wood/sand),
  `src/renderer/scene.ts` (gradient sky texture, ACES tone mapping, lights),
  `tests/browser/phase10.spec.ts` (new, 6 tests).
- What changed for the player:
  - Layout: fixed app shell, no page scrolling at 1440×900; the 9 always-visible
    items of `UI_UX_SPEC §3` are on screen (browser-asserted inside viewport).
  - Thai-first: `Actions/Feed/rank/phase: PLAYER_TURN` labels gone; buttons say
    "ช่อง N", event feed names camels as `แดง (RED)` etc. (identifiers kept for tests).
  - Tutorial: first visit shows a 4-step Thai how-to panel (inline on setup);
    "ข้าม" persists `cu-tutorial-seen`; top-bar "🎓 วิธีเล่น" reopens it (modal
    in-game, inline on setup). Setup also shows the 4 steps + payout note.
  - Solo vs bots: `🤖 เล่นคนเดียวกับบอท (คุณ 1 + บอทปกติ 2)` quick-solo button;
    contextual `#turn-hint` derived from legal intents ("ตาคุณ — แตะพีระมิด…").
  - Art: original procedural toy camels (rounded-box torso, capsule neck/legs/
    tail, sphere hump/head/snout, cone ears, ring stripe bands = identity count
    4..8; crazy blankets), painted-toy material, beveled sand tiles, gradient sky.
- Commands: `npm run typecheck`; `npx vitest run --exclude "**/browser/**"`;
  `npm run build`; `npx playwright test`.
- Test results:
  - typecheck clean; build green (644 kB JS / 11.9 kB CSS).
  - vitest unit suite (browser specs excluded): **122 passed | 1 skipped**
    (`ai-bench` gated); soak re-run green: 10,000 games, 2,514,645 turns,
    failures=0.
  - browser: **59/59** (53 prior Phase 3–9 + 6 Phase 10: 9-items-in-viewport at
    1440×900, 900×700 usability, toy-camel close-up + stripe identity + perf,
    tutorial skip/reopen, solo-vs-bots full game to GAME_OVER via UI clicks only,
    no leftover English labels). Zero pageerrors. 1.5 min.
  - perf (headless SwiftShader, phase4 boot probe): **61 fps · 203 calls ·
    74,954 tris · 68 geos · 5 tex** vs today's pre-change baseline **59–60 fps ·
    307–308 calls · 5,586 tris · 146–147 geos · 4 tex**. Draw calls −34%
    (merged camel bodies), tris still 25% of the 300k budget.
- Known issues/limits:
  - ⚠ REAL-PLAYER TRIAL NOT RUN: `GAME_VISION.md §9` success #2 (new Thai player
    finishes a full race unaided) is NOT yet verified — needs a real person to try.
  - `npm test` (= plain `vitest run`) also picks up `tests/browser/*.spec.ts`
    (Playwright) and fails with "Playwright Test did not expect test() to be
    called here" — pre-existing (no vitest config excludes the browser dir), not
    caused by Phase 10; use `npx vitest run --exclude "**/browser/**"` for units.
  - Setup defaults stay `human` for all seats (Phase 3–9 tests rely on
    handoff-confirm); the solo path is the quick-solo button + explicit seat-kind
    selects.
  - 3D art remains procedural (no GLB files); close-up toy read is good, world-
    scale camels are small by design of the tabletop camera.
  - At 900×700 the rails scroll internally (contextual controls below the fold).
- Next: real Thai playtest session (record confusion points), then revisit
  remaining `UI_UX_SPEC §7` acceptance items (keyboard-only full game, DOM
  fallback board interactions).
