# INPUT MODEL — Intent → Validation → Simulation → Events

> HARD RULE: humans, bots, and future network clients all submit `Intent`.
> AI never bypasses validation. One dispatch at a time; sim commits atomically.

```ts
type Intent =
  | { type: 'ROLL' }
  | { type: 'PLACE_TILE'; position: number; side: 'CHEER' | 'BOO' }
  | { type: 'MOVE_TILE'; position: number; side: 'CHEER' | 'BOO' }
  | { type: 'TAKE_LEG_BET'; camel: RacingColor }
  | { type: 'PLACE_OVERALL'; category: 'WINNER' | 'LOSER'; camel: RacingColor }
  | { type: 'ENTER_PARTNERSHIP'; targetPlayerId: string };
```

## Validation (per intent; failure → `ACTION_REJECTED`, state untouched)
- Common: phase must be `PLAYER_TURN`, sender == active player.
- ROLL: pyramid tickets remain (>0) AND dice remain in pyramid.
- PLACE_TILE: own tile in hand AND target legal (2..16, no camel, no tile, not
  adjacent to any tile). MOVE_TILE: own tile on board AND target legal AND target
  != current (side may flip even if position same? No — same position = no-op →
  reject `NOOP`).
- TAKE_LEG_BET: pile for camel non-empty.
- PLACE_OVERALL: card `camel` still in hand (unspent). Crazy colors have no cards
  (rejected at type level + runtime).
- ENTER_PARTNERSHIP: 6+ players; self card available; target exists, != self, card
  available.

## Visibility (for future network/clients; enforced now in selectors)
- Public: board, dice tents, leg piles, tickets counts per player, money totals
  (exact sums hidden by table etiquette — sim exposes totals; UI may mask),
  overall bet COUNTS per pile (not colors), partnership pairs.
- Secret: overall bet colors until final reveal; finish-card hands.
- `publicView(state, playerId)` is the ONLY reader clients/bots get.

## Phase 5 — 3D interaction annex (binding)

Pipeline: Pointer/Keyboard → Input Adapter (`src/renderer/interact.ts`) → 3D
picking → Interaction Context → Intent Translator → `dispatch()` → validation →
sim → `GameEvent[]`. Meshes are never read for rules; picks resolve to stable
logical ids (`LogicalPick`: pyramid / legpile / overall / space / camel / tile /
placard), and every effect derives from sim `legalIntents`.

- **Intent Translator** (`translatePick`, `buildConfirmIntent`): pure, unit-tested
  (`tests/interact.test.ts`). Immediate actions (ROLL, TAKE_LEG_BET,
  ENTER_PARTNERSHIP) dispatch on tap; disruptive ones (tile place/move, overall
  bets) use SELECT → PREVIEW → CONFIRM → DISPATCH with CANCEL. Confirm intents
  are rebuilt from FRESH intents at confirm time (stale targets safely rejected).
- **Input priority**: (1) modal/confirm + input lock, (2) gameplay taps,
  (3) camera drags, (4) passive hover. Tap-vs-drag disambiguated by 7px slop:
  drags orbit, taps interact — never both. While a tile/overall flow is armed,
  the ray prefers actionable kinds (spaces/camels) so tall stacks can't swallow
  clicks; empty misses cancel the flow.
- **Input lock**: no interaction during handoff/game-over (`canInteract` false);
  previews die on turn change (`setTurnKey`) and re-validate after same-turn
  dispatches. Rejected input surfaces as a contextual hint, never queued.
- **Visual legality**: legal tile targets get pooled gold rings (sim-derived);
  ghost tile previews side/color; hover = 1 raycast/frame max + cursor + hint
  line; selection = scale-only (materials are shared). No red/green flooding.
- **Privacy**: overall flow picks camels from the PUBLIC board; hands and other
  players' colors never enter picking metadata, tooltips, labels, or debug DOM.
  Auto-handoff preserved (result feed public, hand/actions gated).
- **CameraCue** (`arm/preview/confirm/cancel/select/dispatch` + flow/target ids)
  is emitted for Phase 6; Phase 5 moves no camera.
- **Touch readiness**: PointerEvents only (no mouse-only APIs); side/category
  toggles and confirm bar are DOM (touch-safe) by construction.
