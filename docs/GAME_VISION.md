# GAME VISION — Camel Up 2nd Edition: Thai Digital Board Game

> Status: Wayfinder blueprint (pre-implementation). No code yet.
> Project root: `camel-up-thai/`
> Stack: TypeScript + Vite + Three.js + GLB/glTF 2.0 + DOM HUD (+ optional Rapier)

## 1. One-sentence vision

A premium browser tabletop that feels like a real physical Camel Up 2nd Edition table:
tactile 3D components, cinematic but readable camera, physical-feeling dice pyramid,
stackable camels, coins, cards and spectator tiles — fully playable in Thai.

## 2. What we are / are not building

**We ARE building:**
- A faithful Camel Up 2nd Edition *mechanics-compatible* experience (rules modeled as pure simulation).
- A digital tabletop: raised board, 3D camels, physical pyramid, dice, coins, cards, spectator tiles, desert atmosphere.
- A Thai-first UX: Thai HUD, Thai betting/phase explanations, Thai tutorial.
- A deterministic, testable, multiplayer-ready simulation with an event-driven 3D view.

**We are NOT building:**
- A copy of the commercial product's artwork, logos, illustrations, models, textures, or fonts.
  All visual/audio assets during development are original procedural/placeholder assets,
  built so they can be swapped for final original assets with no code changes
  (see `ASSET_SPEC.md`).
- A "simple 2D board UI with camel icons". 3D tactility is a core requirement, not polish.
- A physics sandbox. Physics (if any) serves readability and feel only.

## 3. Experience pillars

1. **Tactile truth.** Every action feels physical: shake the pyramid, dice tumble,
   camel stack lifts and lands as one, coins clink, cards slide.
2. **Readable cinema.** Camera moves to explain *what happened* (dice cam, action cam,
   finish cam) but never hides critical state (standings, money, bets, turn).
3. **Rules you can trust.** Simulation is pure TypeScript, seeded RNG, serializable,
   headless-testable. Animation never changes rules outcomes.
4. **Thai table feel.** Language, humor, pacing, and teaching assume Thai players
   (3–8 players, family + party + gamer mix). English terms kept only where the
   physical-game community already uses them (e.g. "leg", "pyramid ticket").
5. **Party-safe multiplayer path.** Local hot-seat first, bots second, online third —
   without redesigning the sim (see `MULTIPLAYER_PLAN.md`).

## 4. Target audience & sessions

- Primary: Thai board-game groups, 3–5 players, 30–45 min session, desktop browser.
- Secondary: 6–8 player partnership mode (party), solo vs bots, stream/spectate.
- Hardware floor: ordinary laptop with integrated GPU (see Performance §7).

## 5. Signature moments (must feel great)

1. Shaking the pyramid and watching one die tumble out.
2. A 4-high camel stack waddling forward as one body.
3. Crazy camel dragging the race leader backwards to groans.
4. Spectator tile firing (+1 oasis / −1 mirage) with owner coin pop.
5. Leg scoring: tickets and bets resolving in rank order.
6. Photo-finish: first camel crossing the line, confetti of coins, slow push-in.

If these six moments don't feel physical, the project has failed regardless of feature count.

## 6. Legal / asset boundary (binding)

- Implement *game mechanics and structure* required for a Camel Up 2nd Edition
  compatible experience only.
- Do NOT copy proprietary artwork, logos, character illustrations, models,
  textures, fonts, or protected visual assets from the original product.
- All dev assets: procedural (Three.js primitives + canvas textures) or original
  placeholders, tracked in `ASSET_SPEC.md` with a replacement pipeline.
- Final art must be independently created originals. Asset swap = file/config
  change, never a sim change.

## 7. Performance promise

- Target 60 fps on ordinary desktop/laptop (Intel iGPU / Apple Silicon baseline),
  degraded mode ≥ 30 fps (see `ASSET_SPEC.md` + `ANIMATION_SYSTEM.md`).
- Budgets (initial, to be validated in vertical slice):
  draw calls < 150, triangles < 300k, textures ≤ 2K, one shadow-casting light,
  no mandatory post-processing.

## 8. Scope control

- V1 (this project): full 3–5 player rules + 6–8 partnerships + bots + local play.
  Online multiplayer ships as a sim-compatible layer afterwards (no sim redesign).
- Out of V1: expansions, custom tracks, ranked ladder, mobile-native app.
  Mobile browsers: readable + playable, but desktop is the tuned target.

## 9. Success criteria (project-level)

1. Headless sim plays 10,000 deterministic games with zero invariant violations.
2. A new Thai player can finish a full race without a rules explanation beyond the in-game tutorial.
3. Every game action is explainable from the event log alone (no renderer needed).
4. Asset swap test passes: replace all placeholder GLBs/textures, zero sim changes.
5. 6–8 partnership games complete with correct shared-money scoring.

## 10. Doc map

- Rules truth: `RULES_SPEC.md`
- Data truth: `GAME_STATE_MODEL.md`
- Flow truth: `TURN_FLOW.md`
- View truth: `ANIMATION_SYSTEM.md`, `UI_UX_SPEC.md`, `ASSET_SPEC.md`
- Futures: `AI_PLAN.md`, `MULTIPLAYER_PLAN.md`
- Quality: `TEST_STRATEGY.md`
- Build order: `ROADMAP.md`
