# ROADMAP — phases, vertical slice, acceptance gates

> Build order is risk-first: rules truth → headless proof → tactile slice → full game.
> No phase starts until its gate's tests are green. Dates intentionally absent (Wayfinder).

## 0. Proposed repo layout (create in Phase 0)

```
camel-up-thai/
  docs/            # this blueprint (11 files) — DONE in Wayfinder
  src/sim/         # pure TS (types, config, rng, setup, actions, movement, scoring, events, selectors, serialize)
  src/renderer/    # three adapter (scene, director, camera rig, procedural asset builders)
  src/ui/          # DOM HUD (th.json, screens, action bar, fallback board)
  src/ai/          # bots (tourist/regular/gambler, rollout, worker)
  src/audio/       # synth triggers
  src/net/         # Intent channel + (later) relay client — stub in V1
  assets/          # placeholder/ + final/ + manifest.json
  tools/sim-harness/ + fixtures/
  tests/           # cross-cutting (contract, multiplayer-ready)
  package.json (vite + typescript + three + vitest + playwright)
  README.md  +  LICENSE (original assets note)  +  .gitignore
```

## 1. Vertical slice (smallest playable proof — Phase 1 exit)

**Slice = 3P hot-seat, one full leg + scoring, tabletop cam, procedural assets:**
roll (incl. grey chooser) → stack move → tile place/trigger → leg bet → leg end +
leg scoring → reset to next leg. No overall bets UI, no partnerships, no bots,
no finish/final scoring yet (race-end stub shows banner only).

Why this slice: exercises sim→events→director→camera→HUD→skip/fallback end-to-end
with the two hardest mechanics (stacking, tiles) and zero throwaway work.

## 2. Phases & gates

| Phase | Work | Exit gate (all must be green) |
|---|---|---|
| 0 — Sim core | `src/sim` full rules per `RULES_SPEC.md` + harness + 20 scoring/15 edge fixtures + `[VERIFY]` defaults as config | 10k-game soak clean; save/load byte-stable; coverage ≥90%; illegal-action table green |
| 1 — Vertical slice | renderer tabletop + director (roll/move/stack/tile/coin sequences) + HUD action bar + Thai strings + cameras (tabletop/dice/action) + skip/speed + DOM fallback | slice playable unaided by 1 new player; turn ≤4s; contract tests green; Rapier decision recorded |
| 2 — Full race | overall bets (secret) + final scoring + finish cam + leg reset rotation + 3–5P hot-seat complete | 3 full-race unaided Thai playtests; scoring fixtures incl. overall ladder green |
| 3 — Table completeness | partnerships 6–8 + tutorial + audio + degraded mode + asset-check + license audit | partnership games complete; ≥30fps degraded; swap test pass |
| 4 — Solo & polish | 3 bots + worker rollouts + bot eval vs baseline; UX pass (toasts/feed/tutorial) | bot gates in `AI_PLAN.md`; new-player test ×3 |
| 5 — Multiplayer-ready | Intent channel dual-client, snapshot/resync, hidden-bet audit, reconnect (no sockets yet) | `MULTIPLAYER_PLAN.md` §6 green |
| 6 — Online (post-V1) | relay server, lobby, host migration, spectators | live 5P cross-network race + resync drill |

## 3. Major risks & mitigations

1. Rulebook drift (13 `[VERIFY]` items) → config-gated defaults + fixture-per-default; book check before Phase 2 lock.
2. Stack/tile feel flat without physics → slice playtest decides Rapier (gated, visual-only).
3. iGPU perf → budgets + degraded mode from Phase 1 (not retrofitted).
4. Scope creep (art before rules) → art gated behind sim soak; placeholders are shippable-looking by design.
5. Partnership ambiguity → isolated `PartnershipState`; either model is a switch.

## 4. Recommended next command (Phase 0 kickoff)

```powershell
cd camel-up-thai
npm create vite@latest . -- --template vanilla-ts   # then add three, vitest, playwright
npm install three && npm install -D vitest playwright @playwright/test
npm run sim -- --games 10 --seed 42                 # harness skeleton first
```

Then implement in strict order: `rng → types/config → setup → movement → actions →
scoring → selectors/serialize → harness → fixtures → fuzz green` before any three.js file.

## 5. Execution record (Gauntlet — replaces the Wayfinder phase numbering above)
- Wayfinder phases 0–2 mapped to Gauntlet Phases 0–2: sim core + 10k soak green.
- **PHASE 3 (Gauntlet) — UGLY COMPLETE GAME: ✅ PASS.** Vite 5 + DOM shell over the
  unchanged sim (`src/ui/session.ts` pipeline controller, `src/ui/app.ts` screens:
  setup/handoff/turn/gameover, `index.html`, `src/main.ts`). No three.js, no Rapier,
  no polish. Auto-handoff after every turn (public result visible, private
  hand/actions gated). E2E: Playwright + system Chrome, 4/4 green (smoke, golden
  full-game via UI clicks, in-browser invalid-action, DOM privacy).
  Next: **PHASE 4 — 3D DIGITAL TABLE** ✅ PASS (see IMPLEMENTATION_STATUS.md).
  Next: **PHASE 5 — INTERACTION** ✅ PASS (translator + controller + confirm bar +
  11-test browser suite, 19/19 total; details in IMPLEMENTATION_STATUS.md).
  Next: **PHASE 6 — PRESENTATION** ✅ PASS (planner + presenter + audio + FX,
  skip/fast/RM safe, 13-test browser suite; details in IMPLEMENTATION_STATUS.md).
  Next: **PHASE 7 — PREMIUM TABLETOP FEEL** ✅ PASS (motion polish, tumble,
  under-insertion, scoring ceremony, audio/FX restraint, UI/Thai/a11y polish,
  measured perf; details in IMPLEMENTATION_STATUS.md).
  Next: **PHASE 8 — AI OPPONENTS** ✅ PASS (easy/normal/hard Intent producers,
  520-game benchmark, thinking UX, cancellation; details below).
  Next: **PHASE 9 — HOT-SEAT VISIBILITY BOUNDARY** ✅ PASS (canonical
  playerView, ownership-gated rendering, handoff explicitness, full-game
  MutationObserver privacy audits; details below).
  Next: **PHASE 10 — QA / PERFORMANCE** (gated, not started: browser smoke
  hardening, visual QA, memory checks, FPS monitoring, degraded graphics mode).
