# Camel Up 2nd Edition — Thai Digital Board Game (Wayfinder blueprint)

> Clean new project. Mechanics-compatible implementation; NO proprietary artwork,
> logos, illustrations, models, textures, or fonts from the commercial product.
> All dev assets are original procedural placeholders, swappable per `docs/ASSET_SPEC.md`.

- Stack: TypeScript + Vite + Three.js + GLB/glTF 2.0 + DOM HUD (+ optional Rapier, gated).
- Sim-first: `src/sim` (pure, seeded, serializable) → events → renderer (adapter) + DOM UI.
- Start here: `docs/GAME_VISION.md`, then `docs/RULES_SPEC.md`, then `docs/ROADMAP.md`.
- Next: Phase 0 kickoff command is in `docs/ROADMAP.md` §4.

## Docs (11)

GAME_VISION, RULES_SPEC, GAME_STATE_MODEL, TURN_FLOW, ANIMATION_SYSTEM, UI_UX_SPEC,
ASSET_SPEC, AI_PLAN, MULTIPLAYER_PLAN, TEST_STRATEGY, ROADMAP — all in `docs/`.
